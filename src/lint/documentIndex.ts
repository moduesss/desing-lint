export type DocumentIndex = {
  getAllNodes: () => ReadonlyArray<BaseNode>;
  getTextNodes: () => ReadonlyArray<TextNode>;
  getInstanceNodes: () => ReadonlyArray<InstanceNode>;
  getComponentNodes: () => ReadonlyArray<ComponentNode>;
};

export function createDocumentIndex(root: DocumentNode): DocumentIndex {
  let allNodes: BaseNode[] | null = null;
  let textNodes: TextNode[] | null = null;
  let instanceNodes: InstanceNode[] | null = null;
  let componentNodes: ComponentNode[] | null = null;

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
  };
}
