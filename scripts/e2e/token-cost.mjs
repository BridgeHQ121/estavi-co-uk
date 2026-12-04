/**
 * End-to-end checks for the Token & Cost Comparator (FIG. 01).
 * Language-independent: only ids, data-* attributes and ARIA state are used, never visible text.
 * Numbers are read from data-v attributes (raw values), not from the localised display.
 */
import assert from 'node:assert/strict';

const num = (page, selector) => page.$eval(selector, (el) => Number(el.getAttribute('data-v')));

async function waitFor(page, fn, arg, what) {
  try {
    await page.waitForFunction(fn, arg, { timeout: 5000 });
  } catch {
    assert.fail(`timed out waiting for: ${what}`);
  }
}

/** Waits until the value at `selector` differs from `before`. */
async function changed(page, selector, before, what) {
  await waitFor(page, ([sel, prev]) => Number(document.querySelector(sel)?.getAttribute('data-v')) !== prev, [selector, before], what);
  return num(page, selector);
}

async function rowValues(page, cell) {
  return page.$$eval(`#tc-cost tbody tr[data-model] [data-cell="${cell}"]`, (els) => els.map((el) => Number(el.getAttribute('data-v'))));
}

/**
 * Clicks an export button, waits for the browser's download event and returns the file name and
 * the generated text. The text is read from the Blob handed to URL.createObjectURL, because
 * headless --single-process Chromium may cancel the file write itself.
 */
async function downloadText(page, buttonSelector) {
  await page.evaluate(() => {
    const w = /** @type {any} */ (window);
    if (w.__tcBlobs) return;
    w.__tcBlobs = [];
    const original = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (obj) => {
      w.__tcBlobs.push(obj);
      return original(obj);
    };
  });
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click(buttonSelector)]);
  const text = await page.evaluate(() => /** @type {any} */ (window).__tcBlobs.at(-1).text());
  return { name: download.suggestedFilename(), text };
}

export async function run(page, { lang, origin }) {
  const checks = [];
  const url = `${origin}${lang === 'en' ? '' : `/${lang}`}/tools/token-cost/`;
  const res = await page.goto(url, { waitUntil: 'load' });
  assert.equal(res?.status(), 200, `GET ${url}`);
  await page.waitForSelector('[data-tc][data-ready="true"]', { timeout: 10000 });
  checks.push('boots');

  // Server-rendered default state (support prompt) is complete and matches the script's numbers.
  const rows = await page.$$('#tc-cost tbody tr[data-model]');
  assert.equal(rows.length, 10, 'ten reference models');
  const tokensA0 = await num(page, '[data-stats="a"] [data-stat="tokens"]');
  const tokensB0 = await num(page, '[data-stats="b"] [data-stat="tokens"]');
  assert.ok(tokensA0 > 0 && tokensB0 > 0, 'default sample has tokens');
  const tax0 = await num(page, '#tc-tax');
  assert.ok(Math.abs(tax0 - tokensB0 / tokensA0) < 1e-9, 'tax = B / A');
  const monthly0 = await rowValues(page, 'monthlyUsd');
  assert.ok(monthly0.every((v) => v > 0), 'every model has a monthly cost');
  checks.push('default state');

  // Editors carry the language of the sample.
  const langs = await page.$$eval('#tc-text-a, #tc-text-b', (els) => els.map((el) => [el.getAttribute('lang'), el.getAttribute('dir')]));
  assert.equal(langs[0][0], 'en');
  assert.ok(langs[1][0] && langs.every(([, dir]) => dir === 'auto'), 'lang + dir=auto on editors');
  checks.push('editor lang');

  // Preset: the Persian spec costs more tokens than the English original.
  await page.selectOption('#tc-preset', 'spec');
  await waitFor(page, () => document.querySelector('#tc-text-b')?.getAttribute('lang') === 'fa', undefined, 'spec preset loaded');
  const taxSpec = await num(page, '#tc-tax');
  assert.ok(taxSpec > 1, `FA token tax > 1 (got ${taxSpec})`);
  const monthlySpec = await rowValues(page, 'monthlyUsd');
  assert.notDeepEqual(monthlySpec, monthly0, 'costs follow the preset');
  checks.push('preset + tax');

  // Live region announces the new counts (debounced).
  await waitFor(page, () => (document.getElementById('tc-live')?.textContent ?? '').length > 0, undefined, 'live announcement');
  checks.push('announce');

  // Typing recomputes (debounced).
  const beforeType = await num(page, '[data-stats="a"] [data-stat="tokens"]');
  await page.fill('#tc-text-a', 'Short text.');
  const afterType = await changed(page, '[data-stats="a"] [data-stat="tokens"]', beforeType, 'typing updates tokens');
  assert.ok(afterType > 0 && afterType < beforeType, 'fewer tokens for a shorter text');
  const chipsA = await page.$$eval('#tc-chips-a [role="option"]', (els) => els.length);
  assert.equal(chipsA, afterType, 'one chip per token');
  checks.push('typing');

  // Chips: keyboard (listbox with aria-activedescendant) and pointer.
  await page.focus('#tc-chips-a');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  let state = await page.$eval('#tc-chips-a', (el) => ({ active: el.getAttribute('aria-activedescendant'), focused: document.activeElement === el }));
  assert.equal(state.focused, true, 'chip list keeps focus');
  assert.equal(state.active, 'tc-a-chip-2', 'arrow keys move the active chip');
  assert.equal(await page.$eval('#tc-inspect-a', (el) => el.dataset.index), '3', 'inspector shows token #3');
  assert.equal(await page.$eval('#tc-a-chip-2', (el) => el.getAttribute('aria-selected')), 'true');
  await page.keyboard.press('End');
  state = await page.$eval('#tc-chips-a', (el) => el.getAttribute('aria-activedescendant'));
  assert.equal(state, `tc-a-chip-${chipsA - 1}`, 'End jumps to the last chip');
  await page.click('#tc-b-chip-1');
  assert.equal(await page.$eval('#tc-inspect-b', (el) => el.dataset.index), '2', 'click inspects a chip');
  assert.ok(Number(await page.$eval('#tc-inspect-b', (el) => el.dataset.bytes)) > 0, 'inspector shows bytes');
  checks.push('chips keyboard + click');

  // Long text: chips are capped and the truncation note appears.
  await page.fill('#tc-text-a', 'word '.repeat(700));
  await waitFor(page, () => document.querySelectorAll('#tc-chips-a [role="option"]').length === 400, undefined, 'chip cap');
  assert.equal(await page.$eval('#tc-trunc-a', (el) => el.hidden), false, 'truncation note visible');
  assert.ok((await num(page, '[data-stats="a"] [data-stat="tokens"]')) > 400, 'stats still count every token');
  checks.push('chip cap');

  // Swap and clear.
  const a1 = await num(page, '[data-stats="a"] [data-stat="tokens"]');
  const b1 = await num(page, '[data-stats="b"] [data-stat="tokens"]');
  await page.click('#tc-swap');
  await waitFor(page, ([a, b]) => Number(document.querySelector('[data-stats="a"] [data-stat="tokens"]')?.getAttribute('data-v')) === b && Number(document.querySelector('[data-stats="b"] [data-stat="tokens"]')?.getAttribute('data-v')) === a, [a1, b1], 'swap');
  assert.equal(await page.$eval('#tc-text-a', (el) => el.getAttribute('lang')), 'fa', 'swap moves the language');
  checks.push('swap');

  // Tokenizer profile changes counts without breaking anything.
  await page.selectOption('#tc-preset', 'contract');
  await waitFor(page, () => document.querySelector('#tc-text-b')?.getAttribute('lang') === 'ar', undefined, 'contract preset');
  const o200k = await num(page, '[data-stats="b"] [data-stat="tokens"]');
  await page.selectOption('#tc-profile', 'cl100k');
  const cl100k = await changed(page, '[data-stats="b"] [data-stat="tokens"]', o200k, 'profile changes Arabic token count');
  assert.ok(cl100k > o200k, 'cl100k needs more tokens for Arabic than o200k');
  checks.push('profile');

  // Sorting: button in th, aria-sort, row order.
  await page.click('button[data-sort="monthlyUsd"]');
  assert.equal(await page.$eval('th[data-col="monthlyUsd"]', (el) => el.getAttribute('aria-sort')), 'ascending');
  let col = await rowValues(page, 'monthlyUsd');
  assert.deepEqual(col, [...col].sort((x, y) => x - y), 'ascending order');
  await page.click('button[data-sort="monthlyUsd"]');
  assert.equal(await page.$eval('th[data-col="monthlyUsd"]', (el) => el.getAttribute('aria-sort')), 'descending');
  col = await rowValues(page, 'monthlyUsd');
  assert.deepEqual(col, [...col].sort((x, y) => y - x), 'descending order');
  await page.click('button[data-sort="model"]');
  assert.equal(await page.$$eval('th[aria-sort]', (els) => els.length), 1, 'only one sorted column');
  checks.push('sort');

  // Editable rates and usage controls.
  const sel = '#tc-cost tr[data-model="gpt-4o"] [data-cell="monthlyUsd"]';
  const m0 = await num(page, sel);
  await page.fill('#tc-cost tr[data-model="gpt-4o"] input[data-rate="input"]', '100');
  const m1 = await changed(page, sel, m0, 'rate edit');
  assert.ok(m1 > m0, 'higher input rate → higher cost');
  await page.fill('#tc-rpd', '2000');
  const m2 = await changed(page, sel, m1, 'requests per day');
  assert.ok(Math.abs(m2 / m1 - 2) < 1e-6, 'double the requests → double the cost');
  const gbp = await num(page, '#tc-cost tr[data-model="gpt-4o"] [data-cell="monthlyGbp"]');
  await page.fill('#tc-fx', '1');
  await waitFor(page, ([s, v]) => Number(document.querySelector(s)?.getAttribute('data-v')) === v, ['#tc-cost tr[data-model="gpt-4o"] [data-cell="monthlyGbp"]', m2], 'fx = 1 → GBP = USD');
  assert.notEqual(gbp, m2);
  await page.fill('#tc-cache', '100');
  const m3 = await changed(page, sel, m2, 'cache hit');
  assert.ok(m3 < m2, 'cache hits lower the cost');
  await page.click('#tc-reset-rates');
  assert.equal(await page.$eval('#tc-cost tr[data-model="gpt-4o"] input[data-rate="input"]', (el) => el.value), '2.5', 'reset restores the reference rate');
  checks.push('rates + usage');

  // Exports (generated in the page, no network).
  const csv = await downloadText(page, '#tc-export-csv');
  assert.match(csv.name, /\.csv$/);
  const lines = csv.text.trim().split(/\r\n/);
  assert.equal(lines.length, 11, 'CSV header + 10 rows');
  assert.ok(lines.slice(1).every((l) => l.split(',').length >= 13), 'CSV columns');
  const json = await downloadText(page, '#tc-export-json');
  assert.match(json.name, /\.json$/);
  const parsed = JSON.parse(json.text);
  assert.equal(parsed.rows.length, 10);
  assert.equal(parsed.tokenizerProfile, 'cl100k');
  assert.equal(parsed.settings.requestsPerDay, 2000);
  checks.push('export csv + json');

  // Clear empties both editors and zeroes the tax.
  await page.click('#tc-clear');
  await waitFor(page, () => Number(document.querySelector('#tc-tax')?.getAttribute('data-v')) === 0, undefined, 'clear');
  assert.equal(await page.$$eval('#tc-chips-a [role="option"], #tc-chips-b [role="option"]', (els) => els.length), 0);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'tc-text-a', 'focus returns to text A');
  checks.push('clear');

  return checks;
}
