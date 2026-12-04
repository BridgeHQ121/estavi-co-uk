/**
 * Token & Cost Comparator — client behaviour.
 *
 * The pure helpers at the top (defaults, cost rows, formatting, chip labels) are also imported
 * by src/views/tools/TokenCostView.astro so the default state is rendered at build time with
 * exactly the same numbers. The DOM part only runs in the browser (guarded at the bottom).
 *
 * Everything is built with createElement/textContent (dom.ts helpers): typed text can never
 * become markup. Bars are SVG <rect> widths, so no style attributes are needed for the CSP.
 */
import { countTokens, estimateCost, PROFILES, tokenize, type Profile, type Token, type TokenStats } from '../lib/engines/tokenizer.ts';
import { DEFAULT_GBP_PER_USD, MODEL_RATES, type ModelRate } from '../lib/pricing.ts';
import { presetPairs, type PresetId, type PresetPair } from '../lib/presets.ts';
import type { Lang } from '../lib/locales.ts';
import { $$, announcer, clampNumber, clear, debounce, downloadText, fmt, h, must, readJson } from './dom.ts';

/* ---------- Pure helpers (shared with the server render) ---------- */

export const MAX_CHIPS = 400;
export const DEFAULT_PRESET: PresetId = 'support';
export const DEFAULT_PROFILE: Profile = 'o200k';

export type Side = 'a' | 'b';

export interface Settings {
  requestsPerDay: number;
  outputTokens: number;
  /** Percentage 0..100. */
  cacheHit: number;
  /** GBP per USD. */
  fx: number;
  priced: Side;
  scaleOutput: boolean;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  requestsPerDay: 1000,
  outputTokens: 300,
  cacheHit: 0,
  fx: DEFAULT_GBP_PER_USD,
  priced: 'b',
  scaleOutput: true,
};

export interface EditableRate {
  input: number;
  cached: number | null;
  output: number;
}

export function defaultRates(): Record<string, EditableRate> {
  return Object.fromEntries(MODEL_RATES.map((m) => [m.id, { input: m.input, cached: m.cached, output: m.output }]));
}

export const COLUMN_KEYS = ['model', 'tokenizer', 'input', 'cached', 'output', 'inputTokens', 'perRequest', 'monthlyUsd', 'monthlyGbp', 'annualUsd', 'annualGbp'] as const;
export type ColumnKey = (typeof COLUMN_KEYS)[number];
export const RATE_KEYS = ['input', 'cached', 'output'] as const;
export type RateKey = (typeof RATE_KEYS)[number];

export interface CostRow {
  id: string;
  model: string;
  vendor: ModelRate['vendor'];
  tokenizer: Profile;
  hosted: boolean;
  input: number;
  cached: number | null;
  output: number;
  inputTokens: number;
  outputTokens: number;
  perRequest: number;
  monthlyUsd: number;
  monthlyGbp: number;
  annualUsd: number;
  annualGbp: number;
}

/** One row per reference model. Each model counts tokens with its own tokenizer family. */
export function computeRows(
  textA: string,
  textB: string,
  settings: Readonly<Settings>,
  rates: Readonly<Record<string, EditableRate>>,
  precomputed?: Partial<Record<Profile, { a: number; b: number }>>,
): CostRow[] {
  const counts = new Map<Profile, { a: number; b: number }>();
  if (precomputed) {
    for (const [k, v] of Object.entries(precomputed)) {
      if (v) counts.set(k as Profile, v);
    }
  }
  const countsFor = (p: Profile) => {
    let c = counts.get(p);
    if (!c) {
      c = { a: countTokens(textA, p), b: countTokens(textB, p) };
      counts.set(p, c);
    }
    return c;
  };
  return MODEL_RATES.map((m) => {
    const r = rates[m.id] ?? m;
    const c = countsFor(m.profile);
    const inputTokens = settings.priced === 'a' ? c.a : c.b;
    // Answers usually come back in the language of the prompt, so text B's token tax applies to output too.
    const scale = settings.priced === 'b' && settings.scaleOutput && c.a > 0 && c.b > 0 ? c.b / c.a : 1;
    const outputTokens = Math.round(Math.max(0, settings.outputTokens) * scale);
    const cost = estimateCost(
      { input: r.input, cached: r.cached, output: r.output },
      { inputTokens, outputTokens, requestsPerDay: settings.requestsPerDay, cacheHit: settings.cacheHit / 100 },
    );
    const fx = settings.fx;
    return {
      id: m.id,
      model: m.name,
      vendor: m.vendor,
      tokenizer: m.profile,
      hosted: Boolean(m.hosted),
      input: r.input,
      cached: r.cached,
      output: r.output,
      inputTokens,
      outputTokens,
      perRequest: cost.perRequest,
      monthlyUsd: cost.monthly,
      monthlyGbp: cost.monthly * fx,
      annualUsd: cost.annual,
      annualGbp: cost.annual * fx,
    };
  });
}

export interface Formatter {
  count(n: number): string;
  ratio(n: number): string;
  dec(n: number, digits?: number): string;
  money(n: number, currency: 'USD' | 'GBP'): string;
  rate(n: number | null): string;
}

/** Locale-aware formatting (Gregorian-pinned Intl locale from the page). */
export function makeFormat(intl: string): Formatter {
  const count = new Intl.NumberFormat(intl, { maximumFractionDigits: 0 });
  const decs = new Map<number, Intl.NumberFormat>();
  const dec = (n: number, digits = 2) => {
    let f = decs.get(digits);
    if (!f) {
      f = new Intl.NumberFormat(intl, { minimumFractionDigits: digits, maximumFractionDigits: digits });
      decs.set(digits, f);
    }
    return f.format(n);
  };
  const money = new Map<string, Intl.NumberFormat>();
  const moneyFmt = (n: number, currency: 'USD' | 'GBP') => {
    const abs = Math.abs(n);
    const kind = abs === 0 ? 'z' : abs < 0.01 ? 's' : abs < 100 ? 'c' : 'w';
    const key = `${currency}:${kind}`;
    let f = money.get(key);
    if (!f) {
      const base: Intl.NumberFormatOptions = { style: 'currency', currency, currencyDisplay: 'narrowSymbol' };
      const opts: Intl.NumberFormatOptions =
        kind === 's' ? { ...base, maximumSignificantDigits: 2 } : kind === 'w' ? { ...base, maximumFractionDigits: 0 } : { ...base, minimumFractionDigits: 2, maximumFractionDigits: 2 };
      f = new Intl.NumberFormat(intl, opts);
      money.set(key, f);
    }
    return f.format(n);
  };
  const rateFmt = new Intl.NumberFormat(intl, { maximumFractionDigits: 4 });
  return {
    count: (n) => count.format(n),
    ratio: (n) => `${dec(n, 2)}×`,
    dec,
    money: moneyFmt,
    rate: (n) => (n === null ? '' : rateFmt.format(n)),
  };
}

export const STAT_KEYS = ['tokens', 'chars', 'words', 'bytes', 'charsPerToken', 'density'] as const;
export type StatKey = (typeof STAT_KEYS)[number];

export function statValue(stats: TokenStats, key: StatKey): number {
  switch (key) {
    case 'tokens':
      return stats.tokenCount;
    case 'chars':
      return stats.chars;
    case 'words':
      return stats.words;
    case 'bytes':
      return stats.bytes;
    case 'charsPerToken':
      return stats.charsPerToken;
    case 'density':
      return stats.inflation;
  }
}

export function formatStat(F: Formatter, key: StatKey, v: number): string {
  if (key === 'charsPerToken') return F.dec(v, 2);
  if (key === 'density') return F.ratio(v);
  return F.count(v);
}

/** Text for a numeric cost-table cell. */
export function cellText(F: Formatter, row: CostRow, key: ColumnKey): string {
  switch (key) {
    case 'model':
      return row.model;
    case 'tokenizer':
      return row.tokenizer;
    case 'input':
    case 'output':
      return F.rate(row[key]);
    case 'cached':
      return F.rate(row.cached);
    case 'inputTokens':
      return F.count(row.inputTokens);
    case 'perRequest':
    case 'monthlyUsd':
    case 'annualUsd':
      return F.money(row[key], 'USD');
    case 'monthlyGbp':
    case 'annualGbp':
      return F.money(row[key], 'GBP');
  }
}

/** Visible chip text: whitespace and invisible joiners are drawn, continuation pieces get an arrow. */
export function chipLabel(tok: Token): string {
  if (tok.cont) return '↳';
  if (tok.script === 'zwnj') return 'ZWNJ';
  return tok.text
    .replace(/\r\n|\r|\n/g, '↵')
    .replace(/\t/g, '⇥')
    .replace(/‌/g, '¦')
    .replace(/[^\S\r\n]/gu, '·');
}

export function taxRatio(a: number, b: number): number {
  return a > 0 ? b / a : 0;
}

/** Reading direction of a text from its first strong letter, so chips follow the text's own order. */
export function textDir(text: string): 'ltr' | 'rtl' {
  const first = text.match(/\p{L}/u)?.[0] ?? '';
  return /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u.test(first) ? 'rtl' : 'ltr';
}

/* ---------- Browser behaviour ---------- */

interface Copy {
  chipsTitle: string;
  chipDetail: string;
  chipCont: string;
  chipsTruncated: string;
  scripts: Record<string, string>;
  taxExplain: string;
  announce: string;
  columns: Record<ColumnKey, string>;
  textA: string;
  textB: string;
  costCaption: string;
}

interface Data {
  lang: Lang;
  intl: string;
  t: Copy;
}

type SortState = { key: ColumnKey | null; dir: 1 | -1 };

function readNumber(input: HTMLInputElement, min: number, max: number, fallback: number): number {
  if (input.value.trim() === '') return fallback;
  return clampNumber(input.valueAsNumber, min, max, fallback);
}

function csvCell(v: string | number | null): string {
  const s = v === null ? '' : typeof v === 'number' ? String(Number(v.toFixed(6))) : v;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function init(root: HTMLElement): void {
  const data = readJson<Data>('tc-data');
  const t = data.t;
  const F = makeFormat(document.documentElement.dataset.intl || data.intl);
  const pairs: PresetPair[] = presetPairs(data.lang);
  const announce = announcer(must('#tc-live', root), 700);

  const presetSel = must<HTMLSelectElement>('#tc-preset', root);
  const profileSel = must<HTMLSelectElement>('#tc-profile', root);
  const editors: Record<Side, HTMLTextAreaElement> = {
    a: must<HTMLTextAreaElement>('#tc-text-a', root),
    b: must<HTMLTextAreaElement>('#tc-text-b', root),
  };
  const langBadges: Record<Side, HTMLElement> = { a: must('#tc-lang-a', root), b: must('#tc-lang-b', root) };
  const table = must<HTMLTableElement>('#tc-cost', root);
  const tbody = must<HTMLTableSectionElement>('tbody', table);
  const inputs = {
    rpd: must<HTMLInputElement>('#tc-rpd', root),
    out: must<HTMLInputElement>('#tc-out', root),
    cache: must<HTMLInputElement>('#tc-cache', root),
    fx: must<HTMLInputElement>('#tc-fx', root),
    scale: must<HTMLInputElement>('#tc-scale', root),
  };

  let profile: Profile = PROFILES.includes(profileSel.value as Profile) ? (profileSel.value as Profile) : DEFAULT_PROFILE;
  let rates = defaultRates();
  let rows: CostRow[] = [];
  const sort: SortState = { key: null, dir: 1 };
  const stats: Partial<Record<Side, TokenStats>> = {};
  const active: Record<Side, number> = { a: 0, b: 0 };

  /* ----- Editors, stats, token tax ----- */

  function setPair(pair: PresetPair): void {
    editors.a.value = pair.a;
    editors.b.value = pair.b;
    setLang('a', pair.langA);
    setLang('b', pair.langB);
    const kind = pair.id === 'code' ? 'code' : 'prose';
    editors.a.dataset.kind = kind;
    editors.b.dataset.kind = kind;
  }

  function setLang(side: Side, tag: string): void {
    editors[side].lang = tag;
    langBadges[side].textContent = tag;
  }

  function renderStats(side: Side, s: TokenStats): void {
    for (const key of STAT_KEYS) {
      const el = must(`[data-stats="${side}"] [data-stat="${key}"]`, root);
      const v = statValue(s, key);
      el.dataset.v = String(v);
      el.textContent = formatStat(F, key, v);
    }
  }

  function renderTax(a: number, b: number): number {
    const ratio = taxRatio(a, b);
    const value = must('#tc-tax', root);
    value.dataset.v = String(ratio);
    value.textContent = F.ratio(ratio);
    must('#tc-tax-explain', root).textContent = fmt(t.taxExplain, { ratio: F.dec(ratio, 2) });
    const max = Math.max(a, b, 1);
    for (const [side, n] of [['a', a] as const, ['b', b] as const]) {
      must(`#tc-taxbar-${side} rect`, root).setAttribute('width', ((n / max) * 100).toFixed(2));
      const count = must(`#tc-taxcount-${side}`, root);
      count.dataset.v = String(n);
      count.textContent = F.count(n);
    }
    return ratio;
  }

  /* ----- Token chips (one listbox per text, aria-activedescendant) ----- */

  function chipDetail(tok: Token, index: number): string {
    const detail = fmt(t.chipDetail, { index: F.count(index + 1), bytes: F.count(tok.bytes), script: t.scripts[tok.script] ?? tok.script });
    return tok.cont ? `${detail} · ${t.chipCont}` : detail;
  }

  function renderChips(side: Side, s: TokenStats): void {
    const list = must(`#tc-chips-${side}`, root);
    clear(list);
    list.dir = textDir(editors[side].value);
    const shown = Math.min(s.tokens.length, MAX_CHIPS);
    for (let i = 0; i < shown; i++) {
      const tok = s.tokens[i];
      const label = chipLabel(tok);
      const cls = ['tc-chip', tok.cont ? 'tc-chip-cont' : `tc-c${(i % 6) + 1}`];
      if (tok.script === 'space' || tok.script === 'newline' || tok.script === 'zwnj') cls.push('tc-chip-ws');
      const chip = h(
        'span',
        { role: 'option', id: `tc-${side}-chip-${i}`, class: cls.join(' '), 'aria-selected': 'false', 'data-i': i, 'aria-label': `${label} — ${chipDetail(tok, i)}` },
        label,
      );
      if (tok.script === 'zwnj' || tok.script === 'newline' || tok.script === 'space') chip.dir = 'ltr';
      list.appendChild(chip);
    }
    const trunc = must(`#tc-trunc-${side}`, root);
    trunc.hidden = s.tokens.length <= MAX_CHIPS;
    trunc.textContent = trunc.hidden ? '' : fmt(t.chipsTruncated, { shown: F.count(shown), total: F.count(s.tokens.length) });
    list.dataset.count = String(shown);
    setActive(side, Math.min(active[side], Math.max(0, shown - 1)), false);
  }

  function setActive(side: Side, index: number, scroll: boolean): void {
    const list = must(`#tc-chips-${side}`, root);
    const inspect = must(`#tc-inspect-${side}`, root);
    const s = stats[side];
    const prev = list.querySelector('[aria-selected="true"]');
    prev?.setAttribute('aria-selected', 'false');
    clear(inspect);
    if (!s || s.tokens.length === 0) {
      list.removeAttribute('aria-activedescendant');
      inspect.removeAttribute('data-index');
      inspect.removeAttribute('data-bytes');
      return;
    }
    active[side] = index;
    const chip = document.getElementById(`tc-${side}-chip-${index}`);
    if (!chip) return;
    chip.setAttribute('aria-selected', 'true');
    list.setAttribute('aria-activedescendant', chip.id);
    if (scroll) chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const tok = s.tokens[index];
    inspect.dataset.index = String(index + 1);
    inspect.dataset.bytes = String(tok.bytes);
    inspect.append(h('span', { class: `tc-chip tc-inspect-chip ${tok.cont ? 'tc-chip-cont' : `tc-c${(index % 6) + 1}`}`, 'aria-hidden': 'true' }, chipLabel(tok)), h('span', {}, chipDetail(tok, index)));
  }

  function bindChips(side: Side): void {
    const list = must(`#tc-chips-${side}`, root);
    const chipIndex = (target: EventTarget | null) => {
      const chip = target instanceof Element ? target.closest<HTMLElement>('[role="option"]') : null;
      return chip && list.contains(chip) ? Number(chip.dataset.i) : -1;
    };
    list.addEventListener('pointerover', (e) => {
      const i = chipIndex(e.target);
      if (i >= 0 && i !== active[side]) setActive(side, i, false);
    });
    list.addEventListener('click', (e) => {
      const i = chipIndex(e.target);
      if (i >= 0) {
        setActive(side, i, false);
        list.focus({ preventScroll: true });
      }
    });
    list.addEventListener('keydown', (e) => {
      const count = Number(list.dataset.count ?? '0');
      if (!count) return;
      const rtl = getComputedStyle(list).direction === 'rtl';
      let next = active[side];
      switch (e.key) {
        case 'ArrowDown':
          next += 1;
          break;
        case 'ArrowUp':
          next -= 1;
          break;
        case 'ArrowRight':
          next += rtl ? -1 : 1;
          break;
        case 'ArrowLeft':
          next += rtl ? 1 : -1;
          break;
        case 'Home':
          next = 0;
          break;
        case 'End':
          next = count - 1;
          break;
        case 'PageDown':
          next += 10;
          break;
        case 'PageUp':
          next -= 10;
          break;
        default:
          return;
      }
      e.preventDefault();
      setActive(side, Math.max(0, Math.min(count - 1, next)), true);
    });
  }

  /* ----- Cost table ----- */

  function settings(): Settings {
    const priced = root.querySelector<HTMLInputElement>('input[name="tc-priced"]:checked')?.value === 'a' ? 'a' : 'b';
    return {
      requestsPerDay: readNumber(inputs.rpd, 0, 1e9, DEFAULT_SETTINGS.requestsPerDay),
      outputTokens: readNumber(inputs.out, 0, 1e7, DEFAULT_SETTINGS.outputTokens),
      cacheHit: readNumber(inputs.cache, 0, 100, DEFAULT_SETTINGS.cacheHit),
      fx: readNumber(inputs.fx, 0, 100, DEFAULT_SETTINGS.fx),
      priced,
      scaleOutput: inputs.scale.checked,
    };
  }

  function readRates(): void {
    for (const tr of $$<HTMLTableRowElement>('tr[data-model]', tbody)) {
      const id = tr.dataset.model ?? '';
      const base = MODEL_RATES.find((m) => m.id === id);
      if (!base) continue;
      const get = (key: RateKey) => must<HTMLInputElement>(`input[data-rate="${key}"]`, tr);
      const cachedInput = get('cached');
      rates[id] = {
        input: readNumber(get('input'), 0, 1e6, base.input),
        cached: cachedInput.value.trim() === '' ? null : readNumber(cachedInput, 0, 1e6, base.cached ?? base.input),
        output: readNumber(get('output'), 0, 1e6, base.output),
      };
    }
  }

  function renderCost(): void {
    const precomputed =
      stats.a && stats.b && stats.a.profile === profile && stats.b.profile === profile
        ? { [profile]: { a: stats.a.tokenCount, b: stats.b.tokenCount } }
        : undefined;
    rows = computeRows(editors.a.value, editors.b.value, settings(), rates, precomputed);
    const maxMonthly = Math.max(0, ...rows.map((r) => r.monthlyUsd));
    for (const row of rows) {
      const tr = tbody.querySelector<HTMLTableRowElement>(`tr[data-model="${row.id}"]`);
      if (!tr) continue;
      for (const cell of $$<HTMLElement>('[data-cell]', tr)) {
        const key = cell.dataset.cell as ColumnKey;
        const v = row[key];
        cell.dataset.v = v === null ? '' : String(v);
        if (key === 'input' || key === 'cached' || key === 'output' || key === 'model') continue;
        const target = cell.querySelector<HTMLElement>('.tc-val') ?? cell;
        target.textContent = cellText(F, row, key);
      }
      const bar = tr.querySelector('.tc-bar rect');
      bar?.setAttribute('width', (maxMonthly > 0 ? (row.monthlyUsd / maxMonthly) * 100 : 0).toFixed(2));
    }
    applySort();
  }

  function sortValue(row: CostRow, key: ColumnKey): number | string {
    if (key === 'model' || key === 'tokenizer') return row[key];
    const v = row[key];
    return v === null ? Number.POSITIVE_INFINITY : v;
  }

  function applySort(): void {
    for (const th of $$<HTMLTableCellElement>('thead th[data-col]', table)) {
      if (sort.key && th.dataset.col === sort.key) th.setAttribute('aria-sort', sort.dir === 1 ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    }
    const order = rows.map((r, i) => ({ r, i }));
    if (sort.key) {
      const key = sort.key;
      const collator = new Intl.Collator(data.intl, { numeric: true });
      order.sort((x, y) => {
        const a = sortValue(x.r, key);
        const b = sortValue(y.r, key);
        const c = typeof a === 'string' && typeof b === 'string' ? collator.compare(a, b) : (a as number) - (b as number);
        return c === 0 ? x.i - y.i : c * sort.dir;
      });
    }
    const current = $$<HTMLTableRowElement>('tr[data-model]', tbody).map((tr) => tr.dataset.model);
    const wanted = order.map((o) => o.r.id);
    if (current.join('|') === wanted.join('|')) return;
    // Moving rows (not rebuilding them) keeps focus inside a rate input while sorting.
    for (const id of wanted) {
      const tr = tbody.querySelector(`tr[data-model="${id}"]`);
      if (tr) tbody.appendChild(tr);
    }
  }

  function bindSort(): void {
    for (const button of $$<HTMLButtonElement>('button[data-sort]', table)) {
      button.addEventListener('click', () => {
        const key = button.dataset.sort as ColumnKey;
        if (sort.key === key) sort.dir = sort.dir === 1 ? -1 : 1;
        else {
          sort.key = key;
          sort.dir = 1;
        }
        applySort();
      });
    }
  }

  /* ----- Export ----- */

  function exportCsv(): void {
    const header = ['id', ...COLUMN_KEYS.map((k) => (k === 'perRequest' ? `${t.columns[k]} (USD)` : t.columns[k])), 'outputTokens'];
    const lines = [header.map(csvCell).join(',')];
    for (const r of displayedRows()) {
      lines.push(
        [r.id, r.model, r.tokenizer, r.input, r.cached, r.output, r.inputTokens, r.perRequest, r.monthlyUsd, r.monthlyGbp, r.annualUsd, r.annualGbp, r.outputTokens].map(csvCell).join(','),
      );
    }
    downloadText(`estavi-token-cost-${today()}.csv`, 'text/csv', `${lines.join('\r\n')}\r\n`);
  }

  function exportJson(): void {
    const payload = {
      tool: 'estavi.co.uk/tools/token-cost',
      generated: new Date().toISOString(),
      pricing: t.costCaption,
      tokenizerProfile: profile,
      settings: settings(),
      texts: {
        a: { lang: editors.a.lang, tokens: stats.a?.tokenCount ?? 0, chars: stats.a?.chars ?? 0, bytes: stats.a?.bytes ?? 0 },
        b: { lang: editors.b.lang, tokens: stats.b?.tokenCount ?? 0, chars: stats.b?.chars ?? 0, bytes: stats.b?.bytes ?? 0 },
      },
      rows: displayedRows(),
    };
    downloadText(`estavi-token-cost-${today()}.json`, 'application/json', `${JSON.stringify(payload, null, 2)}\n`);
  }

  function displayedRows(): CostRow[] {
    const byId = new Map(rows.map((r) => [r.id, r]));
    return $$<HTMLTableRowElement>('tr[data-model]', tbody)
      .map((tr) => byId.get(tr.dataset.model ?? ''))
      .filter((r): r is CostRow => Boolean(r));
  }

  /* ----- Recompute ----- */

  function recomputeTexts(announceIt: boolean): void {
    for (const side of ['a', 'b'] as const) {
      const s = tokenize(editors[side].value, profile);
      stats[side] = s;
      renderStats(side, s);
      renderChips(side, s);
    }
    const a = stats.a?.tokenCount ?? 0;
    const b = stats.b?.tokenCount ?? 0;
    const ratio = renderTax(a, b);
    renderCost();
    if (announceIt) announce(fmt(t.announce, { a: F.count(a), b: F.count(b), ratio: F.dec(ratio, 2) }));
  }

  const recomputeTextsSoon = debounce(() => recomputeTexts(true), 140);
  const renderCostSoon = debounce(renderCost, 120);

  presetSel.addEventListener('change', () => {
    const pair = pairs.find((p) => p.id === presetSel.value);
    if (!pair) return;
    setPair(pair);
    active.a = 0;
    active.b = 0;
    recomputeTexts(true);
  });
  profileSel.addEventListener('change', () => {
    if (PROFILES.includes(profileSel.value as Profile)) profile = profileSel.value as Profile;
    recomputeTexts(true);
  });
  for (const side of ['a', 'b'] as const) {
    editors[side].addEventListener('input', recomputeTextsSoon);
    bindChips(side);
  }
  must('#tc-swap', root).addEventListener('click', () => {
    const [va, vb] = [editors.a.value, editors.b.value];
    const [la, lb] = [editors.a.lang, editors.b.lang];
    editors.a.value = vb;
    editors.b.value = va;
    setLang('a', lb);
    setLang('b', la);
    recomputeTexts(true);
  });
  must('#tc-clear', root).addEventListener('click', () => {
    editors.a.value = '';
    editors.b.value = '';
    recomputeTexts(true);
    editors.a.focus();
  });
  for (const el of [inputs.rpd, inputs.out, inputs.cache, inputs.fx]) el.addEventListener('input', renderCostSoon);
  inputs.scale.addEventListener('change', renderCost);
  for (const radio of $$<HTMLInputElement>('input[name="tc-priced"]', root)) radio.addEventListener('change', renderCost);
  tbody.addEventListener('input', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.dataset.rate) {
      readRates();
      renderCostSoon();
    }
  });
  must('#tc-reset-rates', root).addEventListener('click', () => {
    rates = defaultRates();
    for (const tr of $$<HTMLTableRowElement>('tr[data-model]', tbody)) {
      const r = rates[tr.dataset.model ?? ''];
      if (!r) continue;
      for (const key of RATE_KEYS) {
        const v = r[key];
        must<HTMLInputElement>(`input[data-rate="${key}"]`, tr).value = v === null ? '' : String(v);
      }
    }
    renderCost();
  });
  must('#tc-export-csv', root).addEventListener('click', exportCsv);
  must('#tc-export-json', root).addEventListener('click', exportJson);
  bindSort();

  // The browser may restore typed text or form values on back/forward; read whatever is there.
  readRates();
  recomputeTexts(false);
  root.dataset.ready = 'true';
}

if (typeof document !== 'undefined') {
  const root = document.querySelector<HTMLElement>('[data-tc]');
  if (root) init(root);
}
