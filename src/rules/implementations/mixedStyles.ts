import { getNodePath } from '../../figma/traversal/node-path';
import type { FindingDraft, RuleEvaluator } from '../../figma';
import { getPageName, isNodeUnsafe } from '../../figma';

export const textMixedFontFamily: RuleEvaluator = ({ index }) => {
  const findings: FindingDraft[] = [];
  const scans = index.getTextNodeScans();
  for (const scan of scans) {
    const { node } = scan;
    if (isNodeUnsafe(node)) continue;
    if (scan.hasMixedFontFamily) {
      findings.push({
        message: 'Text node uses multiple font families.',
        page: getPageName(node),
        nodeId: node.id,
        path: getNodePath(node),
      });
    }
  }
  return findings;
};

export const textMixedColorOrDecoration: RuleEvaluator = ({ index }) => {
  const findings: FindingDraft[] = [];
  const scans = index.getTextNodeScans();
  for (const scan of scans) {
    const { node } = scan;
    if (isNodeUnsafe(node)) continue;
    if (scan.hasMixedColorOrDecoration) {
      findings.push({
        message: 'Text node mixes color or decoration while keeping font family and size consistent.',
        page: getPageName(node),
        nodeId: node.id,
        path: getNodePath(node),
      });
    }
  }
  return findings;
};
