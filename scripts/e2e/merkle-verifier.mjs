/**
 * End-to-end checks for FIG. 03 — Merkle proof verifier. Run through scripts/e2e/run-one.mjs.
 * Selectors are data-* attributes and ids only, so the same module runs in every language.
 */
import assert from 'node:assert/strict';

const T = { timeout: 10000 };

/** Keys ("level:index") of tree hash nodes carrying a class. */
function keysWith(page, cls) {
  return page.evaluate(
    (c) => Array.from(document.querySelectorAll(`[data-mk-tree] [data-node].${c}`)).map((el) => el.getAttribute('data-node')).sort(),
    cls,
  );
}

async function expectResult(page, kind) {
  await page.waitForFunction((k) => document.querySelector('[data-mk-result]')?.getAttribute('data-mk-result') === k, kind, T);
  const text = (await page.textContent('[data-mk-result-text]'))?.trim();
  assert.ok(text, `badge text for ${kind}`);
  const icons = await page.evaluate(() =>
    ['pass', 'fail', 'invalid'].filter((k) => getComputedStyle(document.querySelector(`[data-mk-result] .mk-icon-${k}`)).display !== 'none'),
  );
  assert.deepEqual(icons, [kind], `badge icon for ${kind}`);
}

function flipFirstHex(hex) {
  return (hex[0] === '0' ? '1' : '0') + hex.slice(1);
}

export async function run(page, { lang, origin }) {
  const checks = [];
  const url = `${origin}${lang === 'en' ? '' : `/${lang}`}/tools/merkle-verifier/`;
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('[data-mk][data-mk-ready="true"]', T);
  assert.equal(await page.getAttribute('[data-mk-tree]', 'dir'), 'ltr', 'tree stays LTR');
  assert.equal(await page.getAttribute('[data-mk-preset="audit"]', 'aria-pressed'), 'true');
  await expectResult(page, 'pass');
  checks.push('loads audit preset, default proof verifies');

  // Preset load: software supply chain, 8 leaves → 8 + 4 + 2 + 1 hashes.
  await page.click('[data-mk-preset="supply"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-mk-leaf]').length === 8 && document.querySelectorAll('[data-mk-tree] [data-leaf]').length === 8, null, T);
  assert.equal(await page.getAttribute('[data-mk-preset="supply"]', 'aria-pressed'), 'true');
  assert.equal(await page.getAttribute('[data-mk-preset="audit"]', 'aria-pressed'), 'false');
  assert.equal(await page.locator('[data-mk-tree] [data-node]').count(), 15);
  checks.push('preset supply: 8 leaves, 15 hashes');

  // Select leaf 5: path 0:5 → 1:2 → 2:1 → 3:0, siblings 0:4, 1:3, 2:0.
  await page.click('[data-mk-tree] [data-leaf="5"]');
  await page.waitForFunction(() => document.querySelector('[data-mk-tree] [data-leaf="5"]')?.getAttribute('aria-pressed') === 'true', null, T);
  assert.deepEqual(await keysWith(page, 'mk-is-path'), ['0:5', '1:2', '2:1', '3:0']);
  assert.deepEqual(await keysWith(page, 'mk-is-sibling'), ['0:4', '1:3', '2:0']);
  assert.deepEqual(await keysWith(page, 'mk-is-root'), ['3:0']);
  const proof = JSON.parse(await page.textContent('#mk-proof-json'));
  assert.equal(proof.leafIndex, 5);
  assert.equal(proof.treeSize, 8);
  assert.deepEqual(
    proof.proof.map((p) => p.position),
    ['left', 'right', 'left'],
  );
  assert.equal(proof.root, await page.getAttribute('[data-mk-tree] [data-node="3:0"]', 'data-hex'));
  assert.equal(proof.root, (await page.textContent('[data-mk-root-hex]')).trim());
  checks.push('leaf 5 selected: path/sibling/root classes + proof JSON');

  // Keyboard: ArrowLeft + Enter selects leaf 4 and keeps focus on it.
  await page.focus('[data-mk-tree] [data-leaf="5"]');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-mk-tree] [data-leaf="4"]')?.getAttribute('aria-pressed') === 'true', null, T);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-leaf')), '4');
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-node')), '0:4');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-mk-tree] [data-leaf="5"]')?.getAttribute('aria-pressed') === 'true', null, T);
  assert.equal(await page.locator('[data-mk-tree] [tabindex="0"]').count(), 1, 'one roving tab stop');
  checks.push('keyboard: arrows + Enter select, single tab stop');

  // Independent verifier: the generated proof passes.
  await page.click('[data-mk-send]');
  await page.waitForFunction(() => {
    try {
      return JSON.parse(document.querySelector('#mk-verifier-input').value).leafIndex === 5;
    } catch {
      return false;
    }
  }, null, T);
  await expectResult(page, 'pass');
  assert.equal(await page.locator('[data-mk-steps] li').count(), 4);
  checks.push('verifier PASS on generated proof (4 steps)');

  // A modified sibling hash is detected.
  const tampered = JSON.parse(await page.inputValue('#mk-verifier-input'));
  tampered.proof[1].hash = flipFirstHex(tampered.proof[1].hash);
  await page.fill('#mk-verifier-input', JSON.stringify(tampered, null, 2));
  await page.click('[data-mk-verify]');
  await expectResult(page, 'fail');
  checks.push('modified sibling hash → TAMPER DETECTED');

  // Same hashes replayed for another index: root matches, sides do not.
  const replay = { ...proof, leafIndex: 4 };
  await page.fill('#mk-verifier-input', JSON.stringify(replay));
  await page.click('[data-mk-verify]');
  await expectResult(page, 'fail');
  checks.push('replayed index → TAMPER DETECTED');

  await page.fill('#mk-verifier-input', '{"leaf": 1}');
  await page.press('#mk-verifier-input', 'Control+Enter');
  await expectResult(page, 'invalid');
  checks.push('malformed proof → INVALID (Ctrl+Enter)');

  // Tamper lab: seal, edit leaf 5, crimson path to the root.
  await page.click('[data-mk-seal]');
  await page.waitForFunction(() => document.querySelector('[data-mk-tamper-status]')?.getAttribute('data-state') === 'clean', null, T);
  assert.equal((await keysWith(page, 'mk-is-unchanged')).length, 15);
  await page.fill('#mk-leaf-5', 'build#2041 step=attest provenance=edited');
  await page.waitForFunction(() => document.querySelectorAll('[data-mk-tree] [data-node].mk-is-changed').length === 4, null, T);
  assert.deepEqual(await keysWith(page, 'mk-is-changed'), ['0:5', '1:2', '2:1', '3:0']);
  assert.equal((await keysWith(page, 'mk-is-unchanged')).length, 11);
  assert.equal(await page.getAttribute('[data-mk-tamper-status]', 'data-state'), 'tampered');
  assert.ok((await page.getAttribute('#mk-leaf-5', 'class')).includes('mk-leaf-changed'));
  assert.equal(await page.locator('[data-mk-tree] [data-leaf="5"].mk-is-changed').count(), 1);
  checks.push('tamper leaf 5 → 4 crimson hashes to the root, 11 unchanged');

  await page.click('[data-mk-restore]');
  await page.waitForFunction(() => document.querySelector('[data-mk-tamper-status]')?.getAttribute('data-state') === 'clean', null, T);
  assert.equal((await keysWith(page, 'mk-is-changed')).length, 0);
  checks.push('restore baseline');

  // Add and remove a leaf.
  await page.click('[data-mk-add]');
  await page.waitForFunction(() => document.querySelectorAll('[data-mk-tree] [data-leaf]').length === 9, null, T);
  assert.equal(await page.getAttribute('[data-mk-tamper-status]', 'data-state'), 'shape');
  await page.click('[data-mk-remove="8"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-mk-tree] [data-leaf]').length === 8, null, T);
  checks.push('add/remove leaf');

  // Domain separation changes every hash.
  const before = (await page.textContent('[data-mk-root-hex]')).trim();
  await page.click('#mk-domain-sep');
  await page.waitForFunction((b) => document.querySelector('[data-mk-root-hex]')?.textContent?.trim() !== b, before, T);
  await page.click('#mk-domain-sep');
  await page.waitForFunction((b) => document.querySelector('[data-mk-root-hex]')?.textContent?.trim() === b, before, T);
  checks.push('RFC 6962 toggle changes the root');

  // Copy: works or fails gracefully (headless clipboard), always with visible feedback.
  await page.click('[data-mk-copy-root]');
  await page.waitForFunction(() => !!document.querySelector('[data-mk-tree-feedback]')?.getAttribute('data-state'), null, T);
  await page.focus('[data-mk-tree] [data-node="3:0"]');
  await page.keyboard.press('Enter');
  checks.push('copy feedback');

  return checks;
}
