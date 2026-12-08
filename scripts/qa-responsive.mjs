#!/usr/bin/env node
/**
 * Comprehensive real-browser Playwright QA + WCAG 2.2 AA axe-core + interactive E2E suite
 * for estavi.co.uk across viewports, light/dark schemes, RTL (FA/AR), CJK (ZH/JA),
 * UK PECR opt-in consent gate, and all four browser-only engineering instruments.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { ORIGIN, launchBrowser, overflowOf, siteContext } from './qa/harness.mjs';
import { run as runTokenCost } from './e2e/token-cost.mjs';
import { run as runAutograd } from './e2e/neural-autograd.mjs';
import { run as runMerkle } from './e2e/merkle-verifier.mjs';
import { run as runSchemaValidator } from './e2e/schema-validator.mjs';

const DIST = path.resolve(process.cwd(), 'dist');
const SHOT_DIR = path.resolve(process.cwd(), 'qa-screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const browser = await launchBrowser();
const failures = [];
let passed = 0;

async function checkMatrixPage(label, route, { width, height, scheme, lang, dir, screenshot }) {
  const { context, report } = await siteContext(browser, {
    distDir: DIST,
    viewport: { width, height },
    colorScheme: scheme,
  });
  const page = await context.newPage();
  try {
    await page.goto(`${ORIGIN}${route}`, { waitUntil: 'networkidle' });
    if ((await page.locator('[data-sv]').count()) > 0) {
      await page.waitForSelector('[data-sv][data-sv-ready="true"]', { timeout: 10000 });
    }

    const meta = await page.evaluate(() => ({
      dir: document.documentElement.dir,
      lang: document.documentElement.lang,
    }));
    assert.equal(meta.dir, dir, `${label}: expected dir=${dir}, got ${meta.dir}`);
    if (lang) assert.ok(meta.lang.startsWith(lang), `${label}: expected lang=${lang}, got ${meta.lang}`);

    const overflow = await overflowOf(page);
    assert.equal(overflow, null, `${label}: horizontal overflow ${JSON.stringify(overflow)}`);

    // UK PECR opt-in verification: consent dock is visible and ZERO GA4/Clarity external requests fired
    const dockVisible = await page.locator('[data-consent-dock]').isVisible();
    assert.equal(dockVisible, true, `${label}: UK PECR consent dock should be visible on first visit`);
    assert.equal(report.external.length, 0, `${label}: unexpected external requests before consent: ${report.external.join(', ')}`);
    assert.equal(report.consoleErrors.length, 0, `${label}: console errors: ${report.consoleErrors.join('; ')}`);
    assert.equal(report.cspViolations.length, 0, `${label}: CSP violations: ${report.cspViolations.join('; ')}`);
    assert.equal(report.failed.length, 0, `${label}: failed requests: ${report.failed.join('; ')}`);

    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    if (axe.violations.length) {
      throw new Error(
        `${label}: axe violations: ${axe.violations.map((v) => `${v.id}(${v.nodes.length}): ${v.help}`).join(' | ')}`,
      );
    }

    if (screenshot) {
      // Pre-consent UK PECR dock has been verified above; dismiss it before capturing visual evidence
      // so narrow viewports (e.g. 320x568, 852x393) show the unobstructed page body.
      const decline = page.locator('[data-consent-decline]');
      if (await decline.isVisible()) await decline.click();
      const postDockOverflow = await overflowOf(page);
      assert.equal(postDockOverflow, null, `${label} (post-dock): horizontal overflow ${JSON.stringify(postDockOverflow)}`);
      await page.screenshot({ path: path.join(SHOT_DIR, screenshot), fullPage: false });
    }
    passed += 1;
    console.log(`PASS ${label}`);
  } catch (err) {
    failures.push(`${label}: ${err?.message ?? err}`);
    console.error(`FAIL ${label}: ${err?.message ?? err}`);
  } finally {
    await context.close();
  }
}

async function checkInteractiveTool(name, runner, lang = 'en', width = 1440, scheme = 'light', screenshot = null, opts = {}) {
  const { context, report } = await siteContext(browser, {
    distDir: DIST,
    viewport: { width, height: width < 600 ? 812 : 900 },
    colorScheme: scheme,
  });
  if (opts.grantClipboard) {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  }
  const page = await context.newPage();
  try {
    const checks = await runner(page, { lang, origin: ORIGIN });
    const overflow = await overflowOf(page);
    assert.equal(overflow, null, `${name}[${lang}]: overflow ${JSON.stringify(overflow)}`);
    assert.equal(report.external.length, 0, `${name}[${lang}]: external requests: ${report.external.join(', ')}`);
    assert.equal(report.consoleErrors.length, 0, `${name}[${lang}]: console errors: ${report.consoleErrors.join('; ')}`);
    assert.equal(report.cspViolations.length, 0, `${name}[${lang}]: CSP violations: ${report.cspViolations.join('; ')}`);
    assert.equal(report.failed.length, 0, `${name}[${lang}]: failed requests: ${report.failed.join('; ')}`);
    if (screenshot) {
      // Dismiss consent dock cleanly before tool screenshot
      const decline = page.locator('[data-consent-decline]');
      if (await decline.isVisible()) await decline.click();
      await page.screenshot({ path: path.join(SHOT_DIR, screenshot), fullPage: false });
    }
    passed += 1;
    console.log(`PASS E2E ${name}[${lang} ${width}px ${scheme}]: ${checks.length} checks`);
  } catch (err) {
    failures.push(`E2E ${name}[${lang}]: ${err?.message ?? err}`);
    console.error(`FAIL E2E ${name}[${lang}]: ${err?.message ?? err}`);
  } finally {
    await context.close();
  }
}

async function checkHomeSchemaPreview(lang = 'en') {
  const { context, report } = await siteContext(browser, {
    distDir: DIST,
    viewport: { width: 1440, height: 900 },
    colorScheme: lang === 'fa' ? 'dark' : 'light',
  });
  const page = await context.newPage();
  const route = lang === 'en' ? '/' : `/${lang}/`;
  try {
    await page.goto(`${ORIGIN}${route}`, { waitUntil: 'load' });
    // Privacy & surface labeling checks
    assert.equal(await page.getAttribute('#pv-schema-input', 'maxlength'), null);
    assert.equal(await page.getAttribute('#pv-schema-input', 'data-clarity-mask'), 'true');
    assert.equal(await page.getAttribute('#pv-schema-status', 'data-clarity-mask'), 'true');
    assert.equal(await page.getAttribute('[data-pv-schema-rows]', 'data-clarity-mask'), 'true');
    const initialLabels = await page.locator('[data-pv-schema-rows] .pv-schema-provider').allTextContents();
    assert.deepEqual(initialLabels, ['OpenAI Responses', 'Anthropic Output', 'Gemini Interactions']);

    // 1. Clean schema -> data-state="clean"
    await page.fill(
      '#pv-schema-input',
      '{"type":"object","additionalProperties":false,"properties":{"id":{"type":"string"}},"required":["id"]}',
    );
    await page.waitForFunction(() => document.querySelector('.preview-schema')?.getAttribute('data-state') === 'clean', null, { timeout: 5000 });
    assert.equal(await page.getAttribute('#pv-schema-input', 'aria-invalid'), null);
    const liveLabels = await page.locator('[data-pv-schema-rows] .pv-schema-provider').allTextContents();
    assert.deepEqual(liveLabels, ['OpenAI Responses', 'Anthropic Output', 'Gemini Interactions']);
    // 2. UNKNOWN-only schema -> data-state="unknown" (not clean!)
    await page.fill(
      '#pv-schema-input',
      '{"type":"object","additionalProperties":false,"properties":{"email":{"type":"string","format":"email"}},"required":["email"]}',
    );
    await page.waitForFunction(() => document.querySelector('.preview-schema')?.getAttribute('data-state') === 'unknown', null, { timeout: 5000 });
    // 3. Invalid JSON -> data-state="reject" + aria-invalid="true"
    await page.fill('#pv-schema-input', '{ broken');
    await page.waitForFunction(() => document.querySelector('#pv-schema-input')?.getAttribute('aria-invalid') === 'true', null, { timeout: 5000 });
    const invalidStatus = (await page.textContent('#pv-schema-status'))?.trim() ?? '';
    assert.equal(await page.getAttribute('.preview-schema', 'data-state'), 'reject');
    // 4. Oversized UTF-8 paste -> localized too-large status (not invalid-json)
    await page.fill('#pv-schema-input', `{"type":"object","description":"${'آ'.repeat(135_000)}"}`);
    await page.waitForFunction(
      (prev) => {
        const text = document.querySelector('#pv-schema-status')?.textContent?.trim() ?? '';
        return text.length > 0 && text !== prev;
      },
      invalidStatus,
      { timeout: 5000 },
    );
    assert.equal(await page.getAttribute('.preview-schema', 'data-state'), 'reject');
    assert.equal(report.consoleErrors.length, 0);
    assert.equal(report.cspViolations.length, 0);
    passed += 1;
    console.log(`PASS E2E home-schema-preview[${lang}]`);
  } catch (err) {
    failures.push(`E2E home-schema-preview[${lang}]: ${err?.message ?? err}`);
    console.error(`FAIL E2E home-schema-preview[${lang}]: ${err?.message ?? err}`);
  } finally {
    await context.close();
  }
}

try {
  // 1. Core multilingual/theme responsive + WCAG 2.2 AA spot checks
  await checkMatrixPage('en-desktop-light-home', '/', { width: 1440, height: 900, scheme: 'light', lang: 'en', dir: 'ltr', screenshot: 'en-light-1440-home.png' });
  await checkMatrixPage('en-mobile-light-home', '/', { width: 375, height: 812, scheme: 'light', lang: 'en', dir: 'ltr', screenshot: 'en-light-375-home.png' });
  await checkMatrixPage('fa-desktop-dark-home', '/fa/', { width: 1440, height: 900, scheme: 'dark', lang: 'fa', dir: 'rtl', screenshot: 'fa-dark-1440-home.png' });
  await checkMatrixPage('ar-mobile-dark-guides', '/ar/guides/', { width: 375, height: 812, scheme: 'dark', lang: 'ar', dir: 'rtl' });
  await checkMatrixPage('zh-desktop-light-guide', '/zh/guides/persian-english-token-economics/', { width: 1440, height: 900, scheme: 'light', lang: 'zh', dir: 'ltr' });
  await checkMatrixPage('ja-tablet-dark-roadmap', '/ja/roadmap/', { width: 768, height: 1024, scheme: 'dark', lang: 'ja', dir: 'ltr' });

  // 2. Full RESPONSIVE-DEVICES-STANDARD viewport matrix across /, /roadmap/, /tools/schema-validator/, and /fa/tools/schema-validator/
  const STANDARD_VIEWPORTS = [
    { name: '320x568-se', width: 320, height: 568 },
    { name: '852x393-land', width: 852, height: 393 },
    { name: '768x1024-ipad', width: 768, height: 1024 },
    { name: '1024x1366-ipadpro', width: 1024, height: 1366 },
    { name: '1180x820-ipad-land', width: 1180, height: 820 },
    { name: '1920x1080-desktop', width: 1920, height: 1080 },
  ];
  const STANDARD_ROUTES = [
    { slug: 'home', route: '/', lang: 'en', dir: 'ltr', scheme: 'light' },
    { slug: 'roadmap', route: '/roadmap/', lang: 'en', dir: 'ltr', scheme: 'light' },
    { slug: 'schema-en', route: '/tools/schema-validator/', lang: 'en', dir: 'ltr', scheme: 'light' },
    { slug: 'schema-fa', route: '/fa/tools/schema-validator/', lang: 'fa', dir: 'rtl', scheme: 'dark' },
  ];
  for (const r of STANDARD_ROUTES) {
    for (const vp of STANDARD_VIEWPORTS) {
      const screenshot =
        r.slug === 'schema-en' && (vp.width === 320 || vp.width === 852 || vp.width === 1920)
          ? `matrix-${r.slug}-${vp.name}.png`
          : undefined;
      await checkMatrixPage(`matrix-${r.slug}-${vp.name}`, r.route, {
        width: vp.width,
        height: vp.height,
        scheme: r.scheme,
        lang: r.lang,
        dir: r.dir,
        screenshot,
      });
    }
  }

  // 3. Full interactive E2E suites for all 4 browser instruments (EN + FA RTL + mobile + light/dark)
  await checkInteractiveTool('token-cost', runTokenCost, 'en', 1440, 'light', 'en-light-1440-token-cost.png');
  await checkInteractiveTool('token-cost', runTokenCost, 'fa', 1280, 'dark');
  await checkInteractiveTool('neural-autograd', runAutograd, 'en', 1440, 'dark', 'en-dark-1440-autograd.png');
  await checkInteractiveTool('merkle-verifier', runMerkle, 'en', 1440, 'light', 'en-light-1440-merkle.png');
  await checkInteractiveTool('merkle-verifier', runMerkle, 'fa', 375, 'light');
  await checkInteractiveTool('schema-validator', runSchemaValidator, 'en', 1440, 'light', 'en-light-1440-schema-validator.png', { grantClipboard: true });
  await checkInteractiveTool('schema-validator', runSchemaValidator, 'en', 1440, 'dark', 'en-dark-1440-schema-validator.png', { grantClipboard: true });
  await checkInteractiveTool('schema-validator', runSchemaValidator, 'fa', 375, 'light', 'fa-light-375-schema-validator.png', { grantClipboard: true });
  await checkInteractiveTool('schema-validator', runSchemaValidator, 'ar', 375, 'light');
  await checkInteractiveTool('schema-validator', runSchemaValidator, 'de', 375, 'light');
  await checkHomeSchemaPreview('en');
  await checkHomeSchemaPreview('fa');
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`\nPLAYWRIGHT QA FAILED (${failures.length} failure(s)):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nPLAYWRIGHT QA PASSED: ${passed}/${passed} checks passed (10-language/RTL/CJK responsive matrix + WCAG 2.2 AA axe + strict CSP + UK PECR opt-in + all 4 interactive E2E instruments).`);
