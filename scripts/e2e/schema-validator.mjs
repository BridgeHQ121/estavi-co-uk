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

  // Editor stays LTR even on RTL pages (fa/ar)
  assert.equal(await page.getAttribute('#sv-editor', 'dir'), 'ltr', 'JSON editor stays LTR');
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

  // Malformed JSON shows error banner and sets aria-invalid="true"
  await page.fill('#sv-editor', '{ broken json');
  await page.waitForFunction(
    () => document.querySelector('[data-sv-banner]')?.getAttribute('data-state') === 'error',
    null,
    T,
  );
  assert.equal(await page.getAttribute('#sv-editor', 'aria-invalid'), 'true');
  checks.push('malformed JSON sets aria-invalid and error banner');

  // Reset restores preset and clears error state
  await page.click('[data-sv-reset]');
  await page.waitForFunction(
    () => !document.querySelector('#sv-editor')?.hasAttribute('aria-invalid'),
    null,
    T,
  );
  checks.push('reset restores valid preset');

  // Copy JSON report shows visible status feedback
  await page.click('[data-sv-copy-report]');
  await page.waitForFunction(
    () => !!document.querySelector('[data-sv-copy-status]')?.getAttribute('data-state'),
    null,
    T,
  );
  checks.push('copy report provides accessible status feedback');

  return checks;
}
