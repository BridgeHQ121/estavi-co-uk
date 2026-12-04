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

const DIST = path.resolve(process.cwd(), 'dist');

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
assert.equal(indexableHtml.length, 90, `Expected 90 indexable HTML pages across 10 languages, found ${indexableHtml.length}`);

// Forbidden patterns: banned Chinese cloud models, crypto hype, AI self-badges
const FORBIDDEN = [/\bdeepseek\b/i, /\bkimi\b/i, /\bglm-?[45]\b/i, /made with ai/i, /built with ai/i, /Bridge HQ/i];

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
for (const card of ['home', 'token-cost', 'neural-autograd', 'merkle-verifier']) {
  const p = path.join(DIST, 'og', `${card}.png`);
  assert.ok(fs.existsSync(p), `Missing OG card ${p}`);
  const size = fs.statSync(p).size;
  assert.ok(size > 2000 && size < 120_000, `OG card ${card}.png out of bounds: ${size} bytes`);
}
for (const asset of ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt']) {
  assert.ok(fs.existsSync(path.join(DIST, asset)), `Missing dist/${asset}`);
}

const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
const urlCount = (sitemap.match(/<loc>/g) || []).length;
assert.equal(urlCount, 90, `Expected 90 URLs in sitemap.xml, found ${urlCount}`);

for (const lang of LANGS) {
  const rssFile = lang === 'en' ? path.join(DIST, 'rss.xml') : path.join(DIST, lang, 'rss.xml');
  assert.ok(fs.existsSync(rssFile), `Missing RSS feed ${rssFile}`);
}

const keyFile = path.join(DIST, `${INDEXNOW_KEY}.txt`);
assert.ok(fs.existsSync(keyFile), `Missing IndexNow key file ${keyFile}`);
assert.equal(fs.readFileSync(keyFile, 'utf8').trim(), INDEXNOW_KEY);

console.log(
  `SEO/GEO VERIFICATION PASSED: ${indexableHtml.length}/90 HTML pages (10 languages), 4 OG PNGs (<120 KB), ${urlCount} sitemap URLs, 10 RSS feeds, llms.txt + llms-full.txt, IndexNow key, Bing meta, strict CSP hash match OK.`,
);
