import type {
  Finding,
  LintConfig,
  LintReport,
  RuleMeta,
  RuleProfile,
  Severity,
  SeveritySetting,
  Totals,
} from '../utils/types';
import { RULE_META } from '../rules'
import { RULE_IMPLEMENTATIONS } from '../rules';
import { resetUnsafeNodes } from '../rules';
import { DEFAULT_LINT_CONFIG } from './config';
import { createDocumentIndex } from './documentIndex';

type RuleResolution = {
  enabled: boolean;
  severity: SeveritySetting;
};

export type RunLintOptions = {
  collectProfile?: boolean;
};

async function ensurePagesLoaded(): Promise<void> {
const loader = (figma as any).loadAllPagesAsync;
  if (typeof loader !== 'function') {
    throw new Error('figma.loadAllPagesAsync is required when using documentAccess: dynamic-page');
  }
  // Must run before any traversal; removing or moving this call will break scans in dynamic-page mode.
  await loader.call(figma);
}

function resolveRule(rule: RuleMeta, config: LintConfig): RuleResolution {
  const levelEnabled = config.levels?.[rule.level] ?? (rule.level !== 'ds');
  const override = config.rules?.[rule.id];
  const enabled = override?.enabled ?? levelEnabled;
  const severity = override?.severity ?? rule.defaultSeverity;
  return { enabled, severity };
}

function normalizeConfig(config?: LintConfig): LintConfig {
  if (!config) return DEFAULT_LINT_CONFIG;
  return {
    levels: Object.assign({}, DEFAULT_LINT_CONFIG.levels, config.levels),
    rules: Object.assign({}, DEFAULT_LINT_CONFIG.rules, config.rules),
    designSystem: Object.assign({}, DEFAULT_LINT_CONFIG.designSystem, config.designSystem),
  };
}

function toTotals(findings: Finding[]): Totals {
  const totals: Totals = { total: findings.length, errors: 0, warns: 0, infos: 0 };
  for (const f of findings) {
    if (f.severity === 'error') totals.errors++;
    else if (f.severity === 'warn') totals.warns++;
    else totals.infos++;
  }
  return totals;
}

export async function runLint(root: DocumentNode, config?: LintConfig, options?: RunLintOptions): Promise<LintReport> {
  const collectProfile = !!options?.collectProfile;
  const runStartedAt = collectProfile ? Date.now() : 0;
  resetUnsafeNodes();

  const pagesLoadStartedAt = collectProfile ? Date.now() : 0;
  await ensurePagesLoaded();
  const pagesLoadDurationMs = collectProfile ? Date.now() - pagesLoadStartedAt : 0;

  const startedAt = Date.now();
  const normalizedConfig = normalizeConfig(config);
  const index = createDocumentIndex(root);
  const findings: Finding[] = [];
  const ruleProfile: RuleProfile[] = [];
  const failureRuleId = 'engine-rule-failure';
  const failureMeta = RULE_META.find((meta) => meta.id === failureRuleId);
  const failureLevel = failureMeta?.level ?? 'structural';

  for (const rule of RULE_META) {
    const resolution = resolveRule(rule, normalizedConfig);
    const evaluator = RULE_IMPLEMENTATIONS[rule.id];
    if (!resolution.enabled) {
      if (collectProfile) {
        ruleProfile.push({
          ruleId: rule.id,
          status: 'skipped',
          durationMs: 0,
          findingsProduced: 0,
          skipReason: 'disabled',
        });
      }
      continue;
    }
    if (resolution.severity === 'off') {
      if (collectProfile) {
        ruleProfile.push({
          ruleId: rule.id,
          status: 'skipped',
          durationMs: 0,
          findingsProduced: 0,
          skipReason: 'severity-off',
        });
      }
      continue;
    }
    if (!evaluator) {
      if (collectProfile) {
        ruleProfile.push({
          ruleId: rule.id,
          status: 'skipped',
          durationMs: 0,
          findingsProduced: 0,
          skipReason: 'missing-implementation',
        });
      }
      continue;
    }

    const findingsBeforeRule = findings.length;
    const ruleStartedAt = collectProfile ? Date.now() : 0;
    let drafts: Awaited<ReturnType<typeof evaluator>>;
    try {
      drafts = await evaluator({ root, config: normalizedConfig, index });
    } catch (err) {
      const rawMessage =
        err instanceof Error && err.message ? err.message : String(err);
      const message = rawMessage.length > 200 ? rawMessage.slice(0, 200) : rawMessage;
      // eslint-disable-next-line no-console
      console.error('[Design Lint] rule evaluator failed', rule.id, err);
      findings.push({
        id: `${failureRuleId}:${findings.length + 1}`,
        ruleId: failureRuleId,
        level: failureLevel,
        severity: 'warn',
        message: `Rule "${rule.id}" failed during scan: ${message}`,
        page: '(Engine)',
        component: '(Scan)',
        items: [],
      });
      if (collectProfile) {
        ruleProfile.push({
          ruleId: rule.id,
          status: 'failed',
          durationMs: Date.now() - ruleStartedAt,
          findingsProduced: findings.length - findingsBeforeRule,
          error: message,
        });
      }
      continue;
    }
    for (const draft of drafts) {
      findings.push({
        id: `${rule.id}:${findings.length + 1}`,
        ruleId: rule.id,
        level: rule.level,
        severity: resolution.severity as Severity,
        message: draft.message,
        page: draft.page,
        path: draft.path,
        component: draft.component,
        nodeId: draft.nodeId,
        items: draft.items,
      });
    }
    if (collectProfile) {
      ruleProfile.push({
        ruleId: rule.id,
        status: 'ok',
        durationMs: Date.now() - ruleStartedAt,
        findingsProduced: findings.length - findingsBeforeRule,
      });
    }
  }

  const finishedAt = Date.now();
  const report: LintReport = {
    startedAt,
    finishedAt,
    totals: toTotals(findings),
    findings,
  };
  if (collectProfile) {
    report.profile = {
      totalDurationMs: Date.now() - runStartedAt,
      pagesLoadDurationMs,
      rules: ruleProfile,
    };
  }
  return report;
}
