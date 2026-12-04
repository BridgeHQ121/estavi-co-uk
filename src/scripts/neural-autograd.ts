/**
 * FIG. 02 — Neural Autograd instrument (client).
 *
 * Mode A (inspector): o = act(x1·w1 + x2·w2 + b), L = (o − y*)². Every render rebuilds the graph with
 * the real engine (neuronGraph), so values and gradients on screen are exactly what backward()
 * produced; a central finite difference checks them live.
 * Mode B (playground): an MLP trained with full-batch gradient descent; heatmap on <canvas>, weights
 * and loss in SVG. The animation loop only runs while Play is on and the panel is visible.
 *
 * DOM is built with h()/s() (createElement + textContent). No innerHTML, no inline styles in markup.
 */
import {
  ACTIVATIONS,
  DATASETS,
  MLP,
  accuracy,
  lossValue,
  makeDataset,
  neuronGradCheck,
  neuronGraph,
  neuronStep,
  trainStep,
  type Activation,
  type DatasetId,
  type NeuronGraph,
  type NeuronInputs,
  type Sample,
} from '../lib/engines/autograd.ts';
import { $$, announcer, clampNumber, clear, cssColor, fmt, h, isRtl, must, numberFormat, onThemeChange, readJson, s } from './dom.ts';

interface Strings {
  valueLabel: string;
  gradLabel: string;
  loss: string;
  pass: string;
  fail: string;
  gradCheckDetail: string;
  announceStep: string;
  announceEpoch: string;
  play: string;
  pause: string;
  epoch: string;
  accuracy: string;
  lossHistory: string;
  lossChartTitle: string;
}

/* ---------- Shared formatting ---------- */

const MINUS = '−';

/** Formula numbers: Latin digits, 4 decimals (integers stay short), true minus sign. */
function num(v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (Object.is(v, -0) || Math.abs(v) < 5e-5) v = 0;
  const abs = Math.abs(v);
  const text = Number.isInteger(v) && abs < 1e6 ? String(v) : abs >= 1e6 ? v.toExponential(2) : v.toFixed(abs >= 1000 ? 1 : abs >= 100 ? 2 : 4);
  return text.replace('-', MINUS);
}
/** Same, wrapped in parentheses when negative, for use inside products. */
function par(v: number): string {
  const t = num(v);
  return t.startsWith(MINUS) ? `(${t})` : t;
}
function sci(v: number): string {
  if (!Number.isFinite(v)) return '∞';
  if (v === 0) return '0';
  return v.toExponential(1).replace('e-', `e${MINUS}`).replace('e+', 'e');
}

function fmtMetric(fmt4: Intl.NumberFormat, v: number): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? '—' : v < 0 ? `${MINUS}∞` : '∞';
  if (Math.abs(v) >= 1e6) return v.toExponential(2).replace('-', MINUS).replace('e-', `e${MINUS}`).replace('e+', 'e');
  return fmt4.format(v);
}

/* ---------- Tabs ---------- */

function initTabs(root: HTMLElement, onChange: (id: string) => void): void {
  const tabs = $$<HTMLButtonElement>('[role="tab"]', root);
  const list = must('[role="tablist"]', root);
  const select = (tab: HTMLButtonElement, focus: boolean) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls') ?? '');
      if (panel) panel.hidden = !on;
    }
    if (focus) tab.focus();
    onChange(tab.dataset.agTab ?? '');
  };
  for (const tab of tabs) tab.addEventListener('click', () => select(tab, false));
  list.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const forward = isRtl() ? 'ArrowLeft' : 'ArrowRight';
    const back = isRtl() ? 'ArrowRight' : 'ArrowLeft';
    let next: number;
    if (e.key === forward) next = (i + 1) % tabs.length;
    else if (e.key === back) next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();
    select(tabs[next], true);
  });
}

/* ---------- Small SVG line chart (loss history / loss over epochs) ---------- */

function lineChart(svg: SVGSVGElement, values: readonly number[], opts: { dots?: boolean; xLabel?: string } = {}): void {
  const W = 360;
  const H = 150;
  const L = 44;
  const R = 10;
  const T = 12;
  const B = 124;
  clear(svg);
  const finite = values.filter((v) => Number.isFinite(v));
  const max = Math.max(1e-9, ...finite);
  const safe = values.map((v) => (Number.isFinite(v) ? Math.max(0, v) : max));
  const n = safe.length;
  const x = (i: number) => L + (n <= 1 ? 0 : (i / (n - 1)) * (W - L - R));
  const y = (v: number) => B - (Math.min(max, Math.max(0, v)) / max) * (B - T);
  const maxLabel = max >= 1e6 ? sci(max) : max < 10 ? max.toFixed(2) : max.toFixed(0);
  svg.append(
    s('line', { class: 'ag-axis-line', x1: L, y1: T, x2: L, y2: B }),
    s('line', { class: 'ag-axis-line', x1: L, y1: B, x2: W - R, y2: B }),
    s('line', { class: 'ag-grid-line', x1: L, y1: T + (B - T) / 2, x2: W - R, y2: T + (B - T) / 2 }),
    s('text', { class: 'ag-axis-text', x: L - 6, y: T + 4, 'text-anchor': 'end' }, maxLabel),
    s('text', { class: 'ag-axis-text', x: L - 6, y: B + 4, 'text-anchor': 'end' }, '0'),
    s('text', { class: 'ag-axis-text', x: L, y: H - 6, 'text-anchor': 'start' }, '0'),
    s('text', { class: 'ag-axis-text', x: W - R, y: H - 6, 'text-anchor': 'end' }, `${opts.xLabel ?? ''}${Math.max(0, n - 1)}`),
  );
  if (n === 0) return;
  // Downsample long histories to at most ~320 points (keeps the last point exact).
  const stride = Math.max(1, Math.ceil(n / 320));
  const pts: string[] = [];
  for (let i = 0; i < n; i += stride) pts.push(`${x(i).toFixed(1)},${y(safe[i]).toFixed(1)}`);
  if ((n - 1) % stride !== 0) pts.push(`${x(n - 1).toFixed(1)},${y(safe[n - 1]).toFixed(1)}`);
  svg.append(s('polyline', { class: 'ag-line', points: pts.join(' ') }));
  if (opts.dots && n <= 60) for (let i = 0; i < n; i++) svg.append(s('circle', { class: 'ag-dot', cx: x(i), cy: y(safe[i]), r: 3 }));
  else svg.append(s('circle', { class: 'ag-dot', cx: x(n - 1), cy: y(safe[n - 1]), r: 3 }));
}

/* ---------- Mode A: single-neuron inspector ---------- */

const NEURON_DEFAULT: NeuronInputs = { x1: 2, x2: 0, w1: -3, w2: 1, b: 6.8813735870195432, act: 'tanh', target: 1 };
const LR_DEFAULT = 0.1;

type NodeKey = keyof NeuronGraph;
interface NodeSpec {
  key: NodeKey;
  label: string;
  x: number;
  y: number;
  kind: 'input' | 'param' | 'op' | 'loss';
}

const BOX_W = 100;
const BOX_H = 66;
const OP_R = 13;
/** Operator circles sit this far before the node they produce. */
const OP_DX = 22;
const GRAPH_W = 1080;
const GRAPH_H = 380;

// Columns every 160 units; the main chain (Σ → n → o → o − y* → L) runs along one row.
const NODES: readonly NodeSpec[] = [
  { key: 'x1', label: 'x₁', x: 8, y: 8, kind: 'input' },
  { key: 'w1', label: 'w₁', x: 8, y: 82, kind: 'param' },
  { key: 'x2', label: 'x₂', x: 8, y: 156, kind: 'input' },
  { key: 'w2', label: 'w₂', x: 8, y: 230, kind: 'param' },
  { key: 'b', label: 'b', x: 8, y: 304, kind: 'param' },
  { key: 'x1w1', label: 'x₁w₁', x: 168, y: 45, kind: 'op' },
  { key: 'x2w2', label: 'x₂w₂', x: 168, y: 193, kind: 'op' },
  { key: 'sum', label: 'Σ', x: 328, y: 119, kind: 'op' },
  { key: 'n', label: 'n', x: 488, y: 119, kind: 'op' },
  { key: 'o', label: 'o', x: 648, y: 119, kind: 'op' },
  { key: 'diff', label: 'o − y*', x: 808, y: 119, kind: 'op' },
  { key: 'loss', label: 'L', x: 968, y: 119, kind: 'loss' },
];

/** Each computed node, its operator symbol and its inputs. */
const OPS: ReadonlyArray<{ out: NodeKey; ins: NodeKey[]; sym: (act: Activation) => string }> = [
  { out: 'x1w1', ins: ['x1', 'w1'], sym: () => '×' },
  { out: 'x2w2', ins: ['x2', 'w2'], sym: () => '×' },
  { out: 'sum', ins: ['x1w1', 'x2w2'], sym: () => '+' },
  { out: 'n', ins: ['sum', 'b'], sym: () => '+' },
  { out: 'o', ins: ['n'], sym: (act) => ({ tanh: 'tanh', relu: 'ReLU', sigmoid: 'σ', linear: '×1' })[act] },
  { out: 'diff', ins: ['o'], sym: () => MINUS },
  { out: 'loss', ins: ['diff'], sym: () => '²' },
];

function spec(key: NodeKey): NodeSpec {
  return NODES.find((n) => n.key === key) as NodeSpec;
}

interface GraphRefs {
  value: Map<NodeKey, SVGTextElement>;
  grad: Map<NodeKey, SVGTextElement>;
  title: Map<NodeKey, SVGTitleElement>;
  ops: Map<NodeKey, SVGTextElement>;
  target: SVGTextElement;
}

function buildGraph(svg: SVGSVGElement): GraphRefs {
  clear(svg);
  svg.setAttribute('viewBox', `0 0 ${GRAPH_W} ${GRAPH_H}`);
  const refs: GraphRefs = { value: new Map(), grad: new Map(), title: new Map(), ops: new Map(), target: null as unknown as SVGTextElement };
  const edges = s('g', { class: 'ag-edges' });
  const opsG = s('g', { class: 'ag-ops' });
  const nodesG = s('g', { class: 'ag-nodes' });
  for (const op of OPS) {
    const t = spec(op.out);
    const ox = t.x - OP_DX;
    const oy = t.y + BOX_H / 2;
    for (const k of op.ins) {
      const src = spec(k);
      const sx = src.x + BOX_W;
      const sy = src.y + BOX_H / 2;
      const mx = (sx + ox - OP_R) / 2;
      edges.append(s('path', { class: 'ag-edge-line', d: `M${sx},${sy} C${mx},${sy} ${mx},${oy} ${ox - OP_R},${oy}` }));
    }
    edges.append(s('line', { class: 'ag-edge-line', x1: ox + OP_R, y1: oy, x2: t.x, y2: oy }));
    const symbol = s('text', { class: 'ag-op-text', x: ox, y: oy + 4, 'text-anchor': 'middle' }, op.sym('tanh'));
    refs.ops.set(op.out, symbol);
    opsG.append(s('circle', { class: 'ag-op', cx: ox, cy: oy, r: OP_R }), symbol);
    if (op.out === 'diff') {
      refs.target = s('text', { class: 'ag-const-text', x: ox + OP_R, y: oy + OP_R + 16, 'text-anchor': 'end' }, 'y* = 1');
      opsG.append(refs.target);
    }
  }
  for (const n of NODES) {
    const title = s('title', {}, n.label);
    const value = s('text', { class: 'ag-node-value', x: n.x + 10, y: n.y + 40 }, '');
    const grad = s('text', { class: 'ag-node-grad', x: n.x + 10, y: n.y + 58 }, '');
    const g = s(
      'g',
      { class: `ag-node ag-node-${n.kind}`, 'data-node': n.key },
      title,
      s('rect', { class: 'ag-node-box', x: n.x, y: n.y, width: BOX_W, height: BOX_H, rx: 2 }),
      n.kind === 'param' ? s('rect', { class: 'ag-node-tick', x: n.x, y: n.y, width: 4, height: BOX_H }) : null,
      s('text', { class: 'ag-node-label', x: n.x + 10, y: n.y + 18 }, n.label),
      s('line', { class: 'ag-node-rule', x1: n.x + 8, y1: n.y + 45, x2: n.x + BOX_W - 8, y2: n.y + 45 }),
      value,
      grad,
    );
    refs.value.set(n.key, value);
    refs.grad.set(n.key, grad);
    refs.title.set(n.key, title);
    nodesG.append(g);
  }
  svg.append(edges, opsG, nodesG);
  return refs;
}

function initInspector(root: HTMLElement, str: Strings, announce: (m: string) => void): void {
  const panel = must('[data-ag-panel="inspector"]', root);
  const svg = must<SVGSVGElement>('[data-ag-graph]', panel);
  const historySvg = must<SVGSVGElement>('[data-ag-history]', panel);
  const inputs = new Map<string, HTMLInputElement | HTMLSelectElement>();
  for (const el of $$<HTMLInputElement | HTMLSelectElement>('[data-ag-param]', panel)) inputs.set(el.dataset.agParam ?? '', el);
  const out = (k: string) => must(`[data-ag-out="${k}"]`, panel);
  const refs = buildGraph(svg);
  const fmt4 = numberFormat({ minimumFractionDigits: 4, maximumFractionDigits: 4 });

  let p: NeuronInputs = { ...NEURON_DEFAULT };
  let lr = LR_DEFAULT;
  let steps = 0;
  let history: number[] = [];
  let lastDelta: { before: number; after: number } | null = null;

  const showInputs = () => {
    for (const key of ['x1', 'x2', 'w1', 'w2', 'b', 'target'] as const) {
      const el = inputs.get(key) as HTMLInputElement;
      if (document.activeElement !== el) el.value = String(Number(p[key].toFixed(6)));
    }
    (inputs.get('act') as HTMLSelectElement).value = p.act;
    const lrEl = inputs.get('lr') as HTMLInputElement;
    if (document.activeElement !== lrEl) lrEl.value = String(lr);
  };

  const equations = (g: NeuronGraph) => {
    const o = g.o.data;
    const nv = g.n.data;
    const dO = g.o.grad;
    const fwd: string[] = [
      `x₁w₁ = x₁ · w₁ = ${par(p.x1)} · ${par(p.w1)} = ${num(g.x1w1.data)}`,
      `x₂w₂ = x₂ · w₂ = ${par(p.x2)} · ${par(p.w2)} = ${num(g.x2w2.data)}`,
      `Σ = x₁w₁ + x₂w₂ = ${num(g.x1w1.data)} + ${par(g.x2w2.data)} = ${num(g.sum.data)}`,
      `n = Σ + b = ${num(g.sum.data)} + ${par(p.b)} = ${num(nv)}`,
      {
        tanh: `o = tanh(n) = tanh(${num(nv)}) = ${num(o)}`,
        relu: `o = max(0, n) = max(0, ${num(nv)}) = ${num(o)}`,
        sigmoid: `o = σ(n) = 1 / (1 + e^(${MINUS}n)) = σ(${num(nv)}) = ${num(o)}`,
        linear: `o = n = ${num(o)}`,
      }[p.act],
      `L = (o ${MINUS} y*)² = (${num(o)} ${MINUS} ${par(p.target)})² = ${num(g.loss.data)}`,
    ];
    const local = {
      tanh: { expr: `(1 ${MINUS} o²)`, v: 1 - o * o },
      relu: { expr: '1[n > 0]', v: nv > 0 ? 1 : 0 },
      sigmoid: { expr: `o(1 ${MINUS} o)`, v: o * (1 - o) },
      linear: { expr: '1', v: 1 },
    }[p.act];
    const dS = g.sum.grad;
    const bwd: string[] = [
      '∂L/∂L = 1',
      `∂L/∂o = 2(o ${MINUS} y*) = 2 · ${par(g.diff.data)} = ${num(dO)}`,
      `∂L/∂n = ∂L/∂o · ${local.expr} = ${par(dO)} · ${par(local.v)} = ${num(g.n.grad)}`,
      `∂L/∂b = ∂L/∂n · 1 = ${num(g.b.grad)}`,
      `∂L/∂Σ = ∂L/∂n · 1 = ${num(dS)}`,
      `∂L/∂w₁ = ∂L/∂Σ · x₁ = ${par(dS)} · ${par(p.x1)} = ${num(g.w1.grad)}`,
      `∂L/∂w₂ = ∂L/∂Σ · x₂ = ${par(dS)} · ${par(p.x2)} = ${num(g.w2.grad)}`,
      `∂L/∂x₁ = ∂L/∂Σ · w₁ = ${par(dS)} · ${par(p.w1)} = ${num(g.x1.grad)}`,
      `∂L/∂x₂ = ∂L/∂Σ · w₂ = ${par(dS)} · ${par(p.w2)} = ${num(g.x2.grad)}`,
    ];
    const upd: string[] = (['w1', 'w2', 'b'] as const).map((k) => {
      const sym = { w1: 'w₁', w2: 'w₂', b: 'b' }[k];
      const grad = g[k].grad;
      return `${sym} ← ${sym} ${MINUS} η · ∂L/∂${sym} = ${num(p[k])} ${MINUS} ${num(lr)} · ${par(grad)} = ${num(p[k] - lr * grad)}`;
    });
    for (const [key, lines] of [
      ['forward', fwd],
      ['backward', bwd],
      ['update', upd],
    ] as const) {
      const ol = must(`[data-ag-eq="${key}"]`, panel);
      clear(ol);
      for (const line of lines) {
        const li = document.createElement('li');
        const code = document.createElement('code');
        code.textContent = line;
        li.append(code);
        ol.append(li);
      }
    }
  };

  const render = () => {
    const g = neuronGraph(p);
    for (const n of NODES) {
      const v = g[n.key];
      refs.value.get(n.key)!.textContent = num(v.data);
      refs.grad.get(n.key)!.textContent = `∇ ${num(v.grad)}`;
      refs.title.get(n.key)!.textContent = `${n.label}: ${str.valueLabel} ${num(v.data)}, ${str.gradLabel} ${num(v.grad)}`;
    }
    refs.ops.get('o')!.textContent = OPS[4].sym(p.act);
    refs.target.textContent = `y* = ${num(p.target)}`;
    equations(g);
    out('o').textContent = fmtMetric(fmt4, g.o.data);
    out('o').dataset.value = String(g.o.data);
    out('loss').textContent = fmtMetric(fmt4, g.loss.data);
    out('loss').dataset.value = String(g.loss.data);
    const gap = neuronGradCheck(p);
    // Tolerance scales with the gradients, so very large inputs are not flagged for float rounding.
    const scale = Math.max(1, ...(['x1', 'x2', 'w1', 'w2', 'b'] as const).map((k) => Math.abs(g[k].grad)));
    const ok = Number.isFinite(gap) && gap < 1e-5 * scale;
    const badge = out('gradcheck-badge');
    badge.textContent = ok ? str.pass : str.fail;
    badge.dataset.state = ok ? 'pass' : 'fail';
    // The sentence follows the page direction; the formula part and the number stay LTR-isolated.
    const detail = out('gradcheck');
    clear(detail);
    const [pre, post = ''] = str.gradCheckDetail.split('{gap}');
    detail.append(pre, h('span', { class: 'num ltr' }, sci(gap)), post);
    detail.dataset.value = String(gap);
    if (history.length === 0) history = [g.loss.data];
    lineChart(historySvg, history, { dots: true });
    const delta = out('step-delta');
    delta.textContent = lastDelta ? `L ${num(lastDelta.before)} → ${num(lastDelta.after)}` : `L ${num(g.loss.data)}`;
    if (lastDelta) {
      delta.dataset.before = String(lastDelta.before);
      delta.dataset.after = String(lastDelta.after);
    }
    showInputs();
  };

  const restart = () => {
    steps = 0;
    history = [];
    lastDelta = null;
  };

  for (const [key, el] of inputs) {
    el.addEventListener(el instanceof HTMLSelectElement ? 'change' : 'input', () => {
      if (key === 'act') {
        const v = (el as HTMLSelectElement).value as Activation;
        if (ACTIVATIONS.includes(v)) p = { ...p, act: v };
      } else if (key === 'lr') {
        lr = clampNumber((el as HTMLInputElement).valueAsNumber, 0.001, 5, lr);
      } else {
        const k = key as 'x1' | 'x2' | 'w1' | 'w2' | 'b' | 'target';
        p = { ...p, [k]: clampNumber((el as HTMLInputElement).valueAsNumber, -100, 100, p[k]) };
      }
      if (key !== 'lr') restart();
      render();
      if (key !== 'lr') announce(`${str.loss}: ${fmt4.format(neuronGraph(p).loss.data)}`);
    });
    // On blur, normalise the field (e.g. an empty or out-of-range entry snaps back to the live value).
    if (el instanceof HTMLInputElement) el.addEventListener('change', () => queueMicrotask(showInputs));
  }

  must('[data-ag-action="neuron-step"]', panel).addEventListener('click', () => {
    const r = neuronStep(p, lr);
    const clampParam = (v: number, fallback: number) => (Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, v)) : fallback);
    p = {
      ...r.next,
      w1: clampParam(r.next.w1, p.w1),
      w2: clampParam(r.next.w2, p.w2),
      b: clampParam(r.next.b, p.b),
    };
    const safeAfter = neuronGraph(p).loss.data;
    steps += 1;
    if (Number.isFinite(safeAfter)) history.push(safeAfter);
    if (history.length > 200) history = history.slice(-200);
    lastDelta = { before: r.before, after: safeAfter };
    render();
    announce(fmt(str.announceStep, { n: steps, before: fmtMetric(fmt4, r.before), after: fmtMetric(fmt4, safeAfter) }));
  });
  must('[data-ag-action="neuron-reset"]', panel).addEventListener('click', () => {
    p = { ...NEURON_DEFAULT };
    lr = LR_DEFAULT;
    restart();
    render();
    announce(`${str.loss}: ${fmt4.format(neuronGraph(p).loss.data)}`);
  });

  render();
}

/* ---------- Mode B: 2D playground ---------- */

const ARCHS: Record<string, number[]> = { '2-4-1': [2, 4, 1], '2-8-1': [2, 8, 1], '2-6-6-1': [2, 6, 6, 1] };
const DOMAIN = 1.15;
const GRID = 72;
/** One press of Play trains at most this many epochs, then pauses by itself. */
const MAX_RUN = 5000;

type RGB = [number, number, number];

function parseColor(text: string, fallback: RGB): RGB {
  const nums = text.match(/-?[\d.]+/g)?.map(Number) ?? [];
  if (nums.length < 3 || nums.some((n) => !Number.isFinite(n))) return fallback;
  const scale = text.trim().startsWith('color(') ? 255 : 1;
  return [nums[0] * scale, nums[1] * scale, nums[2] * scale].map((n) => Math.round(Math.min(255, Math.max(0, n)))) as RGB;
}

interface Palette {
  surface: RGB;
  pos: RGB;
  neg: RGB;
  ink: string;
  surfaceCss: string;
  posCss: string;
  negCss: string;
}

function readPalette(scope: Element): Palette {
  const surfaceCss = cssColor('--surface', scope);
  const posCss = cssColor('--pos', scope);
  const negCss = cssColor('--neg', scope);
  return {
    surfaceCss,
    posCss,
    negCss,
    ink: cssColor('--ink', scope),
    surface: parseColor(surfaceCss, [255, 255, 255]),
    pos: parseColor(posCss, [31, 95, 209]),
    neg: parseColor(negCss, [192, 24, 47]),
  };
}

function initPlayground(root: HTMLElement, str: Strings, announce: (m: string) => void): { pause: () => void; shown: () => void } {
  const panel = must('[data-ag-panel="playground"]', root);
  const canvas = must<HTMLCanvasElement>('[data-ag-canvas]', panel);
  const netSvg = must<SVGSVGElement>('[data-ag-net]', panel);
  const lossSvg = must<SVGSVGElement>('[data-ag-losschart]', panel);
  const playBtn = must<HTMLButtonElement>('[data-ag-action="play"]', panel);
  const datasetEl = must<HTMLSelectElement>('[data-ag-play="dataset"]', panel);
  const archEl = must<HTMLSelectElement>('[data-ag-play="arch"]', panel);
  const hiddenEl = must<HTMLSelectElement>('[data-ag-play="hidden"]', panel);
  const lrEl = must<HTMLInputElement>('[data-ag-play="lr"]', panel);
  const out = (k: string) => must(`[data-ag-out="${k}"]`, panel);
  const fmtLoss = numberFormat({ minimumFractionDigits: 4, maximumFractionDigits: 4 });
  const fmtInt = numberFormat({ maximumFractionDigits: 0 });
  const fmtPct = numberFormat({ style: 'percent', maximumFractionDigits: 0 });
  const fmtLr = numberFormat({ minimumFractionDigits: 2, maximumFractionDigits: 2 });

  let dataset: DatasetId = 'xor';
  let arch = ARCHS['2-8-1'];
  let hidden: Activation = 'tanh';
  let lr = 0.3;
  let model = new MLP(arch, { seed: 7, hidden, output: 'tanh' });
  let data: Sample[] = makeDataset(dataset, 80, 42);
  let epoch = 0;
  let losses: number[] = [];
  let playing = false;
  let raf = 0;
  let runEnd = 0;
  let palette: Palette | null = null;

  const off = document.createElement('canvas');
  off.width = GRID;
  off.height = GRID;
  const offCtx = off.getContext('2d');
  const field = new Float32Array(GRID * GRID);

  /* --- network diagram --- */
  let edgeEls: SVGLineElement[] = [];
  const buildNet = () => {
    clear(netSvg);
    edgeEls = [];
    const W = 360;
    const H = 220;
    const padX = 34;
    const padY = 22;
    const sizes = arch;
    const xs = sizes.map((_, l) => padX + (l / (sizes.length - 1)) * (W - 2 * padX));
    const ys = sizes.map((n) => Array.from({ length: n }, (_, j) => (n === 1 ? H / 2 : padY + (j / (n - 1)) * (H - 2 * padY))));
    const edgesG = s('g');
    const nodesG = s('g');
    for (let l = 0; l < sizes.length - 1; l++) {
      for (let j = 0; j < sizes[l + 1]; j++) {
        for (let i = 0; i < sizes[l]; i++) {
          const line = s('line', { class: 'ag-wedge', x1: xs[l], y1: ys[l][i], x2: xs[l + 1], y2: ys[l + 1][j] });
          edgeEls.push(line);
          edgesG.append(line);
        }
      }
    }
    sizes.forEach((n, l) => {
      for (let j = 0; j < n; j++) {
        const isIn = l === 0;
        const isOut = l === sizes.length - 1;
        nodesG.append(s('circle', { class: `ag-unit${isIn ? ' ag-unit-in' : ''}${isOut ? ' ag-unit-out' : ''}`, cx: xs[l], cy: ys[l][j], r: isIn || isOut ? 11 : 8 }));
        if (isIn) nodesG.append(s('text', { class: 'ag-unit-text', x: xs[l] - 16, y: ys[l][j] + 4, 'text-anchor': 'end' }, j === 0 ? 'x₁' : 'x₂'));
        if (isOut) nodesG.append(s('text', { class: 'ag-unit-text', x: xs[l] + 16, y: ys[l][j] + 4, 'text-anchor': 'start' }, 'ŷ'));
      }
    });
    netSvg.append(edgesG, nodesG);
  };
  const updateNet = () => {
    const weights = model.weights();
    let maxAbs = 1e-9;
    for (const layer of weights) for (const row of layer) for (const w of row) if (Number.isFinite(w)) maxAbs = Math.max(maxAbs, Math.abs(w));
    let k = 0;
    for (const layer of weights) {
      for (const row of layer) {
        for (const w of row) {
          const el = edgeEls[k++];
          if (!el) continue;
          const safeW = Number.isFinite(w) ? w : 0;
          el.setAttribute('stroke-width', (0.5 + 4.5 * (Math.abs(safeW) / maxAbs)).toFixed(2));
          el.setAttribute('class', `ag-wedge ${safeW >= 0 ? 'ag-wedge-pos' : 'ag-wedge-neg'}`);
        }
      }
    }
    netSvg.dataset.edges = String(edgeEls.length);
  };

  /* --- heatmap --- */
  const sizeCanvas = () => {
    const css = canvas.clientWidth;
    if (!css) return false;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const px = Math.round(css * dpr);
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    return true;
  };
  const toPx = (v: number, size: number) => ((v + DOMAIN) / (2 * DOMAIN)) * size;

  const drawBoundary = () => {
    const ctx = canvas.getContext('2d');
    if (!ctx || !offCtx || !sizeCanvas()) return;
    palette ??= readPalette(panel);
    const { surface, pos, neg } = palette;
    const img = offCtx.createImageData(GRID, GRID);
    for (let j = 0; j < GRID; j++) {
      const yv = DOMAIN - ((j + 0.5) / GRID) * 2 * DOMAIN;
      for (let i = 0; i < GRID; i++) {
        const xv = -DOMAIN + ((i + 0.5) / GRID) * 2 * DOMAIN;
        const v = model.predict([xv, yv]);
        field[j * GRID + i] = v;
        const tint = v >= 0 ? pos : neg;
        const a = Math.min(1, Math.abs(v)) * 0.5;
        const o = (j * GRID + i) * 4;
        img.data[o] = surface[0] + (tint[0] - surface[0]) * a;
        img.data[o + 1] = surface[1] + (tint[1] - surface[1]) * a;
        img.data[o + 2] = surface[2] + (tint[2] - surface[2]) * a;
        img.data[o + 3] = 255;
      }
    }
    offCtx.putImageData(img, 0, 0);
    const size = canvas.width;
    const unit = size / 320;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, size, size);

    // Axes through the origin.
    ctx.strokeStyle = palette.ink;
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = unit;
    ctx.beginPath();
    ctx.moveTo(toPx(0, size), 0);
    ctx.lineTo(toPx(0, size), size);
    ctx.moveTo(0, toPx(0, size));
    ctx.lineTo(size, toPx(0, size));
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Decision boundary (prediction = 0) by marching squares on the sample grid.
    ctx.lineWidth = 2 * unit;
    ctx.beginPath();
    const cell = size / GRID;
    const cx = (i: number) => (i + 0.5) * cell;
    for (let j = 0; j < GRID - 1; j++) {
      for (let i = 0; i < GRID - 1; i++) {
        const a = field[j * GRID + i];
        const b = field[j * GRID + i + 1];
        const c = field[(j + 1) * GRID + i + 1];
        const d = field[(j + 1) * GRID + i];
        const pts: Array<[number, number]> = [];
        const edge = (v1: number, v2: number, x1: number, y1: number, x2: number, y2: number) => {
          if (v1 >= 0 === v2 >= 0) return;
          const t = v1 / (v1 - v2);
          pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
        };
        edge(a, b, cx(i), cx(j), cx(i + 1), cx(j));
        edge(b, c, cx(i + 1), cx(j), cx(i + 1), cx(j + 1));
        edge(c, d, cx(i + 1), cx(j + 1), cx(i), cx(j + 1));
        edge(d, a, cx(i), cx(j + 1), cx(i), cx(j));
        for (let k = 0; k + 1 < pts.length; k += 2) {
          ctx.moveTo(pts[k][0], pts[k][1]);
          ctx.lineTo(pts[k + 1][0], pts[k + 1][1]);
        }
      }
    }
    ctx.globalAlpha = 0.85;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Training points: circles for class +1, squares for class −1 (shape, not only colour).
    const r = 4.2 * unit;
    for (const sample of data) {
      const px = toPx(sample.x[0], size);
      const py = size - toPx(sample.x[1], size);
      const wrong = Math.sign(model.predict(sample.x)) !== Math.sign(sample.y);
      ctx.beginPath();
      if (sample.y > 0) ctx.arc(px, py, r, 0, Math.PI * 2);
      else ctx.rect(px - r, py - r, 2 * r, 2 * r);
      ctx.fillStyle = sample.y > 0 ? palette.posCss : palette.negCss;
      ctx.fill();
      ctx.lineWidth = wrong ? 2 * unit : 1.2 * unit;
      ctx.strokeStyle = wrong ? palette.ink : palette.surfaceCss;
      ctx.stroke();
    }
    ctx.restore();
  };

  const renderReadouts = () => {
    const loss = losses[losses.length - 1] ?? lossValue(model, data);
    const acc = accuracy(model, data);
    out('epoch').textContent = fmtInt.format(epoch);
    out('epoch').dataset.value = String(epoch);
    out('play-loss').textContent = fmtLoss.format(loss);
    out('play-loss').dataset.value = String(loss);
    out('play-acc').textContent = fmtPct.format(acc);
    out('play-acc').dataset.value = String(acc);
  };

  const render = () => {
    drawBoundary();
    updateNet();
    lineChart(lossSvg, losses);
    renderReadouts();
  };

  const say = () => {
    const loss = losses[losses.length - 1] ?? lossValue(model, data);
    announce(fmt(str.announceEpoch, { epoch: fmtInt.format(epoch), loss: fmtLoss.format(loss), accuracy: fmtPct.format(accuracy(model, data)) }));
  };

  const step = (): boolean => {
    const prevParams = model.parameters().map((param) => param.data);
    trainStep(model, data, lr);
    const nextLoss = lossValue(model, data);
    const params = model.parameters();
    if (!Number.isFinite(nextLoss) || params.some((param) => !Number.isFinite(param.data))) {
      params.forEach((param, idx) => {
        param.data = prevParams[idx];
      });
      return false;
    }
    epoch += 1;
    losses.push(nextLoss);
    return true;
  };

  const setPlaying = (on: boolean) => {
    playing = on;
    playBtn.textContent = on ? str.pause : str.play;
    playBtn.dataset.state = on ? 'playing' : 'paused';
    root.dataset.agPlaying = String(on);
    if (on) {
      runEnd = epoch + MAX_RUN;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    } else {
      cancelAnimationFrame(raf);
    }
  };

  const frame = () => {
    if (!playing) return;
    if (panel.hidden || document.hidden) {
      pause();
      return;
    }
    const start = performance.now();
    let n = 0;
    let ok = true;
    do {
      ok = step();
      if (!ok) break;
      n += 1;
    } while (n < 10 && performance.now() - start < 9 && epoch < runEnd);
    render();
    if (!ok || epoch >= runEnd) pause();
    else raf = requestAnimationFrame(frame);
  };

  const pause = () => {
    if (!playing) return;
    setPlaying(false);
    say();
  };

  const reset = () => {
    const wasPlaying = playing;
    if (playing) setPlaying(false);
    model = new MLP(arch, { seed: 7, hidden, output: 'tanh' });
    data = makeDataset(dataset, 80, 42);
    epoch = 0;
    losses = [lossValue(model, data)];
    buildNet();
    render();
    say();
    if (wasPlaying) setPlaying(true);
  };

  const stepOnce = () => {
    if (playing) setPlaying(false);
    step();
    render();
    say();
  };

  playBtn.addEventListener('click', () => {
    if (playing) pause();
    else setPlaying(true);
  });
  must('[data-ag-action="play-step"]', panel).addEventListener('click', stepOnce);
  must('[data-ag-action="play-reset"]', panel).addEventListener('click', reset);

  datasetEl.addEventListener('change', () => {
    if ((DATASETS as readonly string[]).includes(datasetEl.value)) dataset = datasetEl.value as DatasetId;
    reset();
  });
  archEl.addEventListener('change', () => {
    arch = ARCHS[archEl.value] ?? arch;
    reset();
  });
  hiddenEl.addEventListener('change', () => {
    if ((ACTIVATIONS as readonly string[]).includes(hiddenEl.value)) hidden = hiddenEl.value as Activation;
    reset();
  });
  const showLr = () => {
    out('play-lr').textContent = fmtLr.format(lr);
    out('play-lr').dataset.value = String(lr);
  };
  lrEl.addEventListener('input', () => {
    lr = clampNumber(lrEl.valueAsNumber, 0.01, 1, lr);
    showLr();
  });

  // Keyboard: Space = play/pause, S = one step, R = reset (layout-independent key codes).
  panel.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, select, textarea')) return;
    if (e.code === 'Space' || e.key === ' ') {
      if (target.closest('button, a')) return;
      e.preventDefault();
      if (playing) pause();
      else setPlaying(true);
    } else if (e.code === 'KeyS') {
      e.preventDefault();
      stepOnce();
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      reset();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  onThemeChange(() => {
    palette = null;
    if (!panel.hidden) drawBoundary();
  });
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      if (!panel.hidden) drawBoundary();
    }).observe(canvas);
  }

  showLr();
  losses = [lossValue(model, data)];
  buildNet();
  render();

  return {
    pause,
    shown: () => {
      palette = null;
      render();
    },
  };
}

/* ---------- Boot ---------- */

function init(root: HTMLElement): void {
  const str = readJson<Strings>('ag-data');
  const announce = announcer(must('[data-ag-live]', root), 700);
  initInspector(root, str, announce);
  const play = initPlayground(root, str, announce);
  initTabs(root, (id) => {
    if (id === 'playground') play.shown();
    else play.pause();
  });
  root.dataset.agReady = 'true';
}

const root = document.querySelector<HTMLElement>('[data-ag]');
if (root) init(root);
