/**
 * Content-Security-Policy shared by the page layout and the Worker.
 *
 * The only inline script on any page is THEME_SCRIPT (applies the saved light/dark choice before
 * first paint, so there is no flash). It is allowed by its SHA-256 hash; tests/worker.test.ts
 * re-hashes the script found in the built HTML and fails if the two ever drift apart.
 */
import { analyticsSources, GA4_ENABLED, CLARITY_ENABLED } from './analytics.ts';

export const THEME_STORAGE_KEY = 'estavi-theme';

export const THEME_SCRIPT =
  "(function(){var d=document.documentElement;d.classList.add('js');try{var t=localStorage.getItem('estavi-theme');if(t==='light'||t==='dark')d.setAttribute('data-theme',t)}catch(e){}})();";

/** base64(SHA-256(THEME_SCRIPT)). Verified in tests. */
export const THEME_SCRIPT_HASH = 'sha256-CbtvaOlGtUTGRGKJY0T+C3JTxmaUk067h3hESODqz7k=';

export function buildCsp(ga4 = GA4_ENABLED, clarity = CLARITY_ENABLED): string {
  const a = analyticsSources(ga4, clarity);
  const directives: Array<[string, string[]]> = [
    ['default-src', ["'none'"]],
    ['script-src', ["'self'", `'${THEME_SCRIPT_HASH}'`, ...a.script]],
    ['style-src', ["'self'"]],
    ['img-src', ["'self'", ...a.img]],
    ['font-src', ["'self'"]],
    ['connect-src', ["'self'", ...a.connect]],
    ['manifest-src', ["'self'"]],
    ['base-uri', ["'none'"]],
    ['form-action', ["'none'"]],
    ['frame-ancestors', ["'none'"]],
    ['object-src', ["'none'"]],
    ['upgrade-insecure-requests', []],
  ];
  return directives.map(([k, v]) => (v.length ? `${k} ${v.join(' ')}` : k)).join('; ');
}
