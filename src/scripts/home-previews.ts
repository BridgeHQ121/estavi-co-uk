/**
 * Home page previews. The page is complete without this module; it only makes the four small
 * previews live: a token counter, 40-step training bursts, a Merkle tamper check and a schema ABI scan.
 */
import { tokenize } from '../lib/engines/tokenizer.ts';
import { MLP, makeDataset, trainStep } from '../lib/engines/autograd.ts';
import { buildTree, diffTrees, type MerkleTree } from '../lib/engines/merkle.ts';
import { scanSchemaText, type ScanErrorCode } from '../lib/engines/schema-validator.ts';
import { SCHEMA_PREVIEW_SURFACE_LABELS, TRAIN_PREVIEW, scatterXY, sparkPath } from '../lib/home-preview.ts';
import { $, $$, clear, debounce, fmt, h, numberFormat, readJson } from './dom.ts';

interface HomeData {
  tokensLabel: string;
  loss: string;
  sealed: string;
  tampered: string;
  leaves: string[];
  tamperIndex: number;
  sealedRoot: string;
  chipLimit: number;
  schemaClean: string;
  schemaInvalid: string;
  schemaSummary: string;
  schemaOk: string;
  schemaErrors: Record<ScanErrorCode, string>;
}

const data = readJson<HomeData>('home-data');
const integer = numberFormat({ maximumFractionDigits: 0 });
const fixed4 = numberFormat({ minimumFractionDigits: 4, maximumFractionDigits: 4 });

function initTokenPreview(): void {
  const input = $('#pv-token-input') as HTMLTextAreaElement | null;
  const count = $('[data-pv-token-n]');
  const list = $('[data-pv-chips]');
  if (!input || !count || !list) return;
  const render = () => {
    const stats = tokenize(input.value, 'o200k');
    count.textContent = integer.format(stats.tokenCount);
    clear(list);
    stats.tokens.slice(0, data.chipLimit).forEach((tk, i) => {
      list.appendChild(h('li', { class: `pv-chip chip-${(i % 6) + 1}${tk.cont ? ' cont' : ''}` }, tk.text.replace(/ /g, '·').replace(/\n/g, '↵')));
    });
    const rest = stats.tokens.length - data.chipLimit;
    if (rest > 0) list.appendChild(h('li', { class: 'pv-chip pv-more' }, `+${integer.format(rest)}`));
  };
  input.addEventListener('input', debounce(render, 120));
}

function initTrainPreview(): void {
  const button = $('[data-pv-train]') as HTMLButtonElement | null;
  const spark = $('[data-pv-spark]');
  const lossOut = $('[data-pv-loss]');
  const scatter = $('[data-pv-scatter]');
  if (!button || !spark || !lossOut || !scatter) return;
  const samples = makeDataset(TRAIN_PREVIEW.dataset, TRAIN_PREVIEW.samples, TRAIN_PREVIEW.dataSeed);
  const model = new MLP(TRAIN_PREVIEW.sizes, { seed: TRAIN_PREVIEW.modelSeed });
  const losses: number[] = [];
  const burst = () => {
    for (let i = 0; i < TRAIN_PREVIEW.stepsPerClick; i++) losses.push(trainStep(model, samples, TRAIN_PREVIEW.lr));
    if (losses.length > TRAIN_PREVIEW.maxHistory) losses.splice(0, losses.length - TRAIN_PREVIEW.maxHistory);
  };
  // Replay the 40 steps already drawn at build time so the next click continues from there.
  burst();
  const circles = $$<SVGCircleElement>('circle.pt', scatter);
  const render = () => {
    spark.setAttribute('d', sparkPath(losses, 240, 100, Math.max(...losses)));
    lossOut.textContent = fixed4.format(losses[losses.length - 1]);
    samples.forEach((smp, i) => {
      const c = circles[i];
      if (!c) return;
      const [cx, cy] = scatterXY(smp.x);
      c.setAttribute('cx', String(cx));
      c.setAttribute('cy', String(cy));
      c.classList.toggle('pt-miss', Math.sign(model.predict(smp.x)) !== Math.sign(smp.y));
    });
  };
  button.addEventListener('click', () => {
    burst();
    render();
  });
}

function initMerklePreview(): void {
  const root = $('.preview-merkle');
  const input = $('#pv-leaf') as HTMLInputElement | null;
  const rootOut = $('[data-pv-root]');
  const status = $('[data-pv-status]');
  if (!root || !input || !rootOut || !status) return;
  let sealed: MerkleTree | null = null;
  let seq = 0;
  const render = async () => {
    const mine = ++seq;
    const leaves = data.leaves.slice();
    leaves[data.tamperIndex] = input.value;
    const [base, now] = await Promise.all([sealed ?? buildTree(data.leaves), buildTree(leaves)]);
    if (mine !== seq) return;
    sealed = base;
    const changed = diffTrees(base, now) ?? new Set<string>();
    for (const el of $$<SVGElement>('[data-node]', root)) el.classList.toggle('is-changed', changed.has(el.dataset.node ?? ''));
    const ok = now.root.hex === data.sealedRoot;
    root.dataset.state = ok ? 'sealed' : 'tampered';
    rootOut.textContent = `${now.root.hex.slice(0, 16)}…`;
    status.textContent = ok ? data.sealed : data.tampered;
  };
  input.addEventListener('input', debounce(() => void render().catch(() => {}), 150));
}

function initSchemaPreview(): void {
  const root = $('.preview-schema');
  const input = $('#pv-schema-input') as HTMLTextAreaElement | null;
  const rows = $('[data-pv-schema-rows]');
  const status = $('[data-pv-schema-status]');
  if (!root || !input || !rows || !status) return;

  const render = () => {
    const outcome = scanSchemaText(input.value);
    clear(rows);
    if (!outcome.ok) {
      root.dataset.state = 'reject';
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', 'pv-schema-status');
      status.textContent =
        outcome.errorCode === 'invalid-json'
          ? data.schemaInvalid
          : data.schemaErrors[outcome.errorCode];
      return;
    }
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
    const summary = outcome.report.summary;
    for (const row of summary.bySurface) {
      const pills = h('span', { class: 'pv-schema-pills ltr' });
      if (row.total === 0) {
        pills.appendChild(h('span', { class: 'pv-schema-pill pv-pill-ok' }, data.schemaOk));
      } else {
        if (row.REJECT > 0) pills.appendChild(h('span', { class: 'pv-schema-pill pv-pill-reject' }, `${integer.format(row.REJECT)} REJECT`));
        if (row.SILENT_STRIP > 0) pills.appendChild(h('span', { class: 'pv-schema-pill pv-pill-strip' }, `${integer.format(row.SILENT_STRIP)} STRIP`));
        if (row.UNKNOWN > 0) pills.appendChild(h('span', { class: 'pv-schema-pill pv-pill-unknown' }, `${integer.format(row.UNKNOWN)} UNKNOWN`));
      }
      rows.appendChild(
        h(
          'li',
          { class: 'pv-schema-row', 'data-pv-surface': row.apiSurface },
          h('span', { class: 'pv-schema-provider ltr' }, SCHEMA_PREVIEW_SURFACE_LABELS[row.apiSurface]),
          pills,
        ),
      );
    }
    const c = summary.counts;
    root.dataset.state =
      c.REJECT > 0 ? 'reject' : c.SILENT_STRIP > 0 ? 'strip' : c.UNKNOWN > 0 ? 'unknown' : 'clean';
    status.textContent =
      summary.totalDiagnostics === 0
        ? data.schemaClean
        : fmt(data.schemaSummary, {
            reject: integer.format(c.REJECT),
            strip: integer.format(c.SILENT_STRIP),
            unknown: integer.format(c.UNKNOWN),
          });
  };

  input.addEventListener('input', debounce(render, 150));
}

initTokenPreview();
initTrainPreview();
initMerklePreview();
initSchemaPreview();
