import { registerResetHook } from './safeAccess';

export function getComponentKey(node: ComponentNode): string | null {
  const anyNode = node as ComponentNode & { key?: string };
  return typeof anyNode.key === 'string' ? anyNode.key : null;
}

export function getPageName(node: BaseNode): string | undefined {
  let current: BaseNode | null = node;
  while (current && current.type !== 'PAGE') {
    current = current.parent;
  }
  if (current && current.type === 'PAGE') {
    return current.name;
  }
  return undefined;
}

export function areVariantsInSameSet(a: ComponentNode, b: ComponentNode): boolean {
  const pa = a.parent;
  const pb = b.parent;
  if (!pa || !pb) return false;
  return pa === pb && pa.type === 'COMPONENT_SET';
}

export async function resolveMainComponent(instance: InstanceNode): Promise<ComponentNode | null> {
  // In dynamic-page mode sync mainComponent access can throw.
  // Use async accessor only to keep behavior stable across runtime modes.
  return instance.getMainComponentAsync();
}

const textFamiliesSizesCache = new Map<string, { families: string[]; sizes: number[] }>();

registerResetHook(() => {
  textFamiliesSizesCache.clear();
});

export function collectTextFamiliesAndSizes(node: TextNode): { families: Set<string>; sizes: Set<number> } {
  const cached = textFamiliesSizesCache.get(node.id);
  if (cached) {
    return {
      families: new Set(cached.families),
      sizes: new Set(cached.sizes),
    };
  }
  const families = new Set<string>();
  const sizes = new Set<number>();
  const segments = node.getStyledTextSegments(['fontName', 'fontSize']);
  for (const segment of segments) {
    const fontName = (segment as any).fontName as FontName | typeof figma.mixed;
    if (fontName && fontName !== figma.mixed && typeof fontName === 'object' && 'family' in fontName) {
      families.add(fontName.family);
    }
    const size = (segment as any).fontSize as number | typeof figma.mixed;
    if (typeof size === 'number') sizes.add(size);
  }
  textFamiliesSizesCache.set(node.id, {
    families: [...families],
    sizes: [...sizes],
  });
  return { families, sizes };
}
