#!/usr/bin/env node
/**
 * Generates Estavi Workshop static brand icons and 1200x630 Open Graph PNG cards (< 120 KB)
 * using sharp. Pure build-time SVG -> PNG/ICO synthesis with zero external network calls.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const PUBLIC = path.resolve(process.cwd(), 'public');
const OG_DIR = path.join(PUBLIC, 'og');
fs.mkdirSync(OG_DIR, { recursive: true });

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <rect x="0.5" y="0.5" width="31" height="31" rx="3" fill="#111315" stroke="#2a2d30"/>
  <rect x="8" y="7" width="3" height="18" fill="#ecedea"/>
  <rect x="8" y="7" width="16" height="3" fill="#ecedea"/>
  <rect x="8" y="14.5" width="12" height="3" fill="#ff5a1f"/>
  <rect x="8" y="22" width="16" height="3" fill="#ecedea"/>
  <rect x="26" y="7" width="2" height="1" fill="#9aa0a6"/>
  <rect x="27" y="11" width="1" height="1" fill="#9aa0a6"/>
  <rect x="26" y="15.5" width="2" height="1" fill="#ff5a1f"/>
  <rect x="27" y="20" width="1" height="1" fill="#9aa0a6"/>
  <rect x="26" y="24" width="2" height="1" fill="#9aa0a6"/>
</svg>\n`;

fs.writeFileSync(path.join(PUBLIC, 'favicon.svg'), FAVICON_SVG, 'utf8');

function pngToIco(pngBuf, size = 32) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size === 256 ? 0 : size, 0);
  entry.writeUInt8(size === 256 ? 0 : size, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngBuf.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, pngBuf]);
}

const icon32 = await sharp(Buffer.from(FAVICON_SVG)).resize(32, 32).png({ compressionLevel: 9 }).toBuffer();
fs.writeFileSync(path.join(PUBLIC, 'favicon.ico'), pngToIco(icon32, 32));

await sharp(Buffer.from(FAVICON_SVG))
  .resize(180, 180)
  .png({ compressionLevel: 9 })
  .toFile(path.join(PUBLIC, 'apple-touch-icon.png'));

const CARDS = [
  {
    id: 'home',
    fig: 'ESTAVI WORKSHOP · LONDON',
    titleLine1: 'Interactive AI &amp; Systems',
    titleLine2: 'Engineering Instruments',
    sub: 'Token Comparator · Autograd Lab · Merkle Verifier · Schema ABI Validator',
    badge: 'MIT OPEN SOURCE · 10 LANGUAGES · BROWSER-ONLY',
  },
  {
    id: 'token-cost',
    fig: 'FIG. 01 · ESTAVI WORKSHOP',
    titleLine1: 'Multilingual AI Token',
    titleLine2: '&amp; Cost Comparator',
    sub: 'Measure UTF-8, BPE o200k / cl100k &amp; SentencePiece token inflation across 10 languages',
    badge: 'CLIENT-SIDE · ZERO SIGN-UP · ESTAVI.CO.UK',
  },
  {
    id: 'neural-autograd',
    fig: 'FIG. 02 · ESTAVI WORKSHOP',
    titleLine1: 'Neural Network',
    titleLine2: 'Autograd Lab',
    sub: 'Step through backpropagation, chain-rule gradients &amp; live 2D decision boundaries',
    badge: 'CLIENT-SIDE · MICROGRAD ENGINE · ESTAVI.CO.UK',
  },
  {
    id: 'merkle-verifier',
    fig: 'FIG. 03 · ESTAVI WORKSHOP',
    titleLine1: 'SHA-256 Merkle Tree',
    titleLine2: '&amp; Proof Verifier',
    sub: 'RFC 6962 domain separation, inclusion proofs &amp; live tamper propagation via Web Crypto',
    badge: 'CLIENT-SIDE · WEB CRYPTO API · ESTAVI.CO.UK',
  },
  {
    id: 'schema-validator',
    fig: 'FIG. 06 · ESTAVI WORKSHOP',
    titleLine1: 'JSON Schema &amp; Structured',
    titleLine2: 'Output ABI Validator',
    sub: 'Catch API rejections &amp; silent keyword stripping across OpenAI, Anthropic &amp; Gemini',
    badge: 'CLIENT-SIDE · MODEL-ABI-DIFF · ESTAVI.CO.UK',
  },
];

function cardSvg(c) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e2226" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1200" height="630" fill="#0e0f10"/>
  <rect width="1200" height="630" fill="url(#g)"/>
  <rect x="52" y="52" width="1096" height="526" fill="#141618" stroke="#2c3035" stroke-width="2"/>
  <rect x="52" y="52" width="1096" height="6" fill="#ff5a1f"/>
  <!-- Crop marks -->
  <path d="M36 52 H48 M52 36 V48 M1152 52 H1164 M1148 36 V48 M36 578 H48 M52 582 V594 M1152 578 H1164 M1148 582 V594" stroke="#5b6168" stroke-width="2"/>
  <!-- Ruler E Brand Mark -->
  <g transform="translate(96, 102)">
    <rect x="0" y="0" width="48" height="48" rx="4" fill="#1c1f21" stroke="#3c4045" stroke-width="1.5"/>
    <rect x="12" y="10" width="4.5" height="28" fill="#ecedea"/>
    <rect x="12" y="10" width="24" height="4.5" fill="#ecedea"/>
    <rect x="12" y="21.75" width="18" height="4.5" fill="#ff5a1f"/>
    <rect x="12" y="33.5" width="24" height="4.5" fill="#ecedea"/>
  </g>
  <text x="164" y="133" fill="#ff8a57" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="22" font-weight="600" letter-spacing="2.2">${c.fig}</text>
  <text x="96" y="268" fill="#ecedea" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="64" font-weight="700">${c.titleLine1}</text>
  <text x="96" y="346" fill="#ecedea" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="64" font-weight="700">${c.titleLine2}</text>
  <text x="96" y="422" fill="#9aa0a6" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="26">${c.sub}</text>
  <line x1="96" y1="478" x2="1104" y2="478" stroke="#2c3035" stroke-width="1.5"/>
  <text x="96" y="530" fill="#ecedea" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="20" letter-spacing="1.4">${c.badge}</text>
  <text x="1104" y="530" text-anchor="end" fill="#6ea1ff" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="20">SINA ESTAVI</text>
</svg>`;
}

for (const c of CARDS) {
  const out = path.join(OG_DIR, `${c.id}.png`);
  await sharp(Buffer.from(cardSvg(c)))
    .png({ palette: true, compressionLevel: 9, quality: 90 })
    .toFile(out);
}
console.log(`Generated ${CARDS.length} OG PNGs + favicon.svg, favicon.ico, apple-touch-icon.png`);
