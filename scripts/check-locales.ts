/**
 * Locale QA: compares every dictionary and guide with the English source.
 *
 *   node scripts/check-locales.ts            # all languages
 *   node scripts/check-locales.ts fa ar      # selected languages
 *
 * Errors (exit 1): missing/extra keys, wrong array lengths, lost {placeholders}, missing guides or
 * front-matter fields, internal links without the language prefix, invisible control characters,
 * banned terms. Warnings: strings identical to English, Latin words left in non-Latin text.
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { en } from '../src/lib/i18n/en.ts';
import { LANGS, type Lang } from '../src/lib/locales.ts';
import { GUIDE_SLUGS } from '../src/lib/tools-registry.ts';
import { findBannedTerms } from '../src/lib/banned-terms.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const requested = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const langs = (requested.length ? requested : LANGS.filter((l) => l !== 'en')) as Lang[];

/** Technical terms that may stay in Latin script in any language. */
const LATIN_ALLOW = new Set(
  `estavi workshop sina github linkedin youtube cloudflare typescript javascript mit rss json csv svg html css http https url
  bpe utf unicode zwnj sha rfc cve tls git gpt claude opus sonnet haiku gemini flash pro llama maverick mistral large openai anthropic
  google meta token tokens sentencepiece spm tanh relu sigmoid xor mlp sgd merkle micrograd karpathy andrej value backward topo web crypto api
  pass fail tamper detected invalid proof leaf leafindex root treesize position left right hash scheme odd steps space usd gbp
  null true false min max log exp pow neg sub div mul add src lib engines tests tools registry i18n npm run test all ts md
  persian english arabic latin han kana hangul cyrillic emoji ascii id key keys
  schema schemas abi mcp sarif strict reject silent strip unknown output config response text format generatecontent
  model diff list ref defs node dfs cli responses chat completions messages interactions thinking pointer pointers`.split(/\s+/).filter(Boolean),
);

/** ZWNJ is legitimate only inside an Arabic-script word (Persian examples may appear in any language). */
const STRAY_ZWNJ = /(?<![\u0600-\u06FF])\u200C|\u200C(?![\u0600-\u06FF])/u;
const INVISIBLE = /[\u200B\u200D\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u00AD\u2028\u2029]/u;

let errors = 0;
let warnings = 0;
const err = (lang: string, where: string, msg: string) => {
  errors++;
  console.error(`✗ [${lang}] ${where}: ${msg}`);
};
const warn = (lang: string, where: string, msg: string) => {
  warnings++;
  console.warn(`! [${lang}] ${where}: ${msg}`);
};

const placeholders = (s: string) => [...s.matchAll(/\{[a-zA-Z]+\}/g)].map((m) => m[0]).sort().join(',');

function latinLeftovers(text: string): string[] {
  const stripped = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/\{[a-zA-Z]+\}/g, ' ');
  const words = stripped.match(/[A-Za-z][A-Za-z'’-]{3,}/g) ?? [];
  return [...new Set(words.filter((w) => !LATIN_ALLOW.has(w.toLowerCase().replace(/[’'-].*$/, ''))))];
}

function checkString(lang: Lang, where: string, value: string, source: string) {
  if (typeof value !== 'string') return err(lang, where, 'not a string');
  if (!value.trim()) err(lang, where, 'empty string');
  if (placeholders(value) !== placeholders(source)) err(lang, where, `placeholders ${placeholders(value) || '∅'} ≠ ${placeholders(source) || '∅'}`);
  if (INVISIBLE.test(value)) err(lang, where, 'invisible/bidi control character (only ZWNJ U+200C inside Persian words is allowed)');
  if (STRAY_ZWNJ.test(value)) err(lang, where, 'ZWNJ outside an Arabic-script word');
  for (const t of findBannedTerms(value)) err(lang, where, `banned term “${t}”`);
  if (lang !== 'en' && value === source && source.length > 14 && latinLeftovers(source).length > 0) warn(lang, where, 'identical to English');
  if (lang === 'fa' && /[\u064A\u0643]/u.test(value)) err(lang, where, 'Arabic ي/ك in Persian text — use Persian ی/ک');
  if (['fa', 'ar', 'zh', 'ja'].includes(lang)) {
    const left = latinLeftovers(value);
    if (left.length) warn(lang, where, `Latin words: ${left.join(', ')}`);
  }
}

function walk(lang: Lang, path: string, value: unknown, source: unknown) {
  if (typeof source === 'string') return checkString(lang, path, value as string, source);
  if (Array.isArray(source)) {
    if (!Array.isArray(value)) return err(lang, path, 'expected an array');
    if (value.length !== source.length) err(lang, path, `array length ${value.length} ≠ ${source.length}`);
    source.forEach((s, i) => walk(lang, `${path}[${i}]`, value[i], s));
    return;
  }
  const src = source as Record<string, unknown>;
  const val = (value ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(src)) {
    if (!(k in val)) err(lang, `${path}.${k}`, 'missing key');
    else walk(lang, `${path}.${k}`, val[k], src[k]);
  }
  for (const k of Object.keys(val)) if (!(k in src)) err(lang, `${path}.${k}`, 'extra key');
}

function checkGuide(lang: Lang, slug: string) {
  const file = join(root, 'src/content/guides', lang, `${slug}.md`);
  const where = `guides/${lang}/${slug}.md`;
  if (!existsSync(file)) return err(lang, where, 'missing file');
  const raw = readFileSync(file, 'utf8');
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw);
  if (!m) return err(lang, where, 'missing front matter');
  const fm = parseYaml(m[1]) as Record<string, unknown>;
  const body = m[2];
  for (const key of ['title', 'description', 'dek']) {
    if (typeof fm[key] !== 'string' || !(fm[key] as string).trim()) err(lang, where, `front matter “${key}” missing`);
  }
  const limit = lang === 'zh' || lang === 'ja' ? 110 : 175;
  if (typeof fm.description === 'string' && fm.description.length > limit) warn(lang, where, `description is ${fm.description.length} chars (aim ≤ ${limit})`);
  if (INVISIBLE.test(raw)) err(lang, where, 'invisible/bidi control character');
  if (STRAY_ZWNJ.test(raw)) err(lang, where, 'ZWNJ outside an Arabic-script word');
  for (const t of findBannedTerms(raw)) err(lang, where, `banned term “${t}”`);
  for (const link of body.matchAll(/\]\((\/[^)\s]*)\)/g)) {
    if (!link[1].startsWith(`/${lang}/`)) err(lang, where, `internal link ${link[1]} must start with /${lang}/`);
  }
  const fences = (s: string) => (s.match(/^```/gm) ?? []).length;
  const enRaw = readFileSync(join(root, 'src/content/guides/en', `${slug}.md`), 'utf8');
  if (fences(raw) !== fences(enRaw)) warn(lang, where, `code fence count ${fences(raw)} ≠ English ${fences(enRaw)}`);
  const headings = (s: string) => (s.match(/^## /gm) ?? []).length;
  if (headings(raw) !== headings(enRaw)) err(lang, where, `## heading count ${headings(raw)} ≠ English ${headings(enRaw)}`);
  const prose = body.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
  if (lang === 'fa' && /[\u064A\u0643]/u.test(prose)) err(lang, where, 'Arabic ي/ك in Persian prose — use Persian ی/ک');
  if (lang === 'ar' && /[\u06CC\u06A9]/u.test(prose)) warn(lang, where, 'Persian ی/ک in Arabic prose — use Arabic ي/ك (Persian examples belong in `code`)');
  if (['fa', 'ar', 'zh', 'ja'].includes(lang)) {
    const left = latinLeftovers(body);
    if (left.length) warn(lang, where, `Latin words outside code: ${left.join(', ')}`);
  }
}

for (const lang of langs) {
  const file = join(root, 'src/lib/i18n', `${lang}.ts`);
  if (!existsSync(file)) {
    err(lang, `i18n/${lang}.ts`, 'missing file');
    continue;
  }
  const mod = (await import(file)) as Record<string, unknown>;
  if (!mod[lang]) {
    err(lang, `i18n/${lang}.ts`, `must export const ${lang}`);
    continue;
  }
  walk(lang, lang, mod[lang], en);
  for (const slug of GUIDE_SLUGS) checkGuide(lang, slug);
}

for (const slug of GUIDE_SLUGS) {
  const raw = readFileSync(join(root, 'src/content/guides/en', `${slug}.md`), 'utf8');
  for (const t of findBannedTerms(raw)) err('en', `guides/en/${slug}.md`, `banned term “${t}”`);
}
walk('en', 'en', en, en);

console.log(`\nLocales checked: ${langs.join(', ')} · ${errors} error(s), ${warnings} warning(s)`);
process.exit(errors ? 1 : 0);
