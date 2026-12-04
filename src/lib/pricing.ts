/**
 * Reference list pricing (USD per 1M tokens), standard tier, no batch discounts.
 * These are editable starting points in the UI, not quotes: always confirm with the vendor's
 * own pricing page before budgeting. `profile` is the tokenizer family used to estimate
 * each model's token count (see src/lib/engines/tokenizer.ts).
 */
import type { Profile } from './engines/tokenizer.ts';

export interface ModelRate {
  id: string;
  vendor: 'OpenAI' | 'Anthropic' | 'Google' | 'Meta' | 'Mistral';
  name: string;
  profile: Profile;
  input: number;
  cached: number | null;
  output: number;
  /** Context window in tokens (null when it varies by host). */
  context: number | null;
  /** Price depends on the hosting provider. */
  hosted?: boolean;
}

export const MODEL_RATES: readonly ModelRate[] = [
  { id: 'gpt-4.1', vendor: 'OpenAI', name: 'GPT-4.1', profile: 'o200k', input: 2, cached: 0.5, output: 8, context: 1_047_576 },
  { id: 'gpt-4o', vendor: 'OpenAI', name: 'GPT-4o', profile: 'o200k', input: 2.5, cached: 1.25, output: 10, context: 128_000 },
  { id: 'o3', vendor: 'OpenAI', name: 'o3', profile: 'o200k', input: 2, cached: 0.5, output: 8, context: 200_000 },
  { id: 'claude-opus', vendor: 'Anthropic', name: 'Claude Opus 4.5', profile: 'cl100k', input: 5, cached: 0.5, output: 25, context: 200_000 },
  { id: 'claude-sonnet', vendor: 'Anthropic', name: 'Claude Sonnet 4.5', profile: 'cl100k', input: 3, cached: 0.3, output: 15, context: 200_000 },
  { id: 'claude-haiku', vendor: 'Anthropic', name: 'Claude Haiku 4.5', profile: 'cl100k', input: 1, cached: 0.1, output: 5, context: 200_000 },
  { id: 'gemini-2.5-pro', vendor: 'Google', name: 'Gemini 2.5 Pro', profile: 'spm', input: 1.25, cached: 0.31, output: 10, context: 1_048_576 },
  { id: 'gemini-2.5-flash', vendor: 'Google', name: 'Gemini 2.5 Flash', profile: 'spm', input: 0.3, cached: 0.075, output: 2.5, context: 1_048_576 },
  { id: 'llama-4-maverick', vendor: 'Meta', name: 'Llama 4 Maverick', profile: 'o200k', input: 0.27, cached: null, output: 0.85, context: null, hosted: true },
  { id: 'mistral-large', vendor: 'Mistral', name: 'Mistral Large', profile: 'spm', input: 2, cached: null, output: 6, context: 131_072 },
];

/** Default GBP per USD for the GBP column. Editable in the UI. */
export const DEFAULT_GBP_PER_USD = 0.79;
