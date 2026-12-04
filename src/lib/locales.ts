/**
 * Locale registry. English is the primary language at `/`; the other nine live under `/<code>/`.
 * Every Intl locale pins the Gregorian calendar (`-u-ca-gregory`) so Persian and Arabic pages
 * never render Solar Hijri or Islamic Hijri dates.
 */
export const LANGS = ['en', 'fa', 'ar', 'es', 'fr', 'de', 'tr', 'pt', 'zh', 'ja'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'en';
export const NON_DEFAULT_LANGS = LANGS.filter((l) => l !== DEFAULT_LANG) as Exclude<Lang, 'en'>[];

export interface LocaleMeta {
  code: Lang;
  /** Value of <html lang> and hreflang. */
  tag: string;
  dir: 'ltr' | 'rtl';
  /** Intl locale with the Gregorian calendar pinned. */
  intl: string;
  /** Open Graph locale. */
  og: string;
  /** Name of the language in itself. */
  native: string;
  /** Short label for compact switchers. */
  short: string;
  /** Font stack family class (see styles/tokens.css). */
  script: 'latin' | 'arabic' | 'persian' | 'cjk-sc' | 'cjk-jp';
}

export const LOCALES: Record<Lang, LocaleMeta> = {
  en: { code: 'en', tag: 'en-GB', dir: 'ltr', intl: 'en-GB-u-ca-gregory', og: 'en_GB', native: 'English', short: 'EN', script: 'latin' },
  fa: { code: 'fa', tag: 'fa', dir: 'rtl', intl: 'fa-IR-u-ca-gregory', og: 'fa_IR', native: 'فارسی', short: 'FA', script: 'persian' },
  ar: { code: 'ar', tag: 'ar', dir: 'rtl', intl: 'ar-AE-u-ca-gregory-nu-arab', og: 'ar_AR', native: 'العربية', short: 'AR', script: 'arabic' },
  es: { code: 'es', tag: 'es', dir: 'ltr', intl: 'es-ES-u-ca-gregory', og: 'es_ES', native: 'Español', short: 'ES', script: 'latin' },
  fr: { code: 'fr', tag: 'fr', dir: 'ltr', intl: 'fr-FR-u-ca-gregory', og: 'fr_FR', native: 'Français', short: 'FR', script: 'latin' },
  de: { code: 'de', tag: 'de', dir: 'ltr', intl: 'de-DE-u-ca-gregory', og: 'de_DE', native: 'Deutsch', short: 'DE', script: 'latin' },
  tr: { code: 'tr', tag: 'tr', dir: 'ltr', intl: 'tr-TR-u-ca-gregory', og: 'tr_TR', native: 'Türkçe', short: 'TR', script: 'latin' },
  pt: { code: 'pt', tag: 'pt', dir: 'ltr', intl: 'pt-BR-u-ca-gregory', og: 'pt_BR', native: 'Português', short: 'PT', script: 'latin' },
  zh: { code: 'zh', tag: 'zh-Hans', dir: 'ltr', intl: 'zh-Hans-CN-u-ca-gregory', og: 'zh_CN', native: '简体中文', short: '中文', script: 'cjk-sc' },
  ja: { code: 'ja', tag: 'ja', dir: 'ltr', intl: 'ja-JP-u-ca-gregory', og: 'ja_JP', native: '日本語', short: '日本語', script: 'cjk-jp' },
};

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as readonly string[]).includes(value);
}

/** Path prefix for a language: '' for English, '/fa' etc. otherwise. */
export function langPrefix(lang: Lang): string {
  return lang === DEFAULT_LANG ? '' : `/${lang}`;
}

/** Localised path. `path` is language-neutral and starts with '/', e.g. '/tools/token-cost/'. */
export function localePath(lang: Lang, path = '/'): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${langPrefix(lang)}${clean}`;
}

/** Splits a site path into its language and language-neutral remainder. */
export function splitLangPath(pathname: string): { lang: Lang; path: string } {
  const m = /^\/([a-z]{2})(\/.*)?$/.exec(pathname);
  if (m && isLang(m[1]) && m[1] !== DEFAULT_LANG) return { lang: m[1], path: m[2] || '/' };
  return { lang: DEFAULT_LANG, path: pathname || '/' };
}

export function formatDate(lang: Lang, date: Date | string, style: 'long' | 'medium' = 'long'): string {
  const d = typeof date === 'string' ? new Date(`${date}T12:00:00Z`) : date;
  return new Intl.DateTimeFormat(LOCALES[lang].intl, { dateStyle: style, timeZone: 'UTC' }).format(d);
}

export function formatNumber(lang: Lang, n: number, opts: Intl.NumberFormatOptions = {}): string {
  return new Intl.NumberFormat(LOCALES[lang].intl, opts).format(n);
}
