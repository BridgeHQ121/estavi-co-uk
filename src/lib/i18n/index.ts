/**
 * Dictionaries for all ten locales. Every non-English dictionary is typed as `Dict`, so a missing or
 * extra key is a type error; `npm run check:locales` adds placeholder, tuple-length and quality checks.
 */
import type { Lang } from '../locales.ts';
import type { Dict } from './types.ts';
import { en } from './en.ts';
import { fa } from './fa.ts';
import { ar } from './ar.ts';
import { es } from './es.ts';
import { fr } from './fr.ts';
import { de } from './de.ts';
import { tr } from './tr.ts';
import { pt } from './pt.ts';
import { zh } from './zh.ts';
import { ja } from './ja.ts';

export type { Dict } from './types.ts';

export const DICTS: Readonly<Record<Lang, Dict>> = { en, fa, ar, es, fr, de, tr, pt, zh, ja };

export function t(lang: Lang): Dict {
  return DICTS[lang];
}

/** Replaces `{name}` placeholders. Unknown placeholders are left as they are. */
export function fmt(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => (Object.hasOwn(vars, key) ? String(vars[key]) : match));
}
