#!/usr/bin/env node
/**
 * Submits all URLs from dist/sitemap.xml to IndexNow for estavi.co.uk.
 */
import fs from 'node:fs';
import path from 'node:path';
import { INDEXNOW_KEY, PRODUCTION_HOST } from '../src/lib/analytics.ts';

const sitemapPath = path.resolve(process.cwd(), 'dist/sitemap.xml');
const xml = fs.readFileSync(sitemapPath, 'utf8');
const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

if (!urlList.length) {
  console.error('No URLs found in dist/sitemap.xml');
  process.exit(1);
}

const payload = {
  host: PRODUCTION_HOST,
  key: INDEXNOW_KEY,
  keyLocation: `https://${PRODUCTION_HOST}/${INDEXNOW_KEY}.txt`,
  urlList,
};

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(payload),
});

const text = await res.text();
console.log(`IndexNow POST (${urlList.length} URLs for ${PRODUCTION_HOST}): HTTP ${res.status} ${text.slice(0, 160)}`);
if (res.status < 200 || res.status >= 300) process.exit(1);
