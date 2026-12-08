/**
 * FIG. 06 — JSON Schema & Structured Output ABI Validator (client).
 *
 * Drives the browser-pure evaluation engine in src/lib/engines/schema-validator.ts with zero
 * network calls, zero innerHTML, and zero inline style attributes (strict CSP).
 */
import type { Dict } from '../lib/i18n/index.ts';
import {
  exceedsInputByteLimit,
  scanSchemaText,
  type ApiSurface,
  type Classification,
  type Diagnostic,
  type ProviderId,
  type ScanReport,
  type SchemaMetricSummary,
  type SchemaPresetId,
} from '../lib/engines/schema-validator.ts';
import {
  $$,
  announcer,
  clear,
  copyText,
  debounce,
  downloadText,
  fmt,
  h,
  must,
  numberFormat,
  readJson,
} from './dom.ts';

type Strings = Omit<
  Dict['schemaValidator'],
  'methodology' | 'metaTitle' | 'metaDescription' | 'intro'
>;

interface SvData {
  defaultPreset: SchemaPresetId;
  defaultSurfaces: ApiSurface[];
  allSurfaces: ApiSurface[];
  presets: Record<SchemaPresetId, string>;
  repoUrl: string;
  t: Strings;
  common: {
    copy: string;
    copied: string;
    copyFailed: string;
    reset: string;
    externalLink: string;
  };
  exportJson: string;
}

const BADGE_META: Readonly<Record<Classification, { cls: string; glyph: string }>> = {
  REJECT: { cls: 'sv-badge sv-badge-reject', glyph: '✕' },
  SILENT_STRIP: { cls: 'sv-badge sv-badge-strip', glyph: '⚠' },
  UNKNOWN: { cls: 'sv-badge sv-badge-unknown', glyph: '?' },
};

function init(): void {
  const root = document.querySelector<HTMLElement>('[data-sv]');
  if (!root) return;

  const data = readJson<SvData>('sv-data');
  const t = data.t;
  const nf = numberFormat({ maximumFractionDigits: 0 });
  const num = (v: number): string => nf.format(v);
  const announce = announcer(must('[data-sv-live]', root), 450);

  const presetBtns = $$<HTMLButtonElement>('[data-sv-preset]', root);
  const surfaceBoxes = $$<HTMLInputElement>('[data-sv-surface]', root);
  const assumeStrictBox = must<HTMLInputElement>('[data-sv-assume-strict]', root);
  const editor = must<HTMLTextAreaElement>('[data-sv-input]', root);
  const kindBadge = must('[data-sv-kind]', root);
  const formatBtn = must<HTMLButtonElement>('[data-sv-format]', root);
  const resetBtn = must<HTMLButtonElement>('[data-sv-reset]', root);

  const countEls: Record<Classification, HTMLElement> = {
    REJECT: must('[data-sv-count="REJECT"]', root),
    SILENT_STRIP: must('[data-sv-count="SILENT_STRIP"]', root),
    UNKNOWN: must('[data-sv-count="UNKNOWN"]', root),
  };
  const surfaceRowsEl = must('[data-sv-surface-rows]', root);
  const metricsWrap = must('[data-sv-metrics]', root);

  const copyBtn = must<HTMLButtonElement>('[data-sv-copy-report]', root);
  const downloadBtn = must<HTMLButtonElement>('[data-sv-download-report]', root);
  const copyStatusEl = must('[data-sv-copy-status]', root);

  const classFilterBtns = $$<HTMLButtonElement>('[data-sv-filter-class]', root);
  const providerFilterBtns = $$<HTMLButtonElement>('[data-sv-filter-provider]', root);
  const bannerEl = must('[data-sv-banner]', root);
  const bannerTitleEl = must('[data-sv-banner-title]', root);
  const bannerBodyEl = must('[data-sv-banner-body]', root);
  const listEl = must<HTMLOListElement>('[data-sv-list]', root);

  const defaultSurfaceSet = new Set<ApiSurface>(data.defaultSurfaces);

  const state = {
    activePreset: data.defaultPreset as SchemaPresetId,
    filterClass: 'all' as 'all' | Classification,
    filterProvider: 'all' as 'all' | ProviderId,
    lastReport: null as ScanReport | null,
    lastScannedText: '',
    lastCopyMsg: '',
    copyTimer: 0,
  };

  function selectedSurfaces(): ApiSurface[] {
    return surfaceBoxes
      .filter((box) => box.checked)
      .map((box) => box.value as ApiSurface);
  }

  function syncPresetButtons(): void {
    const cur = editor.value.trim();
    for (const btn of presetBtns) {
      const id = btn.dataset.svPreset as SchemaPresetId;
      const matches = cur === data.presets[id].trim();
      btn.setAttribute('aria-pressed', String(matches));
    }
  }

  function syncFilterButtons(): void {
    for (const btn of classFilterBtns) {
      btn.setAttribute('aria-pressed', String(btn.dataset.svFilterClass === state.filterClass));
    }
    for (const btn of providerFilterBtns) {
      btn.setAttribute('aria-pressed', String(btn.dataset.svFilterProvider === state.filterProvider));
    }
  }

  function renderDetailTemplate(template: string, detail: string): (string | Node)[] {
    const parts = template.split('{detail}');
    if (parts.length === 1) return [template];
    const nodes: (string | Node)[] = [];
    parts.forEach((part, idx) => {
      if (part) nodes.push(part);
      if (idx < parts.length - 1 && detail) {
        nodes.push(h('span', { class: 'ltr' }, detail));
      }
    });
    return nodes;
  }

  function showBanner(
    kind: 'clean' | 'error' | 'info',
    title: string,
    body: string | readonly (string | Node)[],
  ): void {
    bannerEl.hidden = false;
    bannerEl.dataset.state = kind;
    bannerTitleEl.textContent = title;
    clear(bannerBodyEl);
    if (typeof body === 'string') {
      bannerBodyEl.textContent = body;
    } else {
      for (const part of body) {
        bannerBodyEl.appendChild(typeof part === 'string' ? document.createTextNode(part) : part);
      }
    }
  }

  function hideBanner(): void {
    bannerEl.hidden = true;
    delete bannerEl.dataset.state;
  }

  function renderMetrics(schemas: readonly SchemaMetricSummary[]): void {
    clear(metricsWrap);
    for (const entry of schemas) {
      const m = entry.metrics;
      const block = h('div', { class: 'sv-schema-metric-block' });
      if (schemas.length > 1 || entry.name) {
        block.appendChild(
          h(
            'p',
            { class: 'sv-schema-metric-title' },
            h('span', { class: 'label' }, t.metricSchema),
            h('code', { class: 'ltr' }, entry.name || entry.pointerPrefix),
          ),
        );
      }

      const cells: Array<{ label: string; value: string; warn?: boolean }> = [
        { label: t.metricDepth, value: num(m.maxDepth), warn: m.maxDepth > 10 },
        { label: t.metricObjects, value: num(m.objectCount) },
        { label: t.metricProperties, value: num(m.propertyCount), warn: m.propertyCount > 5_000 },
        { label: t.metricOptional, value: num(m.optionalPropertyCount) },
        { label: t.metricUnions, value: num(m.unionCount), warn: m.unionCount >= 12 },
        { label: t.metricEnums, value: num(m.enumValueCount), warn: m.enumValueCount > 1_000 },
        {
          label: t.metricCycles,
          value: num(m.cycles.length),
          warn: m.cycles.some((c) => !c.bounded),
        },
        { label: t.metricScore, value: num(m.complexityScore), warn: m.complexityScore > 120 },
      ];

      const dl = h('dl', { class: 'sv-metrics' });
      for (const cell of cells) {
        dl.appendChild(
          h(
            'div',
            { class: cell.warn ? 'sv-metric sv-metric-warn' : 'sv-metric' },
            h('dt', { class: 'label' }, cell.label),
            h('dd', { class: 'mono-num' }, cell.value),
          ),
        );
      }
      block.appendChild(dl);
      metricsWrap.appendChild(block);
    }
  }

  function renderDiagnosticItem(diag: Diagnostic): HTMLLIElement {
    const meta = BADGE_META[diag.classification];
    const head = h(
      'div',
      { class: 'sv-diag-head' },
      h(
        'span',
        { class: meta.cls },
        h('span', { 'aria-hidden': 'true' }, meta.glyph),
        ' ',
        t.classifications[diag.classification],
      ),
      h('code', { class: 'sv-rule-id ltr' }, diag.ruleId),
      h('span', { class: 'sv-surface-tag ltr' }, diag.apiSurface),
      h('span', { class: 'sv-surface-tag ltr' }, diag.modelFamily),
    );

    const pointerRow = h(
      'div',
      { class: 'sv-pointer-row' },
      h('span', { class: 'label' }, t.pointerLabel),
      h('code', { class: 'sv-pointer-code ltr' }, diag.jsonPointer),
    );

    const detailEl = diag.detail
      ? h('p', { class: 'sv-diag-detail ltr' }, diag.detail)
      : null;

    const msgEl = h('p', { class: 'sv-diag-msg ltr' }, diag.message);

    const fixEl = h(
      'p',
      { class: 'sv-diag-fix' },
      h('span', { class: 'sv-diag-fix-label' }, `${t.fixLabel}: `),
      h('span', { class: 'ltr' }, diag.suggestion),
    );

    const foot = h(
      'div',
      { class: 'sv-diag-foot' },
      h(
        'span',
        undefined,
        `${t.verifiedLabel}: `,
        h('span', { class: 'ltr mono-num' }, diag.lastVerified),
      ),
      h(
        'a',
        { href: diag.sourceUrl, rel: 'noopener' },
        t.sourceLabel,
        ' ',
        h('span', { class: 'visually-hidden' }, `${diag.ruleId} ${data.common.externalLink}`),
      ),
    );

    return h(
      'li',
      {
        class: 'sv-diag',
        'data-class': diag.classification,
        'data-provider': diag.provider,
        'data-rule': diag.ruleId,
      },
      head,
      pointerRow,
      detailEl,
      msgEl,
      fixEl,
      foot,
    );
  }

  function renderDiagnosticsList(allDiagnostics: readonly Diagnostic[], surfaceCount: number): void {
    clear(listEl);
    if (surfaceCount === 0) {
      showBanner('info', t.surfaces, t.noTargets);
      return;
    }
    if (allDiagnostics.length === 0) {
      showBanner('clean', t.cleanTitle, t.cleanDetail);
      return;
    }

    const filtered = allDiagnostics.filter((d) => {
      if (state.filterClass !== 'all' && d.classification !== state.filterClass) return false;
      if (state.filterProvider !== 'all' && d.provider !== state.filterProvider) return false;
      return true;
    });

    if (filtered.length === 0) {
      showBanner('info', t.diagnosticsTitle, t.noFilterMatch);
      return;
    }

    hideBanner();
    for (const diag of filtered) {
      listEl.appendChild(renderDiagnosticItem(diag));
    }
  }

  function renderSurfaceTable(report: ScanReport): void {
    clear(surfaceRowsEl);
    for (const row of report.summary.bySurface) {
      surfaceRowsEl.appendChild(
        h(
          'tr',
          { 'data-sv-surface-row': row.apiSurface },
          h('th', { scope: 'row' }, t.surfaceNames[row.apiSurface]),
          h('td', { class: row.REJECT > 0 ? 'n sv-num-bad' : 'n sv-num-zero' }, num(row.REJECT)),
          h(
            'td',
            { class: row.SILENT_STRIP > 0 ? 'n sv-num-strip' : 'n sv-num-zero' },
            num(row.SILENT_STRIP),
          ),
          h(
            'td',
            { class: row.UNKNOWN > 0 ? 'n sv-num-unknown' : 'n sv-num-zero' },
            num(row.UNKNOWN),
          ),
          h('td', { class: 'n' }, num(row.total)),
        ),
      );
    }
  }

  function runScan(speak = false): void {
    syncPresetButtons();
    const targets = selectedSurfaces();
    state.lastScannedText = editor.value;
    const outcome = scanSchemaText(editor.value, {
      targets,
      assumeStrict: assumeStrictBox.checked,
      virtualName: `${state.activePreset}.json`,
    });

    if (!outcome.ok) {
      state.lastReport = null;
      copyBtn.disabled = true;
      downloadBtn.disabled = true;
      editor.setAttribute('aria-invalid', 'true');
      editor.setAttribute('aria-describedby', 'sv-banner-body');
      kindBadge.textContent = '—';
      countEls.REJECT.textContent = num(0);
      countEls.SILENT_STRIP.textContent = num(0);
      countEls.UNKNOWN.textContent = num(0);
      clear(surfaceRowsEl);
      clear(metricsWrap);
      clear(listEl);

      if (outcome.errorCode === 'invalid-json') {
        const detail = outcome.parseMessage ?? '';
        showBanner('error', t.diagnosticsTitle, renderDetailTemplate(t.errors['invalid-json'], detail));
        if (speak) {
          const isolated = detail ? `\u2068${detail}\u2069` : '';
          announce(fmt(t.announceError, { message: fmt(t.errors['invalid-json'], { detail: isolated }) }));
        }
      } else {
        const errMsg = t.errors[outcome.errorCode];
        showBanner('error', t.diagnosticsTitle, errMsg);
        if (speak) announce(fmt(t.announceError, { message: errMsg }));
      }
      return;
    }

    editor.removeAttribute('aria-invalid');
    editor.removeAttribute('aria-describedby');
    state.lastReport = outcome.report;
    copyBtn.disabled = false;
    downloadBtn.disabled = false;
    kindBadge.textContent = t.kinds[outcome.artifact.kind];

    const counts = outcome.report.summary.counts;
    countEls.REJECT.textContent = num(counts.REJECT);
    countEls.SILENT_STRIP.textContent = num(counts.SILENT_STRIP);
    countEls.UNKNOWN.textContent = num(counts.UNKNOWN);

    renderSurfaceTable(outcome.report);
    renderMetrics(outcome.artifactReport.schemas);
    renderDiagnosticsList(outcome.artifactReport.diagnostics, targets.length);

    if (speak) {
      announce(
        fmt(t.announceSummary, {
          reject: num(counts.REJECT),
          strip: num(counts.SILENT_STRIP),
          unknown: num(counts.UNKNOWN),
        }),
      );
    }
  }

  function showCopyFeedback(ok: boolean): void {
    window.clearTimeout(state.copyTimer);
    let msg = ok ? data.common.copied : data.common.copyFailed;
    // Append a no-break space when identical to the last status so VoiceOver re-announces it.
    if (msg === state.lastCopyMsg) msg += '\u00A0';
    state.lastCopyMsg = msg;
    copyStatusEl.textContent = '';
    copyStatusEl.dataset.state = ok ? 'ok' : 'error';
    window.requestAnimationFrame(() => {
      copyStatusEl.textContent = msg;
    });
    state.copyTimer = window.setTimeout(() => {
      copyStatusEl.textContent = '';
      delete copyStatusEl.dataset.state;
    }, 2600);
  }

  /* ---------- Event wiring ---------- */

  const scheduleScan = debounce(() => runScan(false), 140);
  editor.addEventListener('input', scheduleScan);

  for (const btn of presetBtns) {
    btn.addEventListener('click', () => {
      const id = btn.dataset.svPreset as SchemaPresetId;
      state.activePreset = id;
      editor.value = data.presets[id];
      runScan(true);
    });
  }

  for (const box of surfaceBoxes) {
    box.addEventListener('change', () => runScan(true));
  }

  assumeStrictBox.addEventListener('change', () => runScan(true));

  formatBtn.addEventListener('click', () => {
    if (exceedsInputByteLimit(editor.value)) {
      runScan(true);
      return;
    }
    try {
      const parsed = JSON.parse(editor.value);
      editor.value = JSON.stringify(parsed, null, 2);
      runScan(false);
    } catch {
      runScan(true);
    }
  });

  resetBtn.addEventListener('click', () => {
    editor.value = data.presets[state.activePreset];
    for (const box of surfaceBoxes) {
      box.checked = defaultSurfaceSet.has(box.value as ApiSurface);
    }
    assumeStrictBox.checked = false;
    state.filterClass = 'all';
    state.filterProvider = 'all';
    syncFilterButtons();
    runScan(true);
  });

  for (const btn of classFilterBtns) {
    btn.addEventListener('click', () => {
      state.filterClass = btn.dataset.svFilterClass as 'all' | Classification;
      syncFilterButtons();
      if (state.lastReport) {
        renderDiagnosticsList(
          state.lastReport.artifacts[0]?.diagnostics ?? [],
          state.lastReport.targets.length,
        );
      }
    });
  }

  for (const btn of providerFilterBtns) {
    btn.addEventListener('click', () => {
      state.filterProvider = btn.dataset.svFilterProvider as 'all' | ProviderId;
      syncFilterButtons();
      if (state.lastReport) {
        renderDiagnosticsList(
          state.lastReport.artifacts[0]?.diagnostics ?? [],
          state.lastReport.targets.length,
        );
      }
    });
  }

  function ensureFreshReport(): ScanReport | null {
    if (editor.value !== state.lastScannedText) {
      runScan(false);
    }
    return state.lastReport;
  }

  copyBtn.addEventListener('click', async () => {
    const report = ensureFreshReport();
    if (!report) return;
    const ok = await copyText(JSON.stringify(report, null, 2));
    showCopyFeedback(ok);
  });

  downloadBtn.addEventListener('click', () => {
    const report = ensureFreshReport();
    if (!report) return;
    const payload = JSON.stringify(report, null, 2);
    downloadText(`abi-report-${state.activePreset}.json`, 'application/json', `${payload}\n`);
  });

  /* ---------- Initial scan ---------- */
  syncFilterButtons();
  runScan(false);
  root.dataset.svReady = 'true';
}

init();
