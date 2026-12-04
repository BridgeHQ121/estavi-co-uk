/**
 * End-to-end checks for the Neural Autograd instrument (FIG. 02).
 * Language-independent: only ids, data-* attributes, roles and ARIA state are used, never visible
 * text. Numbers are read from data-value attributes (raw values), not from the localised display.
 * Deterministic asserts use Step; Play is checked only for "epochs advance, then stop on Pause".
 */
import assert from 'node:assert/strict';

const value = (page, selector) => page.$eval(selector, (el) => Number(el.getAttribute('data-value')));
const near = (actual, expected, tol, what) => assert.ok(Math.abs(actual - expected) <= tol, `${what}: expected ≈${expected}, got ${actual}`);

async function waitFor(page, fn, arg, what, timeout = 8000) {
  try {
    await page.waitForFunction(fn, arg, { timeout });
  } catch {
    assert.fail(`timed out waiting for: ${what}`);
  }
}

const epochIs = (page, n, what) => waitFor(page, (want) => document.querySelector('[data-ag-out="epoch"]')?.getAttribute('data-value') === String(want), n, what);

/** Samples a few canvas pixels (RGBA) and counts distinct colours over a coarse grid. */
const canvasProbe = (page) =>
  page.$eval('[data-ag-canvas]', (c) => {
    const ctx = c.getContext('2d');
    const w = c.width;
    const hgt = c.height;
    const seen = new Set();
    for (let j = 1; j < 12; j++) {
      for (let i = 1; i < 12; i++) {
        const d = ctx.getImageData(Math.floor((i / 12) * w), Math.floor((j / 12) * hgt), 1, 1).data;
        seen.add(`${d[0]},${d[1]},${d[2]}`);
      }
    }
    const corner = ctx.getImageData(Math.floor(w * 0.04), Math.floor(hgt * 0.5), 1, 1).data;
    return { w, distinct: seen.size, corner: Array.from(corner).join(',') };
  });

export async function run(page, { lang, origin }) {
  const checks = [];
  const url = `${origin}${lang === 'en' ? '' : `/${lang}`}/tools/neural-autograd/`;
  const res = await page.goto(url, { waitUntil: 'load' });
  assert.equal(res?.status(), 200, `GET ${url}`);
  await page.waitForSelector('[data-ag][data-ag-ready="true"]', { timeout: 10000 });
  const rtl = (await page.evaluate(() => document.documentElement.dir)) === 'rtl';

  // --- Tabs: structure ---
  const tabs = page.locator('[data-ag] [role="tab"]');
  assert.equal(await tabs.count(), 2, 'two tabs');
  assert.equal(await page.getAttribute('#ag-tab-inspector', 'aria-selected'), 'true');
  assert.equal(await page.getAttribute('#ag-tab-playground', 'aria-selected'), 'false');
  assert.equal(await page.getAttribute('#ag-tab-inspector', 'aria-controls'), 'ag-panel-inspector');
  assert.equal(await page.$eval('#ag-panel-playground', (el) => el.hidden), true, 'playground hidden at load');
  assert.equal(await page.getAttribute('#ag-panel-inspector', 'role'), 'tabpanel');
  checks.push('tablist');

  // --- Inspector: worked example (x1=2, x2=0, w1=−3, w2=1, b=6.8814, tanh, y*=1) ---
  near(await value(page, '[data-ag-out="o"]'), 0.70711, 5e-4, 'o');
  near(await value(page, '[data-ag-out="loss"]'), 0.08579, 5e-4, 'loss');
  assert.equal(await page.locator('[data-ag-graph] [data-node]').count(), 12, 'graph has 12 nodes');
  assert.equal(await page.getAttribute('[data-ag-out="gradcheck-badge"]', 'data-state'), 'pass', 'gradient check passes');
  assert.ok((await value(page, '[data-ag-out="gradcheck"]')) < 1e-5, 'gradient gap < 1e-5');
  for (const key of ['forward', 'backward', 'update']) {
    assert.ok((await page.locator(`[data-ag-eq="${key}"] li`).count()) >= 3, `${key} equations rendered`);
  }
  checks.push('worked example o≈0.7071 L≈0.0858', '12 graph nodes', 'grad check pass');

  // --- One gradient step at lr 0.1 ---
  await page.click('[data-ag-action="neuron-step"]');
  const after = await value(page, '[data-ag-out="loss"]');
  near(after, 0.0515, 1e-3, 'loss after one step');
  near(Number(await page.getAttribute('[data-ag-out="step-delta"]', 'data-before')), 0.08579, 5e-4, 'step before');
  near(Number(await page.inputValue('#ag-w1')), -2.941421, 1e-5, 'w1 updated');
  assert.equal(await page.locator('[data-ag-history] polyline').count(), 1, 'history line drawn');
  checks.push('step: L 0.0858 → 0.0515');

  // --- Inputs: activation and x1 edits, then reset ---
  await page.selectOption('[data-ag-param="act"]', 'sigmoid');
  const sigLoss = await value(page, '[data-ag-out="loss"]');
  assert.ok(Math.abs(sigLoss - after) > 1e-3, 'activation change recomputes');
  assert.equal(await page.getAttribute('[data-ag-out="gradcheck-badge"]', 'data-state'), 'pass', 'grad check passes for sigmoid');
  await page.click('[data-ag-action="neuron-reset"]');
  near(await value(page, '[data-ag-out="loss"]'), 0.08579, 5e-4, 'reset restores loss');
  assert.equal(await page.inputValue('[data-ag-param="act"]'), 'tanh', 'reset restores activation');
  await page.fill('#ag-x1', '1');
  assert.ok((await value(page, '[data-ag-out="loss"]')) < 1e-3, 'x1 edit recomputes (tanh(3.88) ≈ 1)');
  await page.click('[data-ag-action="neuron-reset"]');
  near(await value(page, '[data-ag-out="o"]'), 0.70711, 5e-4, 'reset after edit');
  checks.push('activation + input edits', 'reset');

  // --- Tabs: keyboard (arrow direction follows the page direction) ---
  await page.focus('#ag-tab-inspector');
  await page.keyboard.press(rtl ? 'ArrowLeft' : 'ArrowRight');
  assert.equal(await page.getAttribute('#ag-tab-playground', 'aria-selected'), 'true', 'arrow selects next tab');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'ag-tab-playground', 'focus moves with selection');
  assert.equal(await page.$eval('#ag-panel-inspector', (el) => el.hidden), true, 'inspector hidden');
  assert.equal(await page.$eval('#ag-panel-playground', (el) => el.hidden), false, 'playground shown');
  assert.equal(await page.getAttribute('#ag-tab-playground', 'tabindex'), '0', 'roving tabindex');
  await page.keyboard.press('Home');
  assert.equal(await page.getAttribute('#ag-tab-inspector', 'aria-selected'), 'true', 'Home selects first');
  await page.keyboard.press('End');
  assert.equal(await page.getAttribute('#ag-tab-playground', 'aria-selected'), 'true', 'End selects last');
  await page.keyboard.press(rtl ? 'ArrowLeft' : 'ArrowRight');
  assert.equal(await page.getAttribute('#ag-tab-inspector', 'aria-selected'), 'true', 'arrow wraps');
  await page.keyboard.press('End');
  checks.push(`tab keys (${rtl ? 'rtl' : 'ltr'})`);

  // --- Playground: initial state and deterministic steps ---
  assert.equal(await value(page, '[data-ag-out="epoch"]'), 0, 'epoch 0');
  const loss0 = await value(page, '[data-ag-out="play-loss"]');
  assert.ok(loss0 > 0, 'initial loss');
  assert.equal(await page.locator('[data-ag-net] line.ag-wedge').count(), 24, '2-8-1 has 24 weights');
  for (let i = 0; i < 5; i++) await page.click('[data-ag-action="play-step"]');
  assert.equal(await value(page, '[data-ag-out="epoch"]'), 5, 'five steps');
  const loss5 = await value(page, '[data-ag-out="play-loss"]');
  assert.ok(loss5 < loss0, `loss falls (${loss0} → ${loss5})`);
  const acc = await value(page, '[data-ag-out="play-acc"]');
  assert.ok(acc >= 0 && acc <= 1, 'accuracy in [0, 1]');
  assert.ok((await page.locator('[data-ag-net] line.ag-wedge-pos').count()) > 0, 'positive weights coloured');
  assert.ok((await page.locator('[data-ag-net] line.ag-wedge-neg').count()) > 0, 'negative weights coloured');
  assert.equal(await page.locator('[data-ag-losschart] polyline').count(), 1, 'loss chart drawn');
  checks.push('5 steps lower the loss', 'network 24 edges');

  // --- Heatmap ---
  const probe = await canvasProbe(page);
  assert.ok(probe.w >= 200, `canvas sized (${probe.w}px)`);
  assert.ok(probe.distinct > 8, `heatmap is not blank (${probe.distinct} colours)`);
  checks.push('heatmap drawn');

  // --- Learning-rate slider ---
  await page.fill('#ag-play-lr', '0.5');
  assert.equal(await value(page, '[data-ag-out="play-lr"]'), 0.5, 'lr output follows slider');
  checks.push('lr slider');

  // --- Play / Pause (works with reduced motion too) ---
  await page.click('[data-ag-action="play"]');
  assert.equal(await page.getAttribute('[data-ag-action="play"]', 'data-state'), 'playing');
  await waitFor(page, () => Number(document.querySelector('[data-ag-out="epoch"]')?.getAttribute('data-value')) >= 25, null, 'play advances epochs');
  await page.click('[data-ag-action="play"]');
  assert.equal(await page.getAttribute('[data-ag-action="play"]', 'data-state'), 'paused');
  const stopped = await value(page, '[data-ag-out="epoch"]');
  await page.waitForTimeout(250);
  assert.equal(await value(page, '[data-ag-out="epoch"]'), stopped, 'pause stops training');
  checks.push('play/pause');

  // --- Keyboard shortcuts on the panel: R resets, S steps, Space toggles ---
  await page.focus('#ag-panel-playground');
  await page.keyboard.press('r');
  await epochIs(page, 0, 'R resets');
  await page.keyboard.press('s');
  await epochIs(page, 1, 'S steps once');
  await page.keyboard.press('Space');
  assert.equal(await page.getAttribute('[data-ag]', 'data-ag-playing'), 'true', 'Space plays');
  await page.keyboard.press('Space');
  assert.equal(await page.getAttribute('[data-ag]', 'data-ag-playing'), 'false', 'Space pauses');
  checks.push('shortcuts R/S/Space');

  // --- Architecture and dataset changes rebuild and reset ---
  await page.selectOption('[data-ag-play="arch"]', '2-6-6-1');
  assert.equal(await page.locator('[data-ag-net] line.ag-wedge').count(), 2 * 6 + 6 * 6 + 6, '2-6-6-1 has 54 weights');
  assert.equal(await value(page, '[data-ag-out="epoch"]'), 0, 'arch change resets');
  await page.click('[data-ag-action="play-step"]');
  await page.selectOption('[data-ag-play="dataset"]', 'circle');
  assert.equal(await value(page, '[data-ag-out="epoch"]'), 0, 'dataset change resets');
  await page.selectOption('[data-ag-play="hidden"]', 'relu');
  assert.equal(await value(page, '[data-ag-out="epoch"]'), 0, 'activation change resets');
  checks.push('arch/dataset/activation reset');

  // --- Theme change redraws the heatmap with the new tokens ---
  const before = (await canvasProbe(page)).corner;
  const dark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
  await page.evaluate((theme) => document.documentElement.setAttribute('data-theme', theme), dark ? 'light' : 'dark');
  await waitFor(page, (prev) => {
    const c = document.querySelector('[data-ag-canvas]');
    const d = c.getContext('2d').getImageData(Math.floor(c.width * 0.04), Math.floor(c.height * 0.5), 1, 1).data;
    return Array.from(d).join(',') !== prev;
  }, before, 'heatmap redraws on theme change');
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
  checks.push('theme redraw');

  // --- Leaving the tab pauses the loop ---
  await page.click('[data-ag-action="play"]');
  assert.equal(await page.getAttribute('[data-ag]', 'data-ag-playing'), 'true');
  await page.click('#ag-tab-inspector');
  assert.equal(await page.getAttribute('[data-ag]', 'data-ag-playing'), 'false', 'tab change pauses');
  assert.equal(await page.$eval('#ag-panel-playground', (el) => el.hidden), true);
  checks.push('tab change pauses');

  return checks;
}
