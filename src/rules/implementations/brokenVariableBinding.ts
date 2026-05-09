import { getNodePath } from '../../figma/traversal/node-path';
import type { FindingDraft, RuleEvaluator } from '../../figma';
import {
  getPageName,
  getUnsafeNodes,
  isNodeUnsafe,
  markNodeUnsafe,
} from '../../figma';

type RuleProfile = {
  nodesTotal: number;
  candidateNodes: number;
  componentNodes: number;
  componentSetNodes: number;
  extractBindingsCalls: number;
  extractBindingsMs: number;
  componentDefsCalls: number;
  componentDefsMs: number;
  componentSetDefsCalls: number;
  componentSetDefsMs: number;
  scanLoopMs: number;
  findingsBuildMs: number;
  unsafeBefore: number;
  unsafeAfter: number;
};

const ENABLE_DEEP_PROFILE_LOGS = false;

async function scanNodeForVariableIssues(node: BaseNode, profile: RuleProfile, index: Parameters<RuleEvaluator>[0]['index']) {
  profile.extractBindingsCalls += 1;
  const extractStartedAt = Date.now();
  await index.getVariableBindingsForNode(node);
  profile.extractBindingsMs += Date.now() - extractStartedAt;

  if (node.type === 'COMPONENT') {
    profile.componentDefsCalls += 1;
    const componentDefsStartedAt = Date.now();
    await index.getComponentPropertyDefinitions(node as ComponentNode);
    profile.componentDefsMs += Date.now() - componentDefsStartedAt;
  }
  if (node.type === 'COMPONENT_SET') {
    profile.componentSetDefsCalls += 1;
    const componentSetDefsStartedAt = Date.now();
    try {
      const defs = (node as ComponentSetNode).componentPropertyDefinitions;
      Object.keys(defs);
    } catch (err) {
      markNodeUnsafe(node, `componentSet.componentPropertyDefinitions: ${String(err)}`);
    } finally {
      profile.componentSetDefsMs += Date.now() - componentSetDefsStartedAt;
    }
  }
}

export const brokenVariableBinding: RuleEvaluator = async ({ index }) => {
  const findings: FindingDraft[] = [];
  const profile: RuleProfile = {
    nodesTotal: 0,
    candidateNodes: 0,
    componentNodes: 0,
    componentSetNodes: 0,
    extractBindingsCalls: 0,
    extractBindingsMs: 0,
    componentDefsCalls: 0,
    componentDefsMs: 0,
    componentSetDefsCalls: 0,
    componentSetDefsMs: 0,
    scanLoopMs: 0,
    findingsBuildMs: 0,
    unsafeBefore: 0,
    unsafeAfter: 0,
  };

  profile.nodesTotal = index.getAllNodes().length;
  const nodes = index.getVariableBindingCandidateNodes();
  profile.candidateNodes = nodes.length;
  profile.unsafeBefore = getUnsafeNodes().length;
  const scanLoopStartedAt = Date.now();
  for (const node of nodes) {
    if (node.type === 'COMPONENT') profile.componentNodes += 1;
    if (node.type === 'COMPONENT_SET') profile.componentSetNodes += 1;
    // eslint-disable-next-line no-await-in-loop
    await scanNodeForVariableIssues(node, profile, index);
  }
  profile.scanLoopMs = Date.now() - scanLoopStartedAt;
  profile.unsafeAfter = getUnsafeNodes().length;

  const findingsBuildStartedAt = Date.now();
  for (const { node, reasons } of getUnsafeNodes()) {
    if (!isNodeUnsafe(node)) continue;
    const reason = reasons[0] || 'Unresolved variable binding';
    findings.push({
      message: `Broken variable bindings or component properties (${reason}).`,
      page: getPageName(node),
      nodeId: node.id,
      path: getNodePath(node),
    });
  }
  profile.findingsBuildMs = Date.now() - findingsBuildStartedAt;

  if (ENABLE_DEEP_PROFILE_LOGS) {
    // Temporary deep profile for broken-variable-binding hot path.
    // eslint-disable-next-line no-console
    console.log(
      '[Design Lint] [PROFILE] broken-variable-binding details',
      `nodes=${profile.nodesTotal} candidates=${profile.candidateNodes} components=${profile.componentNodes} componentSets=${profile.componentSetNodes}`,
      `unsafeBefore=${profile.unsafeBefore} unsafeAfter=${profile.unsafeAfter} findings=${findings.length}`,
    );
    // eslint-disable-next-line no-console
    console.log(
      '[Design Lint] [PROFILE] broken-variable-binding phases',
      `scanLoop=${profile.scanLoopMs}ms`,
      `extractBindings=${profile.extractBindingsMs}ms(${profile.extractBindingsCalls})`,
      `componentDefs=${profile.componentDefsMs}ms(${profile.componentDefsCalls})`,
      `componentSetDefs=${profile.componentSetDefsMs}ms(${profile.componentSetDefsCalls})`,
      `buildFindings=${profile.findingsBuildMs}ms`,
    );
  }

  return findings;
};
