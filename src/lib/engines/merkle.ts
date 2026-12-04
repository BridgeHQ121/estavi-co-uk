/**
 * Merkle tree engine — real SHA-256 via the Web Crypto API (`crypto.subtle`).
 *
 * Runs unchanged in browsers (secure contexts) and in Node.js ≥ 20, where
 * `globalThis.crypto.subtle` is the same standard API. No hand-written hash code.
 *
 * Hash schemes
 *  - `rfc6962`: domain-separated hashing as in RFC 6962 / RFC 9162 (Certificate
 *    Transparency): leaf = H(0x00 ‖ data), node = H(0x01 ‖ left ‖ right).
 *    A leaf hash can never be confused with an internal node hash, which blocks
 *    second-preimage tricks where an attacker presents an internal node as a leaf.
 *  - `plain`: naïve H(data) / H(left ‖ right), kept for teaching the difference.
 *
 * Odd node policies
 *  - `promote`: a lone node at the end of a level moves up unchanged. Pairing left to
 *    right and promoting the lone node produces exactly the RFC 6962 tree shape.
 *  - `duplicate`: a lone node is paired with itself (legacy scheme). It lets two
 *    different leaf lists share one root (see CVE-2012-2459), so it is shown for study only.
 */

export type HashScheme = 'rfc6962' | 'plain';
export type OddPolicy = 'promote' | 'duplicate';
export type Bytes = Uint8Array<ArrayBuffer>;

export interface TreeOptions {
  scheme: HashScheme;
  odd: OddPolicy;
}

export const DEFAULT_TREE_OPTIONS: TreeOptions = Object.freeze({ scheme: 'rfc6962', odd: 'promote' });
export const MAX_LEAVES = 16;
export const MAX_PROOF_JSON_CHARS = 131_072;
export const MAX_LEAF_CHARS = 16_384;
export const LEAF_PREFIX = 0x00;
export const NODE_PREFIX = 0x01;

const encoder = new TextEncoder();

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error('Web Crypto API (crypto.subtle) is unavailable. Open this page over HTTPS or on localhost.');
  }
  return c.subtle;
}

export function utf8(text: string): Bytes {
  return encoder.encode(text) as Bytes;
}

export function concatBytes(...parts: readonly Uint8Array[]): Bytes {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

export async function sha256(bytes: Bytes): Promise<Bytes> {
  const digest = await subtle().digest('SHA-256', bytes);
  return new Uint8Array(digest);
}

const HEX = '0123456789abcdef';

export function toHex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += HEX[b >> 4] + HEX[b & 15];
  return s;
}

export function isHex64(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value);
}

export function fromHex(hex: string): Bytes {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(hex)) throw new TypeError('Invalid hex string');
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function shortHex(hex: string, head = 6, tail = 4): string {
  return hex.length <= head + tail + 1 ? hex : `${hex.slice(0, head)}…${hex.slice(-tail)}`;
}

export async function hashLeaf(data: string, scheme: HashScheme = 'rfc6962'): Promise<Bytes> {
  const body = utf8(data);
  return sha256(scheme === 'rfc6962' ? concatBytes(Uint8Array.of(LEAF_PREFIX), body) : body);
}

export async function hashNode(left: Uint8Array, right: Uint8Array, scheme: HashScheme = 'rfc6962'): Promise<Bytes> {
  return sha256(scheme === 'rfc6962' ? concatBytes(Uint8Array.of(NODE_PREFIX), left, right) : concatBytes(left, right));
}

export interface TreeNode {
  /** 0 = leaves; increases towards the root. */
  level: number;
  index: number;
  hash: Bytes;
  hex: string;
  /** Indices of children in level - 1 (empty for leaves). */
  children: number[];
  /** Node moved up unchanged because it had no sibling (promote policy). */
  promoted: boolean;
  /** Node hashed with a copy of itself (duplicate policy). */
  duplicated: boolean;
  /** Leaf range covered by this node: [start, end). */
  span: [number, number];
}

export interface MerkleTree {
  leaves: string[];
  options: TreeOptions;
  levels: TreeNode[][];
  root: TreeNode;
}

export async function buildTree(leaves: readonly string[], options: TreeOptions = DEFAULT_TREE_OPTIONS): Promise<MerkleTree> {
  if (leaves.length === 0) throw new RangeError('A Merkle tree needs at least one leaf.');
  const { scheme, odd } = options;
  const leafHashes = await Promise.all(leaves.map((d) => hashLeaf(d, scheme)));
  const levels: TreeNode[][] = [
    leafHashes.map((hash, i) => ({
      level: 0,
      index: i,
      hash,
      hex: toHex(hash),
      children: [],
      promoted: false,
      duplicated: false,
      span: [i, i + 1] as [number, number],
    })),
  ];
  let level = 0;
  while (levels[level].length > 1) {
    const current = levels[level];
    const next: TreeNode[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const left = current[i];
      const right = current[i + 1];
      const index = next.length;
      if (right) {
        const hash = await hashNode(left.hash, right.hash, scheme);
        next.push({ level: level + 1, index, hash, hex: toHex(hash), children: [i, i + 1], promoted: false, duplicated: false, span: [left.span[0], right.span[1]] });
      } else if (odd === 'promote') {
        next.push({ level: level + 1, index, hash: left.hash, hex: left.hex, children: [i], promoted: true, duplicated: false, span: [left.span[0], left.span[1]] });
      } else {
        const hash = await hashNode(left.hash, left.hash, scheme);
        next.push({ level: level + 1, index, hash, hex: toHex(hash), children: [i], promoted: false, duplicated: true, span: [left.span[0], left.span[1]] });
      }
    }
    levels.push(next);
    level += 1;
  }
  return { leaves: [...leaves], options: { scheme, odd }, levels, root: levels[levels.length - 1][0] };
}

export type Position = 'left' | 'right';

export interface ProofStep {
  hash: string;
  /** Side on which the sibling hash sits when combined with the running hash. */
  position: Position;
}

export interface InclusionProof {
  scheme: HashScheme;
  odd: OddPolicy;
  leaf: string;
  leafIndex: number;
  treeSize: number;
  root: string;
  proof: ProofStep[];
}

export interface ProofPath {
  /** [level, index] of each node on the path from the leaf to the root. */
  path: Array<[number, number]>;
  /** [level, index] of each sibling used by the proof. */
  siblings: Array<[number, number]>;
}

export function proofPath(tree: MerkleTree, leafIndex: number): ProofPath {
  assertLeafIndex(tree, leafIndex);
  const path: Array<[number, number]> = [];
  const siblings: Array<[number, number]> = [];
  let idx = leafIndex;
  for (let level = 0; level < tree.levels.length; level++) {
    path.push([level, idx]);
    if (level === tree.levels.length - 1) break;
    const sib = idx % 2 === 1 ? idx - 1 : idx + 1;
    if (sib < tree.levels[level].length) siblings.push([level, sib]);
    idx = Math.floor(idx / 2);
  }
  return { path, siblings };
}

function assertLeafIndex(tree: MerkleTree, leafIndex: number): void {
  if (!Number.isInteger(leafIndex) || leafIndex < 0 || leafIndex >= tree.leaves.length) {
    throw new RangeError(`Leaf index ${leafIndex} is outside 0..${tree.leaves.length - 1}`);
  }
}

/** Sibling sides implied by (leafIndex, treeSize) for the given odd-node policy. */
export function expectedPositions(leafIndex: number, treeSize: number, odd: OddPolicy): Position[] {
  const out: Position[] = [];
  let idx = leafIndex;
  let size = treeSize;
  while (size > 1) {
    const isRight = idx % 2 === 1;
    if (isRight) out.push('left');
    else if (idx + 1 < size) out.push('right');
    else if (odd === 'duplicate') out.push('right');
    idx = Math.floor(idx / 2);
    size = Math.ceil(size / 2);
  }
  return out;
}

export function generateProof(tree: MerkleTree, leafIndex: number): InclusionProof {
  assertLeafIndex(tree, leafIndex);
  const steps: ProofStep[] = [];
  let idx = leafIndex;
  for (let level = 0; level < tree.levels.length - 1; level++) {
    const nodes = tree.levels[level];
    const isRight = idx % 2 === 1;
    const sib = isRight ? idx - 1 : idx + 1;
    if (sib < nodes.length) {
      steps.push({ hash: nodes[sib].hex, position: isRight ? 'left' : 'right' });
    } else if (tree.options.odd === 'duplicate') {
      steps.push({ hash: nodes[idx].hex, position: 'right' });
    }
    idx = Math.floor(idx / 2);
  }
  return {
    scheme: tree.options.scheme,
    odd: tree.options.odd,
    leaf: tree.leaves[leafIndex],
    leafIndex,
    treeSize: tree.leaves.length,
    root: tree.root.hex,
    proof: steps,
  };
}

export type ProofError =
  | 'invalid-json'
  | 'not-object'
  | 'invalid-leaf'
  | 'invalid-root'
  | 'invalid-scheme'
  | 'invalid-steps'
  | 'invalid-step-hash'
  | 'invalid-step-position'
  | 'invalid-index'
  | 'position-mismatch'
  | 'root-mismatch';

export interface VerifyStep {
  kind: 'leaf' | 'node';
  /** Sibling hash (node steps only). */
  sibling?: string;
  position?: Position;
  input: string;
  output: string;
}

export interface VerifyResult {
  ok: boolean;
  error?: ProofError;
  computedRoot?: string;
  expectedRoot?: string;
  steps: VerifyStep[];
}

export type ParseResult = { ok: true; proof: InclusionProof } | { ok: false; error: ProofError };

/** Parse and validate untrusted proof JSON. Never throws. */
export function parseProof(json: string): ParseResult {
  if (typeof json !== 'string' || json.length > MAX_PROOF_JSON_CHARS) {
    return { ok: false, error: 'invalid-json' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: 'invalid-json' };
  }
  return validateProof(raw);
}

export function validateProof(raw: unknown): ParseResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'not-object' };
  const r = raw as Record<string, unknown>;
  if (typeof r.leaf !== 'string' || r.leaf.length > MAX_LEAF_CHARS) return { ok: false, error: 'invalid-leaf' };
  if (!isHex64(r.root)) return { ok: false, error: 'invalid-root' };
  const scheme = r.scheme ?? 'rfc6962';
  if (scheme !== 'rfc6962' && scheme !== 'plain') return { ok: false, error: 'invalid-scheme' };
  const odd = r.odd ?? 'promote';
  if (odd !== 'promote' && odd !== 'duplicate') return { ok: false, error: 'invalid-scheme' };
  if (!Array.isArray(r.proof) || r.proof.length > 64) return { ok: false, error: 'invalid-steps' };
  const steps: ProofStep[] = [];
  for (const s of r.proof) {
    if (!s || typeof s !== 'object') return { ok: false, error: 'invalid-steps' };
    const step = s as Record<string, unknown>;
    if (!isHex64(step.hash)) return { ok: false, error: 'invalid-step-hash' };
    if (step.position !== 'left' && step.position !== 'right') return { ok: false, error: 'invalid-step-position' };
    steps.push({ hash: step.hash.toLowerCase(), position: step.position });
  }
  const leafIndex = r.leafIndex ?? 0;
  const treeSize = r.treeSize ?? 1;
  if (!Number.isInteger(leafIndex) || !Number.isInteger(treeSize) || (leafIndex as number) < 0 || (treeSize as number) < 1 || (leafIndex as number) >= (treeSize as number) || (treeSize as number) > 2 ** 32) {
    return { ok: false, error: 'invalid-index' };
  }
  return {
    ok: true,
    proof: {
      scheme,
      odd,
      leaf: r.leaf,
      leafIndex: leafIndex as number,
      treeSize: treeSize as number,
      root: r.root.toLowerCase(),
      proof: steps,
    },
  };
}

/**
 * Independent verifier: recomputes the root from the claimed leaf and the sibling
 * hashes only. It never looks at a tree. Sibling sides must also match the sides
 * implied by (leafIndex, treeSize), so editing the index or swapping a side fails.
 */
export async function verifyProof(proof: InclusionProof): Promise<VerifyResult> {
  const steps: VerifyStep[] = [];
  let current = await hashLeaf(proof.leaf, proof.scheme);
  steps.push({ kind: 'leaf', input: proof.leaf, output: toHex(current) });
  for (const step of proof.proof) {
    const sibling = fromHex(step.hash);
    const next = step.position === 'left' ? await hashNode(sibling, current, proof.scheme) : await hashNode(current, sibling, proof.scheme);
    steps.push({ kind: 'node', sibling: step.hash, position: step.position, input: toHex(current), output: toHex(next) });
    current = next;
  }
  const computedRoot = toHex(current);
  const expectedRoot = proof.root.toLowerCase();
  const expected = expectedPositions(proof.leafIndex, proof.treeSize, proof.odd);
  const sidesOk = expected.length === proof.proof.length && expected.every((p, i) => p === proof.proof[i].position);
  if (computedRoot !== expectedRoot) return { ok: false, error: 'root-mismatch', computedRoot, expectedRoot, steps };
  if (!sidesOk) return { ok: false, error: 'position-mismatch', computedRoot, expectedRoot, steps };
  return { ok: true, computedRoot, expectedRoot, steps };
}

/** Keys "level:index" of nodes whose hash differs between two trees of the same shape. */
export function diffTrees(before: MerkleTree, after: MerkleTree): Set<string> | null {
  if (before.levels.length !== after.levels.length) return null;
  const changed = new Set<string>();
  for (let l = 0; l < before.levels.length; l++) {
    if (before.levels[l].length !== after.levels[l].length) return null;
    for (let i = 0; i < before.levels[l].length; i++) {
      if (before.levels[l][i].hex !== after.levels[l][i].hex) changed.add(`${l}:${i}`);
    }
  }
  return changed;
}

/** Proof length for N leaves under the promote policy: ⌈log2 N⌉ hashes at most. */
export function maxProofLength(n: number): number {
  return n <= 1 ? 0 : Math.ceil(Math.log2(n));
}
