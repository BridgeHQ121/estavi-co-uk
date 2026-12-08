#!/usr/bin/env node
/**
 * Build-time SEO, GEO, i18n, CSP, asset, and safety audit for estavi.co.uk.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { THEME_SCRIPT_HASH } from '../src/lib/csp.ts';
import { BING_VERIFY_META, INDEXNOW_KEY } from '../src/lib/analytics.ts';
import { LANGS } from '../src/lib/locales.ts';
import { GUIDES, LIVE_TOOLS } from '../src/lib/tools-registry.ts';

const DIST = path.resolve(process.cwd(), 'dist');
// Per language: home (1) + live tools + guides index (1) + guides + roadmap (1)
const PAGES_PER_LANG = 1 + LIVE_TOOLS.length + 1 + GUIDES.length + 1;
const EXPECTED_PAGES = PAGES_PER_LANG * LANGS.length;
const OG_CARDS = ['home', ...LIVE_TOOLS.map((t) => t.id)];

function walkHtml(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkHtml(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

const allHtml = walkHtml(DIST);
const indexableHtml = allHtml.filter((f) => path.basename(f) !== '404.html');
assert.equal(
  indexableHtml.length,
  EXPECTED_PAGES,
  `Expected ${EXPECTED_PAGES} indexable HTML pages across ${LANGS.length} languages, found ${indexableHtml.length}`,
);

// Guard against promotional badges or unintended placeholder copy
const FORBIDDEN = [/made with ai/i, /built with ai/i, /lorem ipsum/i];

for (const file of indexableHtml) {
  const rel = path.relative(DIST, file);
  const html = fs.readFileSync(file, 'utf8');

  assert.match(html, /<title>[^<]+<\/title>/, `${rel}: missing <title>`);
  assert.match(html, /<meta name="description" content="[^"]{40,}"/, `${rel}: missing/short meta description`);
  assert.match(html, /<link rel="canonical" href="https:\/\/estavi\.co\.uk\//, `${rel}: missing canonical`);
  assert.match(html, /hreflang="x-default"/, `${rel}: missing x-default hreflang`);
  assert.match(html, new RegExp(`name="msvalidate\\.01" content="${BING_VERIFY_META}"`), `${rel}: missing Bing verification`);
  assert.match(html, /<script type="application\/ld\+json">/, `${rel}: missing JSON-LD`);
  assert.ok(!/<style[\s>]/i.test(html), `${rel}: forbidden inline <style> tag`);
  assert.ok(!/\sstyle="/i.test(html), `${rel}: forbidden inline style="..." attribute`);

  // Every inline executable script (excluding JSON-LD and external src scripts) must match THEME_SCRIPT_HASH
  const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)];
  for (const [, attrs, body] of scripts) {
    if (/\bsrc=/.test(attrs)) continue;
    if (/type=["']application\/(ld\+)?json["']/i.test(attrs)) continue;
    const hash = `sha256-${crypto.createHash('sha256').update(body, 'utf8').digest('base64')}`;
    assert.equal(hash, THEME_SCRIPT_HASH, `${rel}: inline script hash mismatch (${hash})`);
  }

  for (const re of FORBIDDEN) {
    assert.ok(!re.test(html), `${rel}: matched forbidden pattern ${re}`);
  }
}

// OG PNGs + favicons
for (const card of OG_CARDS) {
  const p = path.join(DIST, 'og', `${card}.png`);
  assert.ok(fs.existsSync(p), `Missing OG card ${p}`);
  const size = fs.statSync(p).size;
  assert.ok(size > 2000 && size < 120_000, `OG card ${card}.png out of bounds: ${size} bytes`);
}
for (const asset of ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt']) {
  assert.ok(fs.existsSync(path.join(DIST, asset)), `Missing dist/${asset}`);
}

const llmsFull = fs.readFileSync(path.join(DIST, 'llms-full.txt'), 'utf8');
assert.match(llmsFull, /### FIG\. 06 — JSON Schema & Structured Output ABI Validator/, 'llms-full.txt missing FIG. 06 heading');
assert.match(llmsFull, /model-abi-diff/, 'llms-full.txt missing FIG. 06 schema-validator methodology');

const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
const urlCount = (sitemap.match(/<loc>/g) || []).length;
assert.equal(urlCount, EXPECTED_PAGES, `Expected ${EXPECTED_PAGES} URLs in sitemap.xml, found ${urlCount}`);

for (const lang of LANGS) {
  const rssFile = lang === 'en' ? path.join(DIST, 'rss.xml') : path.join(DIST, lang, 'rss.xml');
  assert.ok(fs.existsSync(rssFile), `Missing RSS feed ${rssFile}`);
}

const keyFile = path.join(DIST, `${INDEXNOW_KEY}.txt`);
assert.ok(fs.existsSync(keyFile), `Missing IndexNow key file ${keyFile}`);
assert.equal(fs.readFileSync(keyFile, 'utf8').trim(), INDEXNOW_KEY);

console.log(
  `SEO/GEO VERIFICATION PASSED: ${indexableHtml.length}/${EXPECTED_PAGES} HTML pages (${LANGS.length} languages), ${OG_CARDS.length} OG PNGs (<120 KB), ${urlCount} sitemap URLs, ${LANGS.length} RSS feeds, llms.txt + llms-full.txt, IndexNow key, Bing meta, strict CSP hash match OK.`,
);
