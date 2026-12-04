/**
 * estavi.co.uk edge Worker. Runs before the static assets (run_worker_first) and only adds policy:
 *  1. Only GET and HEAD are allowed (405 + Allow, with the full header set).
 *  2. www.estavi.co.uk → 301 to the apex, keeping path and query.
 *  3. Any host other than estavi.co.uk (previews, workers.dev copies) is marked noindex and gets a
 *     robots.txt that disallows everything.
 *  4. Temporary 307/308 redirects from the asset layer (trailing-slash handling) become 301s, but
 *     only to a safe same-origin path; anything else is refused.
 *  5. Every response gets security headers, a UTF-8 charset on text types and pathname-based
 *     Cache-Control (also on 304 responses).
 */
import { PREVIEW_ROBOTS, PRODUCTION_HOST, WWW_HOST, applySecurityHeaders, safeRedirectPath } from './security.ts';

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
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
  const preview = host !== PRODUCTION_HOST && host !== WWW_HOST;

  if (request.method !== 'GET' && !isHead) {
    return plain(405, 'Method Not Allowed\n', url.pathname, preview, { Allow: 'GET, HEAD' });
  }

  if (host === WWW_HOST) {
    const target = `https://${PRODUCTION_HOST}${url.pathname}${url.search}`;
    return plain(301, null, url.pathname, false, { Location: target });
  }

  if (preview && url.pathname === '/robots.txt') {
    return plain(200, isHead ? null : PREVIEW_ROBOTS, url.pathname, true);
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
