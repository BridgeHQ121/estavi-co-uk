import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, tokenTax, detokenize, estimateCost, countWords, PROFILES, DAYS_PER_MONTH, type Profile } from '../src/lib/engines/tokenizer.ts';
import { SUPPORT_PROMPT, SPEC_EN, SPEC_FA, CONTRACT_EN, CONTRACT_AR, CODE_EN, CODE_ZH } from '../src/lib/presets.ts';
import { LANGS } from '../src/lib/locales.ts';

const MIXED = 'Merkle proof: ریشهٔ درخت 0x1f — 検証です OK 中文 😀👍🏽 can’t stop\n\tindent  x=12345;';

test('empty input gives zero everything', () => {
  for (const p of PROFILES) {
    const r = tokenize('', p);
    assert.equal(r.tokenCount, 0);
    assert.equal(r.chars, 0);
    assert.equal(r.words, 0);
    assert.equal(r.bytes, 0);
    assert.equal(r.charsPerToken, 0);
    assert.equal(r.inflation, 0);
  }
});

test('deterministic: same input and profile give identical tokens', () => {
  for (const p of PROFILES) {
    assert.deepEqual(tokenize(MIXED, p), tokenize(MIXED, p));
    assert.deepEqual(tokenize(SPEC_FA, p), tokenize(SPEC_FA, p));
  }
});

test('lossless: non-continuation tokens rebuild the input exactly', () => {
  const samples = [MIXED, SPEC_EN, SPEC_FA, CONTRACT_AR, CODE_EN, CODE_ZH, ...Object.values(SUPPORT_PROMPT)];
  for (const p of PROFILES) for (const s of samples) assert.equal(detokenize(tokenize(s, p).tokens), s);
});

test('UTF-8 byte accounting is exact and token bytes sum to the total', () => {
  assert.equal(tokenize('a').bytes, 1);
  assert.equal(tokenize('é').bytes, 2);
  assert.equal(tokenize('ف').bytes, 2);
  assert.equal(tokenize('中').bytes, 3);
  assert.equal(tokenize('😀').bytes, 4);
  assert.equal(tokenize('‌').bytes, 3);
  for (const p of PROFILES) {
    const r = tokenize(MIXED, p);
    assert.equal(r.bytes, new TextEncoder().encode(MIXED).length);
    assert.equal(
      r.tokens.reduce((n, t) => n + t.bytes, 0),
      r.bytes,
      `byte sum mismatch for ${p}`,
    );
  }
});

test('counts characters as code points and words with Intl.Segmenter', () => {
  const r = tokenize('héllo wörld 😀');
  assert.equal(r.chars, 13);
  assert.equal(r.words, 2);
  assert.ok(countWords('你好世界') >= 1);
  assert.equal(countWords('   '), 0);
});

test('English prose lands near 4–5.5 characters per token', () => {
  for (const p of PROFILES) {
    const cpt = tokenize(SPEC_EN, p).charsPerToken;
    assert.ok(cpt > 3.8 && cpt < 5.8, `${p}: ${cpt}`);
  }
});

test('every other language costs more tokens than English on the same message', () => {
  for (const p of PROFILES) {
    for (const lang of LANGS) {
      if (lang === 'en') continue;
      const tax = tokenTax(SUPPORT_PROMPT.en, SUPPORT_PROMPT[lang], p);
      assert.ok(tax > 1, `${p}/${lang}: ${tax}`);
    }
  }
});

test('Persian and Arabic inflation is large in cl100k and much smaller in o200k', () => {
  const faCl = tokenTax(SPEC_EN, SPEC_FA, 'cl100k');
  const faO = tokenTax(SPEC_EN, SPEC_FA, 'o200k');
  const arCl = tokenTax(CONTRACT_EN, CONTRACT_AR, 'cl100k');
  const arO = tokenTax(CONTRACT_EN, CONTRACT_AR, 'o200k');
  assert.ok(faCl >= 2.5 && faCl <= 4.5, `fa cl100k ${faCl}`);
  assert.ok(arCl >= 2.0 && arCl <= 3.8, `ar cl100k ${arCl}`);
  assert.ok(faO >= 1.2 && faO <= 2.2, `fa o200k ${faO}`);
  assert.ok(arO >= 1.1 && arO <= 2.0, `ar o200k ${arO}`);
  assert.ok(faCl > faO && arCl > arO);
  // Persian-only letters make Persian costlier than Arabic in cl100k.
  assert.ok(tokenTax(SUPPORT_PROMPT.en, SUPPORT_PROMPT.fa, 'cl100k') > tokenTax(SUPPORT_PROMPT.en, SUPPORT_PROMPT.ar, 'cl100k'));
});

test('CJK inflation: higher under cl100k than o200k; Latin languages stay moderate', () => {
  for (const lang of ['zh', 'ja'] as const) {
    const cl = tokenTax(SUPPORT_PROMPT.en, SUPPORT_PROMPT[lang], 'cl100k');
    const o = tokenTax(SUPPORT_PROMPT.en, SUPPORT_PROMPT[lang], 'o200k');
    assert.ok(cl > o, `${lang}: ${cl} vs ${o}`);
    assert.ok(cl >= 1.3 && cl <= 3, `${lang} cl100k ${cl}`);
  }
  for (const lang of ['es', 'pt', 'fr', 'de'] as const) {
    const o = tokenTax(SUPPORT_PROMPT.en, SUPPORT_PROMPT[lang], 'o200k');
    assert.ok(o >= 1 && o <= 1.6, `${lang} o200k ${o}`);
  }
  // Turkish (agglutinative, rare letters ı ş ğ) costs more than Spanish in cl100k.
  assert.ok(tokenTax(SUPPORT_PROMPT.en, SUPPORT_PROMPT.tr, 'cl100k') > tokenTax(SUPPORT_PROMPT.en, SUPPORT_PROMPT.es, 'cl100k'));
});

test('inflation factor compares against English prose density', () => {
  const en = tokenize(SUPPORT_PROMPT.en, 'cl100k').inflation;
  const fa = tokenize(SUPPORT_PROMPT.fa, 'cl100k').inflation;
  assert.ok(en > 0.6 && en < 1.2, `en ${en}`);
  assert.ok(fa > 2, `fa ${fa}`);
});

test('ZWNJ (U+200C) is its own token in cl100k and merged in o200k / spm', () => {
  const word = 'می‌شود';
  const cl = tokenize(word, 'cl100k').tokens;
  assert.ok(cl.some((t) => t.script === 'zwnj' && t.text === '‌'));
  for (const p of ['o200k', 'spm'] as Profile[]) {
    const toks = tokenize(word, p).tokens;
    assert.ok(!toks.some((t) => t.text === '‌'), p);
    assert.equal(detokenize(toks), word);
  }
});

test('digits: BPE groups up to three, SentencePiece splits one per digit', () => {
  assert.deepEqual(tokenize('1234567', 'o200k').tokens.map((t) => t.text), ['123', '456', '7']);
  assert.deepEqual(tokenize('1234567', 'cl100k').tokens.map((t) => t.text), ['123', '456', '7']);
  assert.equal(tokenize('1234567', 'spm').tokenCount, 7);
});

test('rare Han characters fall back to byte pieces in cl100k', () => {
  const toks = tokenize('鬱', 'cl100k').tokens;
  assert.equal(toks.length, 2);
  assert.equal(toks[1].cont, true);
  assert.equal(toks[0].bytes + toks[1].bytes, 3);
  assert.equal(tokenize('鬱', 'o200k').tokenCount, 1);
});

test('scripts are labelled', () => {
  const scripts = new Set(tokenize(MIXED, 'cl100k').tokens.map((t) => t.script));
  for (const s of ['latin', 'arabic', 'han', 'kana', 'digit', 'punct', 'emoji', 'newline']) assert.ok(scripts.has(s as never), s);
});

test('cost math: cache blend, output, monthly and annual totals', () => {
  const c = estimateCost({ input: 2, cached: 0.5, output: 8 }, { inputTokens: 1000, outputTokens: 500, requestsPerDay: 100, cacheHit: 0.5 });
  assert.ok(Math.abs(c.inputPerRequest - 0.00125) < 1e-12);
  assert.ok(Math.abs(c.outputPerRequest - 0.004) < 1e-12);
  assert.ok(Math.abs(c.perRequest - 0.00525) < 1e-12);
  assert.ok(Math.abs(c.daily - 0.525) < 1e-9);
  assert.ok(Math.abs(c.monthly - 0.525 * DAYS_PER_MONTH) < 1e-9);
  assert.ok(Math.abs(c.annual - 191.625) < 1e-9);
});

test('cost math: missing cached rate falls back to the input rate; inputs are clamped', () => {
  const a = estimateCost({ input: 3, cached: null, output: 15 }, { inputTokens: 2000, outputTokens: 0, requestsPerDay: 10, cacheHit: 0.9 });
  assert.ok(Math.abs(a.inputPerRequest - 0.006) < 1e-12);
  const b = estimateCost({ input: 3, cached: 0.3, output: 15 }, { inputTokens: -5, outputTokens: -5, requestsPerDay: -1, cacheHit: 7 });
  assert.equal(b.perRequest, 0);
  assert.equal(b.annual, 0);
});

test('large Kana input tokenizes losslessly in linear time', () => {
  const ja20k = 'あいうえおかきくけこですますした'.repeat(1250);
  const t0 = performance.now();
  const res = tokenize(ja20k, 'cl100k');
  const elapsed = performance.now() - t0;
  assert.equal(detokenize(res.tokens), ja20k);
  assert.ok(res.tokenCount > 5000);
  assert.ok(elapsed < 250, `Expected linear-time Kana tokenization (<250ms), took ${elapsed.toFixed(1)}ms`);
});
