import { collectTextFamiliesAndSizes, resolveMainComponent } from '../figma/figmaUtils';
import { buildComponentSignature, getComponentPropertyDefinitionsFor } from '../figma/signature';
import { extractVariableBindings, hasActualVariableBindingTargets } from '../figma/variables';

export type TextNodeScan = {
  node: TextNode;
  hasMixedFontFamily: boolean;
  hasMixedColorOrDecoration: boolean;
};

export type InstanceScan = {
  node: InstanceNode;
  main: ComponentNode | null;
};

export type DocumentIndex = {
  getAllNodes: () => ReadonlyArray<BaseNode>;
  getTextNodes: () => ReadonlyArray<TextNode>;
  getInstanceNodes: () => ReadonlyArray<InstanceNode>;
  getComponentNodes: () => ReadonlyArray<ComponentNode>;
  getVariableBindingCandidateNodes: () => ReadonlyArray<BaseNode>;
  getTextNodeScans: () => ReadonlyArray<TextNodeScan>;
  getVariableBindingsForNode: (node: BaseNode) => Promise<Record<string, unknown> | null>;
  getComponentPropertyDefinitions: (component: ComponentNode) => Promise<ComponentPropertyDefinitions | null>;
  getComponentStructuralSignature: (component: ComponentNode) => Promise<string>;
  getMainComponentForInstance: (instance: InstanceNode) => Promise<ComponentNode | null>;
  getInstanceScans: () => Promise<ReadonlyArray<InstanceScan>>;
};

export function createDocumentIndex(root: DocumentNode): DocumentIndex {
  let allNodes: BaseNode[] | null = null;
  let textNodes: TextNode[] | null = null;
  let instanceNodes: InstanceNode[] | null = null;
  let componentNodes: ComponentNode[] | null = null;
  let variableBindingCandidateNodes: BaseNode[] | null = null;
  let textNodeScans: TextNodeScan[] | null = null;
  const variableBindingsCache = new Map<string, Promise<Record<string, unknown> | null>>();
  const componentPropertyDefinitionsCache = new Map<string, Promise<ComponentPropertyDefinitions | null>>();
  const componentStructuralSignatureCache = new Map<string, Promise<string>>();
  const instanceMainCache = new Map<string, Promise<ComponentNode | null>>();
  let instanceScans: Promise<InstanceScan[]> | null = null;

  const ensureAllNodes = (): BaseNode[] => {
    if (!allNodes) {
      allNodes = root.findAll(() => true);
    }
    return allNodes;
  };

  return {
    getAllNodes: () => {
      return ensureAllNodes();
    },
    getTextNodes: () => {
      if (!textNodes) {
        if (allNodes) {
          textNodes = allNodes.filter((n) => n.type === 'TEXT') as TextNode[];
        } else {
          textNodes = root.findAll((n) => n.type === 'TEXT') as TextNode[];
        }
      }
      return textNodes;
    },
    getInstanceNodes: () => {
      if (!instanceNodes) {
        if (allNodes) {
          instanceNodes = allNodes.filter((n) => n.type === 'INSTANCE') as InstanceNode[];
        } else {
          instanceNodes = root.findAll((n) => n.type === 'INSTANCE') as InstanceNode[];
        }
      }
      return instanceNodes;
    },
    getComponentNodes: () => {
      if (!componentNodes) {
        if (allNodes) {
          componentNodes = allNodes.filter((n) => n.type === 'COMPONENT') as ComponentNode[];
        } else {
          componentNodes = root.findAll((n) => n.type === 'COMPONENT') as ComponentNode[];
        }
      }
      return componentNodes;
    },
    getVariableBindingCandidateNodes: () => {
      if (!variableBindingCandidateNodes) {
        variableBindingCandidateNodes = ensureAllNodes().filter((node) => {
          return node.type === 'COMPONENT' || node.type === 'COMPONENT_SET' || hasActualVariableBindingTargets(node);
        });
      }
      return variableBindingCandidateNodes;
    },
    getTextNodeScans: () => {
      if (!textNodeScans) {
        textNodeScans = [];
        for (const node of textNodes ?? (textNodes = ensureAllNodes().filter((n) => n.type === 'TEXT') as TextNode[])) {
          const { families, sizes } = collectTextFamiliesAndSizes(node);
          const hasMixedStyle = node.textStyleId === figma.mixed;
          textNodeScans.push({
            node,
            hasMixedFontFamily: families.size > 1,
            hasMixedColorOrDecoration: hasMixedStyle && families.size === 1 && sizes.size === 1,
          });
        }
      }
      return textNodeScans;
    },
    getVariableBindingsForNode: (node: BaseNode) => {
      const cached = variableBindingsCache.get(node.id);
      if (cached) return cached;
      const pending = extractVariableBindings(node);
      variableBindingsCache.set(node.id, pending);
      return pending;
    },
    getComponentPropertyDefinitions: (component: ComponentNode) => {
      const cached = componentPropertyDefinitionsCache.get(component.id);
      if (cached) return cached;
      const pending = getComponentPropertyDefinitionsFor(component);
      componentPropertyDefinitionsCache.set(component.id, pending);
      return pending;
    },
    getComponentStructuralSignature: (component: ComponentNode) => {
      const cached = componentStructuralSignatureCache.get(component.id);
      if (cached) return cached;
      const pending = buildComponentSignature(component, {
        getVariableBindings: (node) => {
          const bindings = variableBindingsCache.get(node.id);
          if (bindings) return bindings;
          const created = extractVariableBindings(node);
          variableBindingsCache.set(node.id, created);
          return created;
        },
        getMainComponentForInstance: (instance) => {
          const main = instanceMainCache.get(instance.id);
          if (main) return main;
          const created = resolveMainComponent(instance);
          instanceMainCache.set(instance.id, created);
          return created;
        },
        getComponentPropertyDefinitions: (candidate) => {
          const defs = componentPropertyDefinitionsCache.get(candidate.id);
          if (defs) return defs;
          const created = getComponentPropertyDefinitionsFor(candidate);
          componentPropertyDefinitionsCache.set(candidate.id, created);
          return created;
        },
      });
      componentStructuralSignatureCache.set(component.id, pending);
      return pending;
    },
    getMainComponentForInstance: (instance: InstanceNode) => {
      const cached = instanceMainCache.get(instance.id);
      if (cached) return cached;
      const resolved = resolveMainComponent(instance);
      instanceMainCache.set(instance.id, resolved);
      return resolved;
    },
    getInstanceScans: () => {
      if (!instanceScans) {
        instanceScans = (async () => {
          const scans: InstanceScan[] = [];
          for (const node of instanceNodes ?? (instanceNodes = ensureAllNodes().filter((n) => n.type === 'INSTANCE') as InstanceNode[])) {
            const cached = instanceMainCache.get(node.id);
            const pending = cached ?? resolveMainComponent(node);
            if (!cached) instanceMainCache.set(node.id, pending);
            scans.push({
              node,
              main: await pending,
            });
          }
          return scans;
        })();
      }
      return instanceScans;
    },
  };
}
