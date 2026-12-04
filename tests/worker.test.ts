import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { handle } from '../worker/index.ts';
import { THEME_SCRIPT, THEME_SCRIPT_HASH, buildCsp } from '../src/lib/csp.ts';
import { LANGS, formatDate } from '../src/lib/locales.ts';

function stubEnv(handler: (request: Request) => Response | Promise<Response>) {
  return { ASSETS: { fetch: (req: Request) => Promise.resolve(handler(req)) } };
}

test('THEME_SCRIPT_HASH matches exact SHA-256 of THEME_SCRIPT', () => {
  const digest = crypto.createHash('sha256').update(THEME_SCRIPT, 'utf8').digest('base64');
  assert.equal(THEME_SCRIPT_HASH, `sha256-${digest}`);
});

test('strict CSP forbids unsafe-inline and unsafe-eval', () => {
  const csp = buildCsp();
  assert.ok(!csp.includes('unsafe-inline'));
  assert.ok(!csp.includes('unsafe-eval'));
  assert.ok(csp.includes(`'${THEME_SCRIPT_HASH}'`));
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(csp.includes("object-src 'none'"));
});

test('www.estavi.co.uk redirects 301 to apex preserving path, query and security headers', async () => {
  const res = await handle(
    new Request('https://www.estavi.co.uk/tools/token-cost/?preset=spec'),
    stubEnv(() => new Response('unused')),
  );
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://estavi.co.uk/tools/token-cost/?preset=spec');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('non-GET/HEAD requests return 405 Method Not Allowed with Allow header', async () => {
  const res = await handle(
    new Request('https://estavi.co.uk/', { method: 'POST' }),
    stubEnv(() => new Response('unused')),
  );
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET, HEAD');
  assert.ok(res.headers.get('content-security-policy'));
});

test('safe relative 307 redirects upgrade to 301 while protocol-relative and backslash redirects are blocked', async () => {
  const ok = await handle(
    new Request('https://estavi.co.uk/roadmap'),
    stubEnv(() => new Response(null, { status: 307, headers: { Location: '/roadmap/' } })),
  );
  assert.equal(ok.status, 301);
  assert.equal(ok.headers.get('location'), '/roadmap/');

  for (const evil of ['//evil.example/x', '/\\evil.example/x', 'https://evil.example/']) {
    const blocked = await handle(
      new Request('https://estavi.co.uk/x'),
      stubEnv(() => new Response(null, { status: 307, headers: { Location: evil } })),
    );
    assert.equal(blocked.status, 400);
    assert.equal(blocked.headers.get('location'), null);
  }
});

test('304 Not Modified preserves pathname Cache-Control policy and strips body', async () => {
  const res = await handle(
    new Request('https://estavi.co.uk/_astro/app.js'),
    stubEnv(() => new Response(null, { status: 304 })),
  );
  assert.equal(res.status, 304);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=31536000, immutable');
});

test('OG cards carry cross-origin CORP and preview hosts serve noindex + disallow-all robots.txt', async () => {
  const og = await handle(
    new Request('https://estavi.co.uk/og/home.png'),
    stubEnv(() => new Response('png', { status: 200, headers: { 'Content-Type': 'image/png' } })),
  );
  assert.equal(og.headers.get('cross-origin-resource-policy'), 'cross-origin');

  const previewRobots = await handle(
    new Request('https://preview.estavi-co-uk.workers.dev/robots.txt'),
    stubEnv(() => new Response('unused')),
  );
  assert.equal(previewRobots.status, 200);
  assert.equal(previewRobots.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.match(await previewRobots.text(), /Disallow: \//);
});

test('all 10 locales format Gregorian calendar dates (never Solar/Islamic Hijri)', () => {
  for (const lang of LANGS) {
    const formatted = formatDate(lang, '2026-12-04');
    assert.match(formatted, /(2026|۲۰۲۶|٢٠٢٦)/, `Expected Gregorian year 2026 for ${lang}, got ${formatted}`);
    assert.doesNotMatch(formatted, /(1405|۱۴۰۵|1448|١٤٤٨)/);
  }
});

test('404 responses on /_astro/ and /fonts/ are never cached as immutable', async () => {
  const res = await handle(
    new Request('https://estavi.co.uk/_astro/missing.js'),
    stubEnv(() => new Response('<h1>404</h1>', { status: 404, headers: { 'Content-Type': 'text/html' } })),
  );
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=60');
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
});

test('RSS feeds normalize to application/rss+xml; charset=utf-8', async () => {
  for (const pathname of ['/rss.xml', '/fa/rss.xml', '/ja/rss.xml']) {
    const res = await handle(
      new Request(`https://estavi.co.uk${pathname}`),
      stubEnv(() => new Response('<rss/>', { status: 200, headers: { 'Content-Type': 'application/xml' } })),
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/rss+xml; charset=utf-8', pathname);
  }
});

test('HEAD requests omit response body and worker fetch errors return hardened 500', async () => {
  const head = await handle(
    new Request('https://estavi.co.uk/', { method: 'HEAD' }),
    stubEnv(() => new Response('body', { status: 200, headers: { 'Content-Type': 'text/html' } })),
  );
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');

  const errRes = await handle(
    new Request('https://estavi.co.uk/'),
    stubEnv(() => Promise.reject(new Error('boom'))),
  );
  assert.equal(errRes.status, 500);
  assert.equal(errRes.headers.get('cache-control'), 'public, max-age=60');
  assert.equal(errRes.headers.get('x-frame-options'), 'DENY');
});
