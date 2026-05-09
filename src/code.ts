import uiHtml from '../dist/ui.html';
import { runLint, RULE_META } from './lint'
import { DEFAULT_LINT_CONFIG } from './lint/config';
import { getNodePath } from './figma/traversal/node-path';
import type { LintConfig, LintReport, LintRunProfile, PluginToUi, UiToPlugin } from './utils/types';

figma.showUI(uiHtml, { width: 620, height: 760 });

let currentConfig: LintConfig = DEFAULT_LINT_CONFIG;
let lastReport: LintReport | null = null;

function post(msg: PluginToUi) {
  figma.ui.postMessage(msg);
}

const log = (...args: unknown[]) => {
  const text = args.map(v => (typeof v === 'string' ? v : JSON.stringify(v))).join(' ');
  post({ type: 'APPEND_LOG', text });
  // eslint-disable-next-line no-console
  console.log('[Design Lint]', ...args);
};

post({ type: 'RULES', rules: RULE_META });

figma.ui.onmessage = async (msg: UiToPlugin) => {
  if (msg.type === 'RUN_SCAN') {
    await runScan();
  }
  if (msg.type === 'HIGHLIGHT') {
    await highlightNode(msg.nodeId);
  }
  if (msg.type === 'EXPORT_JSON') {
    await exportJson();
  }
};

function logProfile(profile: LintRunProfile) {
  log(`[PROFILE] total=${profile.totalDurationMs}ms pagesLoad=${profile.pagesLoadDurationMs}ms`);
  for (const item of profile.rules) {
    const status = item.skipReason ? `${item.status}:${item.skipReason}` : item.status;
    const errorSuffix = item.error ? ` error="${item.error}"` : '';
    log(`[PROFILE] ${item.ruleId} status=${status} duration=${item.durationMs}ms findings=${item.findingsProduced}${errorSuffix}`);
  }
}

async function runScan() {
  const collectProfile = true;
  post({ type: 'STATUS', status: 'scanning' });
  log('Lint started... (profiling)');
  try {
    const report = await lintDocument(collectProfile);
    lastReport = report;
    log('Lint completed.', report.totals);
    if (report.profile) {
      logProfile(report.profile);
    } else {
      log('[PROFILE] profile is missing in report');
    }
    post({ type: 'RESULTS', report, rules: RULE_META });
    post({ type: 'STATUS', status: 'completed' });
  } catch (err) {
    log('Lint failed:', String(err));
    figma.notify('Scan failed. See logs.');
    post({ type: 'STATUS', status: 'error' });
  }
}

async function lintDocument(collectProfile = false): Promise<LintReport> {
  return runLint(figma.root, currentConfig, { collectProfile });
}

async function highlightNode(nodeId: string) {
  try {
    if (typeof (figma as any).loadAllPagesAsync === 'function') {
      await (figma as any).loadAllPagesAsync();
    }
    const node = typeof (figma as any).getNodeByIdAsync === 'function'
      ? await (figma as any).getNodeByIdAsync(nodeId)
      : figma.getNodeById(nodeId);
    if (!node) {
      figma.notify('Node not found (already deleted?)');
      return;
    }

    let page: BaseNode | null = node;
    while (page && page.type !== 'PAGE') {
      page = page.parent;
    }
    if (!page || page.type !== 'PAGE') {
      figma.notify('Cannot highlight this node');
      return;
    }

    if (typeof (page as any).loadAsync === 'function') {
      await (page as any).loadAsync();
    }
    if (figma.currentPage !== page) {
      if (typeof (figma as any).setCurrentPageAsync === 'function') {
        await (figma as any).setCurrentPageAsync(page as PageNode);
      } else {
        figma.currentPage = page;
      }
    }

    try {
      figma.currentPage.selection = [node as SceneNode];
      figma.viewport.scrollAndZoomIntoView([node as SceneNode]);
    } catch (err) {
      log('Highlight failed', getNodePath(node), String(err));
      figma.notify('Cannot highlight this node');
    }
  } catch (err) {
    log('Highlight failed', String(err));
    figma.notify('Cannot highlight this node');
  }
}

async function exportJson() {
  const report = lastReport ?? await lintDocument();
  const payload = JSON.stringify({ report, rules: RULE_META }, null, 2);
  await figma.createNodeFromSvg(`<svg/>`);
  log('JSON exported', payload.slice(0, 200) + (payload.length > 200 ? '…' : ''));
  figma.notify('JSON готов. Скопируйте его из панели логов (в UI).');
  post({ type: 'RESULTS', report, rules: RULE_META });
  post({ type: 'STATUS', status: 'completed' });
}
