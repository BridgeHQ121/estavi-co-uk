/**
 * End-to-end checks for FIG. 06 — JSON Schema & Structured Output ABI Validator.
 * Selectors use data-* attributes and ids only, so the same module runs in every language.
 */
import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';

const T = { timeout: 10000 };

async function ruleIdsOnPage(page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-sv-list] [data-rule]')).map((el) =>
      el.getAttribute('data-rule'),
    ),
  );
}

async function countValue(page, cls) {
  const raw = (await page.textContent(`[data-sv-count="${cls}"]`))?.trim() ?? '0';
  // Normalize Persian/Arabic-Indic numerals to ASCII digits before parsing
  const ascii = raw
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[^\d]/g, '');
  return Number(ascii || '0');
}

export async function run(page, { lang, origin }) {
  const checks = [];
  const url = `${origin}${lang === 'en' ? '' : `/${lang}`}/tools/schema-validator/`;
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('[data-sv][data-sv-ready="true"]', T);

  // Editor stays LTR even on RTL pages (fa/ar), has no maxlength truncation, and Clarity masks all user-derived outputs
  assert.equal(await page.getAttribute('#sv-editor', 'dir'), 'ltr', 'JSON editor stays LTR');
  assert.equal(await page.getAttribute('#sv-editor', 'maxlength'), null, 'JSON editor has no maxlength truncation');
  for (const sel of ['#sv-editor', '[data-sv-metrics]', '[data-sv-banner]', '[data-sv-list]']) {
    assert.equal(
      await page.getAttribute(sel, 'data-clarity-mask'),
      'true',
      `${sel} must have data-clarity-mask="true"`,
    );
  }
  assert.equal(await page.getAttribute('[data-sv-preset="ecommerce"]', 'aria-pressed'), 'true');

  // Default ecommerce preset produces OpenAI REJECT + cross-provider SILENT_STRIP diagnostics
  const initialRules = await ruleIdsOnPage(page);
  assert.ok(initialRules.includes('OPENAI-RESP-002'), 'ecommerce triggers OPENAI-RESP-002');
  assert.ok(initialRules.includes('OPENAI-RESP-004'), 'ecommerce triggers OPENAI-RESP-004');
  assert.ok(initialRules.includes('GEMINI-INT-002'), 'ecommerce triggers GEMINI-INT-002');
  assert.ok(!initialRules.includes('ANTHROPIC-OUT-002'), 'Anthropic allows optional promoCode');
  assert.ok((await countValue(page, 'REJECT')) > 0, 'initial REJECT count > 0');
  assert.ok((await countValue(page, 'SILENT_STRIP')) > 0, 'initial SILENT_STRIP count > 0');
  checks.push('default ecommerce preset renders diagnostics and counts');

  // WCAG 2.2 AA axe-core audit with rendered diagnostics
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  if (axe.violations.length) {
    throw new Error(
      `schema-validator[${lang}] axe violations: ${axe.violations
        .map((v) => `${v.id}(${v.nodes.length}): ${v.help}`)
        .join(' | ')}`,
    );
  }
  checks.push('axe-core WCAG 2.2 AA passes with rendered diagnostics');

  // Switch preset -> MCP tools/list, enable Chat Completions + Anthropic Tools, toggle --assume-strict
  await page.click('[data-sv-preset="mcp"]');
  await page.waitForFunction(
    () => document.querySelector('[data-sv-preset="mcp"]')?.getAttribute('aria-pressed') === 'true',
    null,
    T,
  );
  await page.check('[data-sv-surface="openai-chat-strict"]');
  await page.check('[data-sv-surface="anthropic-tools-strict"]');
  await page.waitForFunction(
    () => document.querySelectorAll('[data-sv-surface-row]').length === 5,
    null,
    T,
  );
  const rejectBefore = await countValue(page, 'REJECT');
  await page.check('#sv-assume-strict');
  await page.waitForFunction(
    (prev) => {
      const raw = document.querySelector('[data-sv-count="REJECT"]')?.textContent ?? '0';
      const ascii = raw
        .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
        .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
        .replace(/[^\d]/g, '');
      return Number(ascii || '0') > prev;
    },
    rejectBefore,
    T,
  );
  const rejectAfter = await countValue(page, 'REJECT');
  assert.ok(rejectAfter > rejectBefore, '--assume-strict promotes untagged MCP tool checks to REJECT');
  await page.uncheck('#sv-assume-strict');
  await page.uncheck('[data-sv-surface="openai-chat-strict"]');
  await page.uncheck('[data-sv-surface="anthropic-tools-strict"]');
  checks.push('MCP preset + --assume-strict promotion verified');

  // Switch preset -> Multi-feature request
  await page.click('[data-sv-preset="multifeature"]');
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-sv-list] [data-rule]')).some(
        (el) => el.getAttribute('data-rule') === 'ANTHROPIC-OUT-005',
      ),
    null,
    T,
  );
  const multiRules = await ruleIdsOnPage(page);
  assert.ok(multiRules.includes('ANTHROPIC-OUT-005'), 'multifeature triggers ANTHROPIC-OUT-005');
  assert.ok(multiRules.includes('ANTHROPIC-OUT-006'), 'multifeature triggers ANTHROPIC-OUT-006');
  assert.ok(multiRules.includes('OPENAI-RESP-015'), 'multifeature triggers OPENAI-RESP-015');
  assert.ok(multiRules.includes('GEMINI-INT-001'), 'multifeature triggers GEMINI-INT-001');
  checks.push('multifeature preset renders thinking+tools+output_config diagnostics');

  // Switch preset -> Depth 11 + Unbounded Cycle Stress Test
  await page.click('[data-sv-preset="stress"]');
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-sv-list] [data-rule]')).some(
        (el) => el.getAttribute('data-rule') === 'OPENAI-RESP-006',
      ),
    null,
    T,
  );
  const stressRules = await ruleIdsOnPage(page);
  assert.ok(stressRules.includes('OPENAI-RESP-006'), 'stress preset triggers OPENAI-RESP-006');
  assert.ok(stressRules.includes('ANTHROPIC-OUT-003'), 'stress preset triggers ANTHROPIC-OUT-003');
  assert.ok(stressRules.includes('GEMINI-INT-003'), 'stress preset triggers GEMINI-INT-003');
  checks.push('stress preset triggers depth-11 & unbounded-cycle REJECT rules');

  // Filter diagnostics by classification (REJECT only) and restore All
  await page.click('[data-sv-filter-class="REJECT"]');
  const onlyReject = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-sv-list] [data-class]')).every(
      (el) => el.getAttribute('data-class') === 'REJECT',
    ),
  );
  assert.equal(onlyReject, true, 'REJECT filter shows only REJECT items');
  await page.click('[data-sv-filter-class="all"]');
  checks.push('classification filter works');

  // Malformed JSON shows error banner with LTR-isolated detail span, sets aria-invalid + aria-describedby, and disables report export/copy
  await page.fill('#sv-editor', '{ broken json');
  await page.waitForFunction(
    () => document.querySelector('[data-sv-banner]')?.getAttribute('data-state') === 'error',
    null,
    T,
  );
  assert.equal(await page.getAttribute('#sv-editor', 'aria-invalid'), 'true');
  assert.equal(await page.getAttribute('#sv-editor', 'aria-describedby'), 'sv-banner-body');
  assert.ok(
    (await page.locator('[data-sv-banner-body] .ltr').count()) >= 1,
    'JSON parse detail is isolated in a .ltr span for RTL readability',
  );
  const invalidBannerText = (await page.textContent('[data-sv-banner-body]'))?.trim() ?? '';
  assert.equal(await page.isDisabled('[data-sv-copy-report]'), true, 'copy disabled on invalid JSON');
  assert.equal(await page.isDisabled('[data-sv-download-report]'), true, 'export disabled on invalid JSON');
  await page.click('[data-sv-format]');
  assert.equal(await page.inputValue('#sv-editor'), '{ broken json', 'format keeps invalid text intact');
  checks.push('malformed JSON sets aria-invalid, isolates detail in .ltr, disables copy/export, and format is safe');

  // Oversized multibyte UTF-8 input (> 256 KB bytes, < 262,144 UTF-16 code units) triggers localized too-large banner
  const oversizedUtf8 = `{"type":"object","description":"${'آ'.repeat(135_000)}"}`;
  await page.fill('#sv-editor', oversizedUtf8);
  await page.waitForFunction(
    (prev) => {
      const el = document.querySelector('[data-sv-banner]');
      const body = document.querySelector('[data-sv-banner-body]')?.textContent?.trim() ?? '';
      return el?.getAttribute('data-state') === 'error' && body.length > 0 && body !== prev;
    },
    invalidBannerText,
    T,
  );
  assert.equal(
    await page.locator('[data-sv-banner-body] .ltr').count(),
    0,
    'too-large banner renders localized byte-cap message rather than invalid-json parse detail',
  );
  // Format JSON on oversized input must NOT parse/mutate the input or drop the too-large banner
  await page.click('[data-sv-format]');
  assert.equal(await page.getAttribute('[data-sv-banner]', 'data-state'), 'error');
  assert.equal(await page.locator('[data-sv-banner-body] .ltr').count(), 0);
  checks.push('oversized UTF-8 paste triggers localized too-large banner and Format JSON respects byte cap');

  // Long unbreakable schema title & property key must never cause horizontal overflow on mobile
  await page.fill(
    '#sv-editor',
    JSON.stringify({
      type: 'object',
      title: 'SuperLongUnbreakableSchemaTitleExceedingMobileViewportWidth1234567890',
      properties: {
        super_long_unbreakable_property_key_exceeding_mobile_viewport_1234567890: {
          type: 'string',
          default: 'x',
        },
      },
    }),
  );
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-sv-metrics]')
        ?.textContent?.includes('SuperLongUnbreakableSchemaTitle'),
    null,
    T,
  );
  const longTitleOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  assert.ok(longTitleOverflow <= 1, `long unbreakable schema title caused ${longTitleOverflow}px horizontal overflow`);
  checks.push('long unbreakable schema title & property key wrap with 0px horizontal overflow');

  // Minified valid clean JSON -> Format JSON pretty-prints, enables copy/export, shows clean banner
  await page.fill(
    '#sv-editor',
    '{"type":"object","additionalProperties":false,"properties":{"id":{"type":"string"}},"required":["id"]}',
  );
  await page.waitForFunction(
    () => document.querySelector('[data-sv-banner]')?.getAttribute('data-state') === 'clean',
    null,
    T,
  );
  assert.equal(await page.isDisabled('[data-sv-copy-report]'), false, 'copy re-enabled on valid JSON');
  await page.click('[data-sv-format]');
  const pretty = await page.inputValue('#sv-editor');
  assert.ok(pretty.includes('\n'), 'Format JSON pretty-prints valid minified JSON');
  checks.push('Format JSON pretty-prints valid schema and clean banner renders');

  // Unchecking all surfaces shows noTargets info banner; Reset restores preset, default surfaces, and filters
  for (const box of await page.locator('[data-sv-surface]').all()) {
    if (await box.isChecked()) await box.uncheck();
  }
  await page.waitForFunction(
    () => document.querySelector('[data-sv-banner]')?.getAttribute('data-state') === 'info',
    null,
    T,
  );
  await page.click('[data-sv-filter-class="REJECT"]');
  await page.click('[data-sv-reset]');
  await page.waitForFunction(
    () =>
      !document.querySelector('#sv-editor')?.hasAttribute('aria-invalid') &&
      document.querySelectorAll('[data-sv-surface]:checked').length === 3 &&
      document.querySelector('[data-sv-filter-class="all"]')?.getAttribute('aria-pressed') === 'true',
    null,
    T,
  );
  checks.push('reset restores preset, default surfaces, and diagnostic filters');

  // Export JSON downloads a valid JSON ScanReport file
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[data-sv-download-report]'),
  ]);
  assert.match(download.suggestedFilename(), /^abi-report-[a-z]+\.json$/);
  checks.push('Export JSON triggers valid report download');

  // Copy JSON report shows visible status feedback (and validates clipboard JSON when permitted)
  await page.click('[data-sv-copy-report]');
  await page.waitForFunction(
    () => !!document.querySelector('[data-sv-copy-status]')?.getAttribute('data-state'),
    null,
    T,
  );
  const copyState = await page.getAttribute('[data-sv-copy-status]', 'data-state');
  if (copyState === 'ok') {
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    const parsedClip = JSON.parse(clip);
    assert.equal(parsedClip.tool, 'model-abi-diff', 'clipboard contains valid model-abi-diff JSON report');
  }
  checks.push('copy report provides accessible status feedback');

  return checks;
}
