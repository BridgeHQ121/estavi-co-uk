/**
 * FIG. 03 — Merkle proof verifier (client).
 *
 * Every hash is a real SHA-256 value from the browser's Web Crypto API, computed by the shared
 * engine in src/lib/engines/merkle.ts (the same code the unit tests check against RFC 6962).
 * This file only wires the engine to the page:
 *   leaf editor + presets + options → buildTree → SVG tree (proof path, siblings, root)
 *   seal → diffTrees → crimson cascade to the root (tamper lab)
 *   generateProof → JSON → parseProof + verifyProof (independent verifier)
 * DOM is built with h()/s() only; no markup strings and no style attributes (strict CSP).
 */
import type { Dict } from '../lib/i18n/index.ts';
import {
  buildTree,
  diffTrees,
  generateProof,
  parseProof,
  proofPath,
  shortHex,
  verifyProof,
  type HashScheme,
  type MerkleTree,
  type OddPolicy,
  type TreeNode,
  type VerifyResult,
} from '../lib/engines/merkle.ts';
import { $$, announcer, clear, copyText, debounce, downloadText, fmt, h, must, numberFormat, readJson, s } from './dom.ts';

type PresetKey = 'audit' | 'supply' | 'ct';
type Strings = Omit<Dict['merkle'], 'methodology' | 'metaTitle' | 'metaDescription' | 'intro'>;

interface MkData {
  max: number;
  defaultPreset: PresetKey;
  defaultLeaf: number;
  presets: Record<PresetKey, string[]>;
  t: Strings;
  common: { copy: string; copied: string; copyFailed: string; reset: string };
  exportJson: string;
}

interface Baseline {
  leaves: string[];
  scheme: HashScheme;
  odd: OddPolicy;
  tree: MerkleTree;
}

type ResultKind = 'pass' | 'fail' | 'invalid';

/* Tree geometry (SVG user units). */
const BOX_H = 30;
const DATA_H = 42;
const ROW_GAP = 62;
const PAD = 12;
const TOP = 30;
const MIN_SCALE = 0.75;

function geometry(n: number): { w: number; gap: number; head: number; tail: number; chars: number } {
  return n > 8 ? { w: 70, gap: 8, head: 4, tail: 3, chars: 7 } : { w: 92, gap: 12, head: 6, tail: 4, chars: 10 };
}

function excerpt(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length === 0) return '∅';
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text;
}

function init(): void {
  const root = document.querySelector<HTMLElement>('[data-mk]');
  if (!root) return;
  const data = readJson<MkData>('mk-data');
  const t = data.t;
  const nf = numberFormat({ useGrouping: false });
  const num = (v: number): string => nf.format(v);
  const announce = announcer(must('[data-mk-live]', root), 450);

  const leafList = must<HTMLOListElement>('[data-mk-leaves]', root);
  const countEl = must('[data-mk-count]', root);
  const addBtn = must<HTMLButtonElement>('[data-mk-add]', root);
  const schemeBox = must<HTMLInputElement>('[data-mk-scheme]', root);
  const oddRadios = $$<HTMLInputElement>('[data-mk-odd]', root);
  const presetBtns = $$<HTMLButtonElement>('[data-mk-preset]', root);
  const treeBox = must('[data-mk-tree]', root);
  const rootHexEl = must('[data-mk-root-hex]', root);
  const treeFeedback = must('[data-mk-tree-feedback]', root);
  const sealBtn = must<HTMLButtonElement>('[data-mk-seal]', root);
  const restoreBtn = must<HTMLButtonElement>('[data-mk-restore]', root);
  const tamperStatus = must('[data-mk-tamper-status]', root);
  const proofFor = must('[data-mk-proof-for]', root);
  const proofPre = must('[data-mk-proof-json]', root);
  const proofFeedback = must('[data-mk-proof-feedback]', root);
  const input = must<HTMLTextAreaElement>('[data-mk-input]', root);
  const badge = must('[data-mk-result]', root);
  const resultText = must('[data-mk-result-text]', root);
  const detailEl = must('[data-mk-detail]', root);
  const stepsEl = must('[data-mk-steps]', root);
  const computedEl = must('[data-mk-computed]', root);
  const claimedEl = must('[data-mk-claimed]', root);

  const state = {
    leaves: data.presets[data.defaultPreset].slice(),
    scheme: 'rfc6962' as HashScheme,
    odd: 'promote' as OddPolicy,
    selected: data.defaultLeaf,
    tree: null as MerkleTree | null,
    baseline: null as Baseline | null,
    proofText: '',
    focusKey: '',
    buildGen: 0,
    verifyGen: 0,
  };

  /* Keyboard model of the rendered tree: rows top → bottom, keys "h:level:index" and "d:index". */
  let rows: string[][] = [];
  const nodeEls = new Map<string, SVGGElement>();
  const navPos = new Map<string, [number, number]>();

  /* ---------- Leaf editor ---------- */

  function updatePresetButtons(): void {
    for (const btn of presetBtns) {
      const preset = data.presets[btn.dataset.mkPreset as PresetKey];
      const same = preset.length === state.leaves.length && preset.every((v, i) => v === state.leaves[i]);
      btn.setAttribute('aria-pressed', String(same));
    }
  }

  function markChangedInputs(): void {
    const base = state.baseline;
    for (const el of $$<HTMLInputElement>('[data-mk-leaf]', leafList)) {
      const i = Number(el.dataset.mkLeaf);
      el.classList.toggle('mk-leaf-changed', !!base && (i >= base.leaves.length || base.leaves[i] !== el.value));
    }
  }

  function renderLeafList(): void {
    clear(leafList);
    const n = state.leaves.length;
    state.leaves.forEach((text, i) => {
      const id = `mk-leaf-${i}`;
      const field = h('input', {
        type: 'text',
        id,
        class: 'mk-leaf-input',
        'data-mk-leaf': i,
        dir: 'auto',
        autocomplete: 'off',
        spellcheck: 'false',
        maxlength: 1000,
      });
      field.value = text;
      const remove = h(
        'button',
        { type: 'button', class: 'btn btn-ghost mk-leaf-remove', 'data-mk-remove': i, 'aria-label': fmt(t.removeLeaf, { n: num(i) }), disabled: n <= 1 },
        h('span', { 'aria-hidden': 'true' }, '×'),
      );
      leafList.appendChild(h('li', { class: 'mk-leaf' }, h('label', { class: 'mk-leaf-label', for: id }, fmt(t.leafLabel, { n: num(i) })), field, remove));
    });
    countEl.textContent = fmt(t.leafCount, { n: num(n), max: num(data.max) });
    addBtn.disabled = n >= data.max;
    updatePresetButtons();
    markChangedInputs();
  }

  /* ---------- Tree ---------- */

  async function rebuild(): Promise<void> {
    const gen = ++state.buildGen;
    const leaves = state.leaves.slice();
    let tree: MerkleTree;
    try {
      tree = await buildTree(leaves, { scheme: state.scheme, odd: state.odd });
    } catch {
      return;
    }
    if (gen !== state.buildGen) return;
    const previous = state.tree?.root.hex;
    state.tree = tree;
    state.selected = Math.min(Math.max(0, state.selected), leaves.length - 1);
    renderTree();
    renderProof();
    renderTamper();
    markChangedInputs();
    if (previous && previous !== tree.root.hex) announce(fmt(t.announceRoot, { root: shortHex(tree.root.hex) }));
  }
  const scheduleRebuild = debounce(() => void rebuild(), 150);

  function hashLabel(short: string, states: string[]): string {
    return `${data.common.copy}: ${short}${states.length ? ` (${states.join(', ')})` : ''}`;
  }

  function renderTree(): void {
    const tree = state.tree;
    if (!tree) return;
    const hadFocus = treeBox.contains(document.activeElement);
    const n = tree.leaves.length;
    const levelsCount = tree.levels.length;
    const g = geometry(n);
    const xs: number[][] = [tree.levels[0].map((_, i) => PAD + g.w / 2 + i * (g.w + g.gap))];
    for (let l = 1; l < levelsCount; l++) {
      xs[l] = tree.levels[l].map((node) => node.children.reduce((sum, c) => sum + xs[l - 1][c], 0) / node.children.length);
    }
    const rowY = (l: number): number => TOP + (levelsCount - 1 - l) * ROW_GAP;
    const dataY = rowY(0) + BOX_H + 30;
    const width = PAD * 2 + n * g.w + (n - 1) * g.gap;
    const height = dataY + DATA_H + PAD;

    const { path, siblings } = proofPath(tree, state.selected);
    const onPath = new Set(path.map(([l, i]) => `${l}:${i}`));
    const isSibling = new Set(siblings.map(([l, i]) => `${l}:${i}`));
    const diff = state.baseline ? diffTrees(state.baseline.tree, tree) : null;

    const edges = s('g', { class: 'mk-edges', 'aria-hidden': 'true' });
    const nodes = s('g', { class: 'mk-nodes' });
    nodeEls.clear();
    navPos.clear();
    rows = [];

    const edgeClass = (a: string, b: string): string => {
      const cls = ['mk-edge'];
      if (onPath.has(a) && onPath.has(b)) cls.push('mk-is-path');
      if (diff && diff.has(a) && diff.has(b)) cls.push('mk-is-changed');
      return cls.join(' ');
    };

    for (let l = levelsCount - 1; l >= 0; l--) {
      const row: string[] = [];
      tree.levels[l].forEach((node: TreeNode, i) => {
        const key = `${l}:${i}`;
        const x = xs[l][i];
        const y = rowY(l);
        if (l > 0) {
          for (const c of node.children) {
            edges.appendChild(s('line', { class: edgeClass(key, `${l - 1}:${c}`), x1: x, y1: y + BOX_H, x2: xs[l - 1][c], y2: rowY(l - 1) }));
          }
        } else {
          const leafEdge = ['mk-edge', 'mk-edge-data'];
          if (i === state.selected) leafEdge.push('mk-is-path');
          edges.appendChild(s('line', { class: leafEdge.join(' '), x1: x, y1: y + BOX_H, x2: x, y2: dataY }));
        }
        const cls = ['mk-node', 'mk-hash'];
        const states: string[] = [];
        if (node === tree.root) {
          cls.push('mk-is-root');
          states.push(t.root);
        }
        if (onPath.has(key)) {
          cls.push('mk-is-path');
          if (node !== tree.root) states.push(t.legendPath);
        }
        if (isSibling.has(key)) {
          cls.push('mk-is-sibling');
          states.push(t.legendSibling);
        }
        if (node.promoted) cls.push('mk-is-promoted');
        if (node.duplicated) cls.push('mk-is-duplicated');
        if (diff) {
          const changed = diff.has(key);
          cls.push(changed ? 'mk-is-changed' : 'mk-is-unchanged');
          states.push(changed ? t.legendTampered : t.legendUnchanged);
        }
        const short = shortHex(node.hex, g.head, g.tail);
        const navKey = `h:${key}`;
        const el = s(
          'g',
          {
            class: cls.join(' '),
            'data-node': key,
            'data-key': navKey,
            'data-hex': node.hex,
            role: 'button',
            tabindex: -1,
            'aria-label': hashLabel(short, states),
            transform: `translate(${x - g.w / 2} ${y})`,
          },
          s('rect', { class: 'mk-ring', x: -4, y: -4, width: g.w + 8, height: BOX_H + 8, rx: 4 }),
          s('rect', { class: 'mk-box', width: g.w, height: BOX_H, rx: 2 }),
          s('text', { class: 'mk-node-text', x: g.w / 2, y: BOX_H / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, short),
        );
        nodes.appendChild(el);
        nodeEls.set(navKey, el);
        navPos.set(navKey, [rows.length, row.length]);
        row.push(navKey);
      });
      rows.push(row);
    }

    /* Leaf data row: the selection targets. */
    const dataRow: string[] = [];
    tree.leaves.forEach((text, i) => {
      const navKey = `d:${i}`;
      const cls = ['mk-node', 'mk-data'];
      const selected = i === state.selected;
      if (selected) cls.push('mk-is-selected');
      if (state.baseline && diff && (state.baseline.leaves[i] !== text)) cls.push('mk-is-changed');
      const el = s(
        'g',
        {
          class: cls.join(' '),
          'data-leaf': i,
          'data-key': navKey,
          role: 'button',
          tabindex: -1,
          'aria-pressed': String(selected),
          'aria-label': `${fmt(t.leafLabel, { n: num(i) })}: ${text}`,
          transform: `translate(${xs[0][i] - g.w / 2} ${dataY})`,
        },
        s('rect', { class: 'mk-ring', x: -4, y: -4, width: g.w + 8, height: DATA_H + 8, rx: 4 }),
        s('rect', { class: 'mk-box', width: g.w, height: DATA_H, rx: 2 }),
        s('text', { class: 'mk-data-index', x: g.w / 2, y: 14, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, `#${i}`),
        s('text', { class: 'mk-data-text', x: g.w / 2, y: 30, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, excerpt(text, g.chars)),
      );
      nodes.appendChild(el);
      nodeEls.set(navKey, el);
      navPos.set(navKey, [rows.length, dataRow.length]);
      dataRow.push(navKey);
    });
    rows.push(dataRow);

    const caption = s('text', { class: 'mk-caption', x: xs[levelsCount - 1][0], y: TOP - 10, 'text-anchor': 'middle', 'aria-hidden': 'true' }, t.root);
    const svg = s(
      'svg',
      {
        class: `mk-tree-svg${diff ? ' mk-is-sealed' : ''}`,
        viewBox: `0 0 ${width} ${height}`,
        width,
        height,
        role: 'group',
        'aria-label': t.treeTitle,
        'aria-describedby': 'mk-tree-hint',
      },
      edges,
      caption,
      nodes,
    );
    svg.style.maxInlineSize = `${width}px`;
    svg.style.minInlineSize = `${Math.round(width * MIN_SCALE)}px`;
    clear(treeBox);
    treeBox.appendChild(svg);

    if (!nodeEls.has(state.focusKey)) state.focusKey = `d:${state.selected}`;
    const target = nodeEls.get(state.focusKey);
    if (target) {
      target.setAttribute('tabindex', '0');
      if (hadFocus) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
    rootHexEl.textContent = tree.root.hex;
  }

  function moveFocus(key: string): void {
    const next = nodeEls.get(key);
    if (!next) return;
    nodeEls.get(state.focusKey)?.setAttribute('tabindex', '-1');
    next.setAttribute('tabindex', '0');
    state.focusKey = key;
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function upOf(key: string): string | undefined {
    const parts = key.split(':');
    if (parts[0] === 'd') return `h:0:${parts[1]}`;
    const l = Number(parts[1]);
    const i = Number(parts[2]);
    return state.tree && l < state.tree.levels.length - 1 ? `h:${l + 1}:${Math.floor(i / 2)}` : undefined;
  }

  function downOf(key: string): string | undefined {
    const parts = key.split(':');
    if (parts[0] === 'd' || !state.tree) return undefined;
    const l = Number(parts[1]);
    const i = Number(parts[2]);
    if (l === 0) return `d:${i}`;
    const child = state.tree.levels[l][i]?.children[0];
    return child === undefined ? undefined : `h:${l - 1}:${child}`;
  }

  function select(i: number): void {
    if (!state.tree) return;
    state.selected = i;
    state.focusKey = `d:${i}`;
    renderTree();
    renderProof();
  }

  async function copyWithFeedback(text: string, target: HTMLElement, label: string): Promise<void> {
    const ok = await copyText(text);
    const msg = ok ? `${data.common.copied}: ${label}` : data.common.copyFailed;
    target.textContent = msg;
    target.dataset.state = ok ? 'ok' : 'error';
    announce(msg);
  }

  function activate(el: Element): void {
    const leaf = el.getAttribute('data-leaf');
    if (leaf !== null) {
      select(Number(leaf));
      return;
    }
    const hex = el.getAttribute('data-hex');
    if (hex) void copyWithFeedback(hex, treeFeedback, shortHex(hex));
  }

  treeBox.addEventListener('click', (e) => {
    const el = (e.target as Element).closest('[data-key]');
    if (!el) return;
    state.focusKey = el.getAttribute('data-key') ?? state.focusKey;
    activate(el);
  });

  treeBox.addEventListener('focusin', (e) => {
    const el = (e.target as Element).closest('[data-key]');
    const key = el?.getAttribute('data-key');
    if (!key || key === state.focusKey) return;
    nodeEls.get(state.focusKey)?.setAttribute('tabindex', '-1');
    el?.setAttribute('tabindex', '0');
    state.focusKey = key;
  });

  treeBox.addEventListener('keydown', (e) => {
    const el = (e.target as Element).closest('[data-key]');
    const key = el?.getAttribute('data-key');
    if (!el || !key) return;
    const pos = navPos.get(key);
    if (!pos) return;
    const [r, c] = pos;
    let next: string | undefined;
    switch (e.key) {
      case 'ArrowLeft':
        next = rows[r][c - 1];
        break;
      case 'ArrowRight':
        next = rows[r][c + 1];
        break;
      case 'Home':
        next = rows[r][0];
        break;
      case 'End':
        next = rows[r][rows[r].length - 1];
        break;
      case 'ArrowUp':
        next = upOf(key);
        break;
      case 'ArrowDown':
        next = downOf(key);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        activate(el);
        return;
      default:
        return;
    }
    e.preventDefault();
    if (next) moveFocus(next);
  });

  /* ---------- Proof ---------- */

  function renderProof(): void {
    const tree = state.tree;
    if (!tree) return;
    const proof = generateProof(tree, state.selected);
    state.proofText = JSON.stringify(proof, null, 2);
    proofFor.textContent = fmt(t.proofFor, { n: num(state.selected) });
    proofPre.textContent = state.proofText;
  }

  /* ---------- Tamper lab ---------- */

  function renderTamper(): void {
    const base = state.baseline;
    const tree = state.tree;
    restoreBtn.disabled = !base;
    clear(tamperStatus);
    if (!base || !tree) {
      tamperStatus.dataset.state = 'idle';
      tamperStatus.textContent = t.notSealed;
      return;
    }
    const sealed = h('span', { class: 'mk-status-line' }, fmt(t.sealedAt, { root: shortHex(base.tree.root.hex) }));
    const diff = diffTrees(base.tree, tree);
    let line: string;
    if (!diff) {
      tamperStatus.dataset.state = 'shape';
      line = t.shapeChanged;
    } else if (diff.size === 0) {
      tamperStatus.dataset.state = 'clean';
      line = t.unchangedAll;
    } else {
      const total = tree.levels.reduce((sum, level) => sum + level.length, 0);
      tamperStatus.dataset.state = 'tampered';
      line = fmt(t.changedCount, { n: num(diff.size), total: num(total) });
    }
    tamperStatus.append(sealed, h('span', { class: 'mk-status-line mk-status-main', 'data-mk-tamper-line': '' }, line));
  }

  /* ---------- Verifier ---------- */

  function showResult(kind: ResultKind, detail: string, result: VerifyResult | null, speak: boolean): void {
    badge.dataset.mkResult = kind;
    const label = kind === 'pass' ? t.resultPass : kind === 'fail' ? t.resultFail : t.resultInvalid;
    resultText.textContent = label;
    detailEl.textContent = detail;
    clear(stepsEl);
    computedEl.textContent = result?.computedRoot ?? '—';
    claimedEl.textContent = result?.expectedRoot ?? '—';
    const rootsMatch = !!result && result.computedRoot === result.expectedRoot;
    computedEl.classList.toggle('mk-is-ok', !!result && rootsMatch);
    computedEl.classList.toggle('mk-is-bad', !!result && !rootsMatch);
    for (const step of result?.steps ?? []) {
      const title = step.kind === 'leaf' ? t.stepLeaf : fmt(t.stepNode, { side: step.position === 'left' ? t.sideLeft : t.sideRight });
      stepsEl.appendChild(
        h(
          'li',
          { class: 'mk-step' },
          h('span', { class: 'mk-step-title' }, title),
          step.sibling ? h('span', { class: 'mk-step-row' }, h('span', { class: 'label' }, t.legendSibling), h('code', { class: 'mk-hex' }, step.sibling)) : null,
          h('span', { class: 'mk-step-row' }, h('span', { class: 'mk-eq', 'aria-hidden': 'true' }, '='), h('code', { class: 'mk-hex' }, step.output)),
        ),
      );
    }
    if (speak) announce(fmt(t.announceVerify, { result: label }));
  }

  async function runVerify(speak = true): Promise<void> {
    const gen = ++state.verifyGen;
    const parsed = parseProof(input.value);
    if (!parsed.ok) {
      showResult('invalid', t.errors[parsed.error], null, speak);
      return;
    }
    const result = await verifyProof(parsed.proof).catch(() => null);
    if (gen !== state.verifyGen) return;
    if (!result) {
      showResult('invalid', t.errors['invalid-json'], null, speak);
      return;
    }
    if (result.ok) showResult('pass', t.passDetail, result, speak);
    else showResult('fail', result.error ? t.errors[result.error] : t.failDetail, result, speak);
  }

  function loadCurrentProof(speak: boolean): Promise<void> {
    input.value = state.proofText;
    return runVerify(speak);
  }

  /* ---------- Events ---------- */

  leafList.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.matches('[data-mk-leaf]')) return;
    state.leaves[Number(el.dataset.mkLeaf)] = el.value;
    updatePresetButtons();
    markChangedInputs();
    scheduleRebuild();
  });

  leafList.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('[data-mk-remove]');
    if (!btn || state.leaves.length <= 1) return;
    const i = Number(btn.dataset.mkRemove);
    state.leaves.splice(i, 1);
    if (state.selected > i || state.selected >= state.leaves.length) state.selected = Math.max(0, state.selected - 1);
    renderLeafList();
    const focusTarget = document.getElementById(`mk-leaf-${Math.min(i, state.leaves.length - 1)}`);
    focusTarget?.focus();
    void rebuild();
  });

  addBtn.addEventListener('click', () => {
    if (state.leaves.length >= data.max) return;
    state.leaves.push('');
    renderLeafList();
    document.getElementById(`mk-leaf-${state.leaves.length - 1}`)?.focus();
    void rebuild();
  });

  for (const btn of presetBtns) {
    btn.addEventListener('click', () => {
      state.leaves = data.presets[btn.dataset.mkPreset as PresetKey].slice();
      state.selected = Math.min(state.selected, state.leaves.length - 1);
      renderLeafList();
      void rebuild();
    });
  }

  schemeBox.addEventListener('change', () => {
    state.scheme = schemeBox.checked ? 'rfc6962' : 'plain';
    void rebuild();
  });
  for (const radio of oddRadios) {
    radio.addEventListener('change', () => {
      if (radio.checked) state.odd = radio.value === 'duplicate' ? 'duplicate' : 'promote';
      void rebuild();
    });
  }

  sealBtn.addEventListener('click', () => {
    if (!state.tree) return;
    state.baseline = { leaves: state.leaves.slice(), scheme: state.scheme, odd: state.odd, tree: state.tree };
    renderTree();
    renderTamper();
    markChangedInputs();
    announce(tamperStatus.textContent ?? '');
  });

  restoreBtn.addEventListener('click', () => {
    const base = state.baseline;
    if (!base) return;
    state.leaves = base.leaves.slice();
    state.scheme = base.scheme;
    state.odd = base.odd;
    schemeBox.checked = base.scheme === 'rfc6962';
    for (const radio of oddRadios) radio.checked = radio.value === base.odd;
    renderLeafList();
    void rebuild().then(() => announce(tamperStatus.textContent ?? ''));
  });

  must('[data-mk-copy-root]', root).addEventListener('click', () => {
    if (state.tree) void copyWithFeedback(state.tree.root.hex, treeFeedback, shortHex(state.tree.root.hex));
  });
  must('[data-mk-copy-proof]', root).addEventListener('click', () => {
    void copyWithFeedback(state.proofText, proofFeedback, fmt(t.proofFor, { n: num(state.selected) }));
  });
  must('[data-mk-download-proof]', root).addEventListener('click', () => {
    downloadText(`merkle-proof-leaf-${state.selected}.json`, 'application/json', `${state.proofText}\n`);
  });
  must('[data-mk-send]', root).addEventListener('click', () => {
    void loadCurrentProof(true);
    input.focus();
  });
  must('[data-mk-load]', root).addEventListener('click', () => void loadCurrentProof(true));
  must('[data-mk-verify]', root).addEventListener('click', () => void runVerify(true));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void runVerify(true);
    }
  });

  /* ---------- Start ---------- */
  renderLeafList();
  void rebuild()
    .then(() => loadCurrentProof(false))
    .then(() => {
      root.dataset.mkReady = 'true';
    });
}

init();
