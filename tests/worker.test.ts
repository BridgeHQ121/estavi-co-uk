import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { getConsolidationRedirectUrl, handle, isUnsafeRequestUrl } from '../worker/index.ts';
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

test('production apex and www redirect single-hop 301 to canonical sinaestavi.com/lab/ paths', async () => {
  const cases = [
    ['https://estavi.co.uk/', 'https://sinaestavi.com/lab/tools/'],
    ['https://www.estavi.co.uk/tools/token-cost/?preset=spec', 'https://sinaestavi.com/lab/tools/token-cost/?preset=spec'],
    ['https://estavi.co.uk/tools/schema-validator/', 'https://sinaestavi.com/lab/tools/schema-validator/'],
    ['https://estavi.co.uk/tools/token-cost/index.html', 'https://sinaestavi.com/lab/tools/token-cost/'],
    ['https://estavi.co.uk/fa/tools/schema-validator/', 'https://sinaestavi.com/lab/tools/schema-validator/'],
    ['https://estavi.co.uk/de/tools/merkle-verifier/', 'https://sinaestavi.com/lab/tools/merkle-verifier/'],
    ['https://estavi.co.uk/guides/persian-english-token-economics/', 'https://sinaestavi.com/lab/guides/persian-english-token-economics/'],
    ['https://estavi.co.uk/fa/guides/persian-english-token-economics/', 'https://sinaestavi.com/lab/fa/guides/persian-english-token-economics/'],
    ['https://estavi.co.uk/fa/', 'https://sinaestavi.com/lab/fa/'],
    ['https://estavi.co.uk/llms.txt?v=1', 'https://sinaestavi.com/lab/llms.txt?v=1'],
    ['https://estavi.co.uk/rss.xml?v=2', 'https://sinaestavi.com/lab/rss.xml?v=2'],
  ];
  for (const [from, expected] of cases) {
    assert.equal(getConsolidationRedirectUrl(new URL(from)), expected);
    const res = await handle(new Request(from), stubEnv(() => new Response('unused')));
    assert.equal(res.status, 301, from);
    assert.equal(res.headers.get('location'), expected, from);
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  }
});

test('non-GET/HEAD requests return 405 and protocol-relative paths return 404', async () => {
  const res = await handle(new Request('https://estavi.co.uk/', { method: 'POST' }), stubEnv(() => new Response('unused')));
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET, HEAD');

  for (const evil of ['//evil.example/x', '/\\evil.example/x', '/tools/%5cevil', '/tools/%0d%0aSet-Cookie:a=1', '/tools/?a=1%0d%0aX:1']) {
    const blocked = await handle(new Request(`https://estavi.co.uk${evil}`), stubEnv(() => new Response('unused')));
    assert.equal(blocked.status, 404, evil);
    assert.equal(blocked.headers.get('location'), null);
  }
  // Verify raw backslash rejection directly (WHATWG Request constructor normalizes interior \ to /).
  assert.equal(isUnsafeRequestUrl('https://estavi.co.uk/tools/x\\y', '/tools/x/y'), true);
});

test('preview hosts serve assets with noindex and disallow-all robots.txt', async () => {
  const previewRobots = await handle(
    new Request('https://preview.estavi-co-uk.workers.dev/robots.txt'),
    stubEnv(() => new Response('unused')),
  );
  assert.equal(previewRobots.status, 200);
  assert.equal(previewRobots.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.match(await previewRobots.text(), /Disallow: \//);

  const previewHome = await handle(
    new Request('https://preview.estavi-co-uk.workers.dev/'),
    stubEnv(() => new Response('<!doctype html>', { status: 200, headers: { 'Content-Type': 'text/html' } })),
  );
  assert.equal(previewHome.status, 200);
  assert.equal(previewHome.headers.get('x-robots-tag'), 'noindex, nofollow');
});

test('all 10 locales format Gregorian calendar dates (never Solar/Islamic Hijri)', () => {
  for (const lang of LANGS) {
    const formatted = formatDate(lang, '2026-12-04');
    assert.match(formatted, /(2026|۲۰۲۶|٢٠٢٦)/, `Expected Gregorian year 2026 for ${lang}, got ${formatted}`);
    assert.doesNotMatch(formatted, /(1405|۱۴۰۵|1448|١٤٤٨)/);
  }
});
