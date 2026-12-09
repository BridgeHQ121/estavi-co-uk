/**
 * estavi.co.uk edge Worker — single-hop 1:1 HTTP 301 consolidation into https://sinaestavi.com/lab/tools/
 * All MIT open-source tool engines remain published in BridgeHQ121/estavi-co-uk and live at sinaestavi.com/lab/tools/.
 */
import { PREVIEW_ROBOTS, PRODUCTION_HOST, WWW_HOST, applySecurityHeaders, safeRedirectPath } from './security.ts';

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export const CANONICAL_LAB_ORIGIN = 'https://sinaestavi.com';

const TOOL_SLUGS = new Set(['token-cost', 'neural-autograd', 'merkle-verifier', 'schema-validator']);
const GUIDE_SLUGS = new Set([
  'persian-english-token-economics',
  'backpropagation-chain-rule-visualized',
  'merkle-trees-verifiable-logs',
]);
const LOCALE_PREFIX_RE = /^\/(?:fa|ar|es|fr|de|tr|pt|zh|ja)(\/.*)?$/i;

export function isUnsafeRequestUrl(rawUrl: string, parsedPathname: string, parsedSearch = ''): boolean {
  const withoutScheme = rawUrl.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/?#]*/, '');
  const rawPath = withoutScheme.split(/[?#]/, 1)[0] ?? '';
  for (const candidate of [rawPath, parsedPathname]) {
    if (
      candidate.startsWith('//') ||
      candidate.includes('\\') ||
      candidate.includes('\r') ||
      candidate.includes('\n') ||
      /%5c/i.test(candidate) ||
      /%0[da]/i.test(candidate)
    ) {
      return true;
    }
  }
  if (/[\r\n]|%0[da]/i.test(parsedSearch)) return true;
  return false;
}

export function getConsolidationRedirectUrl(url: URL): string {
  const normalized = url.pathname.replace(/\/index\.html$/i, '') || '/';
  const trimmed = normalized.replace(/\/+$/, '') || '/';
  const search = url.search || '';

  if (trimmed === '/llms.txt') return `${CANONICAL_LAB_ORIGIN}/lab/llms.txt${search}`;
  if (trimmed === '/llms-full.txt') return `${CANONICAL_LAB_ORIGIN}/lab/llms-full.txt${search}`;
  if (trimmed === '/rss.xml' || /^\/[a-z]{2}\/rss\.xml$/i.test(trimmed)) {
    return `${CANONICAL_LAB_ORIGIN}/lab/rss.xml${search}`;
  }
  if (trimmed === '/sitemap.xml') {
    return `${CANONICAL_LAB_ORIGIN}/lab/sitemap.xml${search}`;
  }

  let locale = 'en';
  let rest = trimmed;
  const locMatch = trimmed.match(LOCALE_PREFIX_RE);
  if (locMatch) {
    locale = trimmed.slice(1, 3).toLowerCase();
    rest = (locMatch[1] || '/').replace(/\/+$/, '') || '/';
  }

  const toolMatch = rest.match(/^\/tools\/([a-z0-9-]+)$/i);
  if (toolMatch && TOOL_SLUGS.has(toolMatch[1].toLowerCase())) {
    return `${CANONICAL_LAB_ORIGIN}/lab/tools/${toolMatch[1].toLowerCase()}/${search}`;
  }

  const guideMatch = rest.match(/^\/guides\/([a-z0-9-]+)$/i);
  if (guideMatch && GUIDE_SLUGS.has(guideMatch[1].toLowerCase())) {
    const slug = guideMatch[1].toLowerCase();
    return locale === 'fa'
      ? `${CANONICAL_LAB_ORIGIN}/lab/fa/guides/${slug}/${search}`
      : `${CANONICAL_LAB_ORIGIN}/lab/guides/${slug}/${search}`;
  }

  if (rest === '/' && locale === 'fa') {
    return `${CANONICAL_LAB_ORIGIN}/lab/fa/${search}`;
  }

  return `${CANONICAL_LAB_ORIGIN}/lab/tools/${search}`;
}

async function finalize(response: Response, pathname: string, preview: boolean, isHead: boolean, init?: { status?: number }): Promise<Response> {
  const status = init?.status ?? response.status;
  const headers = new Headers(response.headers);
  applySecurityHeaders(headers, pathname, { preview, status });
  const nullBody = isHead || status === 101 || status === 204 || status === 205 || status === 304;
  if (nullBody) {
    await response.body?.cancel().catch(() => {});
  }
  return new Response(nullBody ? null : response.body, { status, statusText: response.statusText, headers });
}

function plain(status: number, body: string | null, pathname: string, preview: boolean, extra: Record<string, string> = {}): Response {
  const headers = new Headers({ ...(body !== null ? { 'Content-Type': 'text/plain; charset=utf-8' } : {}), ...extra });
  applySecurityHeaders(headers, pathname, { preview, status });
  return new Response(body, { status, headers });
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();
  const isHead = request.method === 'HEAD';
  const isProdHost = host === PRODUCTION_HOST || host === WWW_HOST;
  const preview = !isProdHost;

  if (request.method !== 'GET' && !isHead) {
    return plain(405, 'Method Not Allowed\n', url.pathname, preview, { Allow: 'GET, HEAD' });
  }

  if (isUnsafeRequestUrl(request.url, url.pathname, url.search)) {
    return plain(404, isHead ? null : 'Not Found\n', url.pathname, preview);
  }

  if (preview && url.pathname === '/robots.txt') {
    return plain(200, isHead ? null : PREVIEW_ROBOTS, url.pathname, true);
  }

  if (isProdHost) {
    const target = getConsolidationRedirectUrl(url);
    return plain(301, null, url.pathname, false, { Location: target });
  }

  try {
    const response = await env.ASSETS.fetch(request);

    if (response.status === 307 || response.status === 308 || response.status === 301 || response.status === 302) {
      const location = safeRedirectPath(response.headers.get('Location'), url);
      await response.body?.cancel().catch(() => {});
      if (!location) return plain(400, isHead ? null : 'Bad Request\n', url.pathname, preview);
      return plain(301, null, url.pathname, preview, { Location: location });
    }

    if (response.status >= 400) {
      console.log(JSON.stringify({ event: 'asset_non_2xx', status: response.status, method: request.method, path: url.pathname }));
    }

    return finalize(response, url.pathname, preview, isHead);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'worker_fetch_error',
        method: request.method,
        path: url.pathname,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return plain(500, isHead ? null : 'Internal Server Error\n', url.pathname, preview);
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
};
