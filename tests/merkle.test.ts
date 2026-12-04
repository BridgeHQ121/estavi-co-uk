import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import {
  sha256,
  utf8,
  toHex,
  fromHex,
  hashLeaf,
  hashNode,
  buildTree,
  generateProof,
  verifyProof,
  parseProof,
  proofPath,
  diffTrees,
  maxProofLength,
  type HashScheme,
  type OddPolicy,
  type InclusionProof,
} from '../src/lib/engines/merkle.ts';

const nodeSha = (...parts: Uint8Array[]) => {
  const h = createHash('sha256');
  for (const p of parts) h.update(p);
  return new Uint8Array(h.digest());
};

/** Independent RFC 6962 §2.1 Merkle Tree Hash, written straight from the spec with node:crypto. */
function rfcMTH(leaves: string[]): string {
  const mth = (d: string[]): Uint8Array => {
    if (d.length === 1) return nodeSha(Uint8Array.of(0), Buffer.from(d[0], 'utf8'));
    let k = 1;
    while (k * 2 < d.length) k *= 2;
    return nodeSha(Uint8Array.of(1), mth(d.slice(0, k)), mth(d.slice(k)));
  };
  return Buffer.from(mth(leaves)).toString('hex');
}

const leavesOf = (n: number) => Array.from({ length: n }, (_, i) => `ledger:tx-${1040 + i} | settlement=OK`);

test('SHA-256 known vectors and parity with node:crypto', async () => {
  assert.equal(toHex(await sha256(utf8(''))), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(toHex(await sha256(utf8('abc'))), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(toHex(await hashLeaf('')), '6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d');
  for (let i = 0; i < 20; i++) {
    const bytes = new Uint8Array(randomBytes(i * 7));
    assert.equal(toHex(await sha256(bytes)), Buffer.from(nodeSha(bytes)).toString('hex'));
  }
  const s = 'audit: ریشه — 検証 😀';
  assert.equal(toHex(await hashLeaf(s, 'plain')), Buffer.from(nodeSha(Buffer.from(s, 'utf8'))).toString('hex'));
});

test('hex helpers round-trip', () => {
  const bytes = new Uint8Array(randomBytes(32));
  assert.deepEqual(fromHex(toHex(bytes)), bytes);
  assert.throws(() => fromHex('abc'));
  assert.throws(() => fromHex('zz'));
});

test('domain separation: leaf = H(0x00‖d), node = H(0x01‖l‖r), and they differ from plain hashing', async () => {
  const d = 'ledger:tx-1041 | settlement=OK';
  assert.equal(toHex(await hashLeaf(d, 'rfc6962')), Buffer.from(nodeSha(Uint8Array.of(0), Buffer.from(d))).toString('hex'));
  const l = await hashLeaf('a');
  const r = await hashLeaf('b');
  assert.equal(toHex(await hashNode(l, r, 'rfc6962')), Buffer.from(nodeSha(Uint8Array.of(1), l, r)).toString('hex'));
  assert.notEqual(toHex(await hashLeaf(d, 'rfc6962')), toHex(await hashLeaf(d, 'plain')));
  assert.notEqual(toHex(await hashNode(l, r, 'rfc6962')), toHex(await hashNode(l, r, 'plain')));
});

test('rfc6962 + promote reproduces the RFC 6962 Merkle Tree Hash for 1–16 leaves (odd sizes included)', async () => {
  for (let n = 1; n <= 16; n++) {
    const leaves = leavesOf(n);
    const tree = await buildTree(leaves, { scheme: 'rfc6962', odd: 'promote' });
    assert.equal(tree.root.hex, rfcMTH(leaves), `n=${n}`);
    assert.equal(tree.levels[0].length, n);
  }
});

test('a valid inclusion proof verifies for every leaf, every size, scheme and odd policy', async () => {
  for (const scheme of ['rfc6962', 'plain'] as HashScheme[]) {
    for (const odd of ['promote', 'duplicate'] as OddPolicy[]) {
      for (let n = 1; n <= 16; n++) {
        const tree = await buildTree(leavesOf(n), { scheme, odd });
        for (let i = 0; i < n; i++) {
          const proof = generateProof(tree, i);
          if (odd === 'promote') assert.ok(proof.proof.length <= maxProofLength(n));
          const res = await verifyProof(proof);
          assert.equal(res.ok, true, `${scheme}/${odd} n=${n} i=${i}: ${res.error}`);
          assert.equal(res.computedRoot, tree.root.hex);
          assert.equal(res.steps.length, proof.proof.length + 1);
          // Round-trip through JSON (the UI's editable format).
          const parsed = parseProof(JSON.stringify(proof));
          assert.equal(parsed.ok, true);
          if (parsed.ok) assert.equal((await verifyProof(parsed.proof)).ok, true);
        }
      }
    }
  }
});

test('verification rejects a modified leaf, a swapped sibling, a flipped side, a wrong root and a wrong index', async () => {
  const tree = await buildTree(leavesOf(7));
  const base = generateProof(tree, 2);

  const modifiedLeaf: InclusionProof = { ...base, leaf: base.leaf.replace('OK', 'FAILED') };
  assert.deepEqual([(await verifyProof(modifiedLeaf)).ok, (await verifyProof(modifiedLeaf)).error], [false, 'root-mismatch']);

  const otherSibling = generateProof(tree, 5).proof[0].hash;
  const swapped: InclusionProof = { ...base, proof: base.proof.map((s, i) => (i === 0 ? { ...s, hash: otherSibling } : s)) };
  assert.equal((await verifyProof(swapped)).ok, false);

  const flipped: InclusionProof = { ...base, proof: base.proof.map((s, i) => (i === 1 ? { ...s, position: s.position === 'left' ? 'right' : 'left' } : s)) };
  assert.equal((await verifyProof(flipped)).ok, false);

  const reordered: InclusionProof = { ...base, proof: [...base.proof].reverse() };
  assert.equal((await verifyProof(reordered)).ok, false);

  const wrongRoot: InclusionProof = { ...base, root: (await buildTree(leavesOf(8))).root.hex };
  assert.equal((await verifyProof(wrongRoot)).error, 'root-mismatch');

  const wrongIndex: InclusionProof = { ...base, leafIndex: 3 };
  assert.equal((await verifyProof(wrongIndex)).error, 'position-mismatch');

  const dropped: InclusionProof = { ...base, proof: base.proof.slice(1) };
  assert.equal((await verifyProof(dropped)).ok, false);
});

test('legacy duplicate policy lets two different leaf lists share a root; promote does not', async () => {
  const three = ['a', 'b', 'c'];
  const four = ['a', 'b', 'c', 'c'];
  const dup3 = await buildTree(three, { scheme: 'rfc6962', odd: 'duplicate' });
  const dup4 = await buildTree(four, { scheme: 'rfc6962', odd: 'duplicate' });
  assert.equal(dup3.root.hex, dup4.root.hex);
  const pro3 = await buildTree(three, { scheme: 'rfc6962', odd: 'promote' });
  const pro4 = await buildTree(four, { scheme: 'rfc6962', odd: 'promote' });
  assert.notEqual(pro3.root.hex, pro4.root.hex);
});

test('parseProof never throws and rejects malformed input', () => {
  const good = { leaf: 'x', leafIndex: 0, treeSize: 2, root: 'a'.repeat(64), proof: [{ hash: 'b'.repeat(64), position: 'right' }] };
  assert.equal(parseProof(JSON.stringify(good)).ok, true);
  const cases: Array<[string, string]> = [
    ['{', 'invalid-json'],
    ['[]', 'not-object'],
    ['null', 'not-object'],
    [JSON.stringify({ ...good, leaf: 5 }), 'invalid-leaf'],
    [JSON.stringify({ ...good, root: 'xyz' }), 'invalid-root'],
    [JSON.stringify({ ...good, proof: 'nope' }), 'invalid-steps'],
    [JSON.stringify({ ...good, proof: [{ hash: '00', position: 'right' }] }), 'invalid-step-hash'],
    [JSON.stringify({ ...good, proof: [{ hash: 'b'.repeat(64), position: 'up' }] }), 'invalid-step-position'],
    [JSON.stringify({ ...good, leafIndex: 2 }), 'invalid-index'],
    [JSON.stringify({ ...good, leafIndex: -1 }), 'invalid-index'],
    [JSON.stringify({ ...good, scheme: 'md5' }), 'invalid-scheme'],
    ['x'.repeat(140_000), 'invalid-json'],
    [JSON.stringify({ ...good, leaf: 'a'.repeat(20_000) }), 'invalid-leaf'],
  ];
  for (const [json, error] of cases) {
    const r = parseProof(json);
    assert.equal(r.ok, false, json);
    if (!r.ok) assert.equal(r.error, error, json);
  }
});

test('tamper diff marks exactly the path from the edited leaf to the root', async () => {
  const leaves = leavesOf(8);
  const before = await buildTree(leaves);
  const edited = [...leaves];
  edited[2] = 'ledger:tx-1042 | settlement=REVERSED';
  const after = await buildTree(edited);
  const changed = diffTrees(before, after);
  assert.deepEqual([...(changed ?? [])].sort(), ['0:2', '1:1', '2:0', '3:0']);
  assert.deepEqual(proofPath(before, 2).path, [
    [0, 2],
    [1, 1],
    [2, 0],
    [3, 0],
  ]);
  assert.deepEqual(proofPath(before, 2).siblings, [
    [0, 3],
    [1, 0],
    [2, 1],
  ]);
  assert.equal(diffTrees(before, await buildTree(leavesOf(9))), null);
});

test('buildTree rejects an empty leaf list', async () => {
  await assert.rejects(() => buildTree([]));
});
