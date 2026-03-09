import { resolveMainComponent } from '../figma/figmaUtils';

export type DocumentIndex = {
  getAllNodes: () => ReadonlyArray<BaseNode>;
  getTextNodes: () => ReadonlyArray<TextNode>;
  getInstanceNodes: () => ReadonlyArray<InstanceNode>;
  getComponentNodes: () => ReadonlyArray<ComponentNode>;
  getMainComponentForInstance: (instance: InstanceNode) => Promise<ComponentNode | null>;
};

export function createDocumentIndex(root: DocumentNode): DocumentIndex {
  let allNodes: BaseNode[] | null = null;
  let textNodes: TextNode[] | null = null;
  let instanceNodes: InstanceNode[] | null = null;
  let componentNodes: ComponentNode[] | null = null;
  const instanceMainCache = new Map<string, Promise<ComponentNode | null>>();

  return {
    getAllNodes: () => {
      if (!allNodes) {
        allNodes = root.findAll(() => true);
      }
      return allNodes;
    },
    getTextNodes: () => {
      if (!textNodes) {
        textNodes = root.findAll((n) => n.type === 'TEXT') as TextNode[];
      }
      return textNodes;
    },
    getInstanceNodes: () => {
      if (!instanceNodes) {
        instanceNodes = root.findAll((n) => n.type === 'INSTANCE') as InstanceNode[];
      }
      return instanceNodes;
    },
    getComponentNodes: () => {
      if (!componentNodes) {
        componentNodes = root.findAll((n) => n.type === 'COMPONENT') as ComponentNode[];
      }
      return componentNodes;
    },
    getMainComponentForInstance: (instance: InstanceNode) => {
      const cached = instanceMainCache.get(instance.id);
      if (cached) return cached;
      const resolved = resolveMainComponent(instance);
      instanceMainCache.set(instance.id, resolved);
      return resolved;
    },
  };
}
