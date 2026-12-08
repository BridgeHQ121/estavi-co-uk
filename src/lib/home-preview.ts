/**
 * Settings shared by the home page's server-rendered previews and src/scripts/home-previews.ts, so
 * the numbers drawn at build time are exactly the ones the browser continues from.
 */
import type { DatasetId } from './engines/autograd.ts';
import type { ApiSurface } from './engines/schema-validator.ts';

export const TRAIN_PREVIEW = {
  dataset: 'xor' as DatasetId,
  samples: 80,
  dataSeed: 42,
  sizes: [2, 6, 6, 1] as readonly number[],
  modelSeed: 7,
  lr: 0.2,
  stepsPerClick: 40,
  /** Loss history kept for the sparkline. */
  maxHistory: 400,
} as const;

/** Four entries of an append-only audit log (data, not prose: identical in every language). */
export const MERKLE_PREVIEW_LEAVES: readonly string[] = [
  '2026-12-04T09:00Z deploy web@4.2.0 by ops',
  '2026-12-04T09:05Z grant read:billing to analyst',
  '2026-12-04T09:12Z rotate api-key service=mail',
  '2026-12-04T09:20Z export report q4.csv',
];
export const MERKLE_PREVIEW_TAMPER_INDEX = 1;

/** Token chips shown in the home preview before "+N". */
export const TOKEN_PREVIEW_CHIPS = 28;

/** Mini Merkle tree layout (viewBox 0 0 320 150): [level][index] → centre. */
export const MERKLE_PREVIEW_LAYOUT: readonly (readonly [number, number])[][] = [
  [
    [40, 122],
    [120, 122],
    [200, 122],
    [280, 122],
  ],
  [
    [80, 72],
    [240, 72],
  ],
  [[160, 22]],
];

/** Sparkline path for a loss history in a w×h box (y from 0 at the bottom to `top`). */
export function sparkPath(losses: readonly number[], w: number, h: number, top: number): string {
  if (losses.length === 0) return '';
  const n = Math.max(losses.length - 1, 1);
  const pad = 3;
  return losses
    .map((v, i) => {
      const x = pad + (i / n) * (w - pad * 2);
      const y = h - pad - (Math.min(v, top) / top) * (h - pad * 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

/** Maps a dataset coordinate in [-1, 1] to the 0..100 scatter box (y up). */
export function scatterXY(x: readonly number[]): [number, number] {
  return [Number((50 + x[0] * 46).toFixed(2)), Number((50 - x[1] * 46).toFixed(2))];
}

/** Concise, unambiguous API surface labels for the homepage FIG. 06 preview rows. */
export const SCHEMA_PREVIEW_SURFACE_LABELS: Readonly<Record<ApiSurface, string>> = {
  'openai-responses-strict': 'OpenAI Responses',
  'openai-chat-strict': 'OpenAI Chat',
  'anthropic-messages-output-config': 'Anthropic Output',
  'anthropic-tools-strict': 'Anthropic Tools',
  'gemini-interactions-2026-05': 'Gemini Interactions',
  'gemini-generate-content-legacy': 'Gemini Legacy',
};

/** Compact JSON Schema used in the homepage FIG. 06 live preview (identical in every language). */
export const SCHEMA_PREVIEW_DEFAULT = JSON.stringify(
  {
    type: 'object',
    additionalProperties: false,
    properties: {
      sku: { type: 'string', minLength: 3 },
      note: { type: 'string' },
    },
    required: ['sku'],
  },
  null,
  2,
);
