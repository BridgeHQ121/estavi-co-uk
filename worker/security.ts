/**
 * Pure response-hardening helpers for the Worker. No Cloudflare-specific APIs, so the same code is
 * unit-tested in Node (tests/worker.test.ts) and reused by the local QA harness.
 */
import { buildCsp } from '../src/lib/csp.ts';

export const PRODUCTION_HOST = 'estavi.co.uk';
export const WWW_HOST = 'www.estavi.co.uk';

export const CSP = buildCsp();

export const PERMISSIONS_POLICY = [
  'accelerometer=()',
  'autoplay=()',
  'camera=()',
  'display-capture=()',
  'encrypted-media=()',
  'fullscreen=(self)',
  'geolocation=()',
  'gyroscope=()',
  'hid=()',
  'magnetometer=()',
  'microphone=()',
  'midi=()',
  'payment=()',
  'publickey-credentials-get=()',
  'screen-wake-lock=()',
  'serial=()',
  'usb=()',
  'xr-spatial-tracking=()',
  'browsing-topics=()',
  'interest-cohort=()',
].join(', ');

const TEXT_TYPES = ['text/', 'application/javascript', 'application/json', 'application/xml', 'application/rss+xml', 'application/ld+json', 'application/manifest+json', 'image/svg+xml'];

/** Adds `; charset=utf-8` to textual content types that do not declare a charset. */
export function withCharset(contentType: string | null): string | null {
  if (!contentType) return contentType;
  const lower = contentType.toLowerCase();
  if (lower.includes('charset=')) return contentType;
  const base = lower.split(';')[0].trim();
  if (TEXT_TYPES.some((t) => (t.endsWith('/') ? base.startsWith(t) : base === t))) return `${contentType}; charset=utf-8`;
  return contentType;
}

/** Content type for a path, used when the asset layer returns none (and for local QA). */
export function contentTypeFor(pathname: string): string | null {
  if (/(^|\/)rss\.xml$/i.test(pathname)) return 'application/rss+xml; charset=utf-8';
  const ext = pathname.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? '';
  const map: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml; charset=utf-8',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
  };
  return map[ext] ?? null;
}

export const CACHE_IMMUTABLE = 'public, max-age=31536000, immutable';
export const CACHE_DAY = 'public, max-age=86400';
export const CACHE_HOUR = 'public, max-age=3600';
export const CACHE_ERROR = 'public, max-age=60';
export const CACHE_REVALIDATE = 'public, max-age=0, must-revalidate';

/** Cache-Control chosen from status and pathname, so 200 and 304 agree while 4xx/5xx are never cached as immutable. */
export function cacheControlFor(pathname: string, status = 200): string {
  const effective = status === 304 ? 200 : status;
  if (effective >= 400) return CACHE_ERROR;
  if (effective >= 300) return CACHE_HOUR;
  if (pathname.startsWith('/_astro/') || pathname.startsWith('/fonts/')) return CACHE_IMMUTABLE;
  if (pathname.startsWith('/og/') || /^\/(favicon\.(ico|svg)|apple-touch-icon\.png)$/.test(pathname)) return CACHE_DAY;
  if (/\.(xml|txt)$/.test(pathname)) return CACHE_HOUR;
  return CACHE_REVALIDATE;
}

/** Social cards and icons are fetched cross-origin by link-preview crawlers and other sites. */
export function isCrossOriginResource(pathname: string): boolean {
  return pathname.startsWith('/og/') || /^\/(favicon\.(ico|svg)|apple-touch-icon\.png)$/.test(pathname);
}

/** Applies every security and caching header. Mutates and returns `headers`. */
export function applySecurityHeaders(headers: Headers, pathname: string, options: { preview?: boolean; status?: number } = {}): Headers {
  const status = options.status ?? 200;
  headers.set('Content-Security-Policy', CSP);
  headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', PERMISSIONS_POLICY);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Resource-Policy', isCrossOriginResource(pathname) ? 'cross-origin' : 'same-origin');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Origin-Agent-Cluster', '?1');
  headers.set('X-Permitted-Cross-Domain-Policies', 'none');
  headers.set('Cache-Control', cacheControlFor(pathname, status));
  if (options.preview) headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.delete('X-Powered-By');
  headers.delete('Server');
  if (status >= 200 && status < 300 && /(^|\/)rss\.xml$/i.test(pathname)) {
    headers.set('Content-Type', 'application/rss+xml; charset=utf-8');
  } else {
    const ct = withCharset(headers.get('Content-Type'));
    if (ct) headers.set('Content-Type', ct);
    else {
      const guessed = contentTypeFor(pathname);
      if (guessed) headers.set('Content-Type', guessed);
    }
  }
  return headers;
}

/**
 * Turns a redirect Location from the asset layer into a safe same-origin path, or null if it is
 * not safe (protocol-relative "//evil.com", backslash tricks, other origins, control characters).
 */
export function safeRedirectPath(location: string | null, requestUrl: URL): string | null {
  if (!location) return null;
  if (/[\u0000-\u001f\u007f]/.test(location)) return null;
  if (location.startsWith('/')) {
    if (location.startsWith('//') || location.startsWith('/\\')) return null;
    return location;
  }
  let target: URL;
  try {
    target = new URL(location);
  } catch {
    return null;
  }
  if (target.origin !== requestUrl.origin) return null;
  const path = `${target.pathname}${target.search}${target.hash}`;
  if (path.startsWith('//') || path.startsWith('/\\')) return null;
  return path;
}

export const PREVIEW_ROBOTS = 'User-agent: *\nDisallow: /\n';
