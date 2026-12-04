import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Value,
  MLP,
  ACTIVATIONS,
  DATASETS,
  makeDataset,
  mseLoss,
  lossValue,
  trainStep,
  accuracy,
  neuronGraph,
  neuronStep,
  neuronGradCheck,
  numericGradient,
  type Activation,
} from '../src/lib/engines/autograd.ts';

const TOL = 1e-5;

function check(name: string, build: (a: Value, b: Value) => Value, xs: [number, number]) {
  const a = new Value(xs[0]);
  const b = new Value(xs[1]);
  const out = build(a, b);
  out.backward();
  const f = ([x, y]: number[]) => build(new Value(x), new Value(y)).data;
  const [na, nb] = numericGradient(f, xs);
  assert.ok(Math.abs(a.grad - na) < TOL, `${name} d/da: ${a.grad} vs ${na}`);
  assert.ok(Math.abs(b.grad - nb) < TOL, `${name} d/db: ${b.grad} vs ${nb}`);
}

test('every operation agrees with central finite differences', () => {
  const points: Array<[number, number]> = [
    [0.7, -1.3],
    [-0.4, 2.1],
    [1.9, 0.35],
  ];
  for (const xs of points) {
    check('add', (a, b) => a.add(b), xs);
    check('mul', (a, b) => a.mul(b), xs);
    check('sub', (a, b) => a.sub(b), xs);
    check('neg', (a, b) => a.neg().mul(b), xs);
    check('pow3', (a, b) => a.pow(3).add(b.pow(2)), xs);
    check('div', (a, b) => a.div(b), xs);
    check('exp', (a, b) => a.mul(b).exp(), xs);
    check('tanh', (a, b) => a.mul(b).tanh(), xs);
    check('relu', (a, b) => a.add(b).relu().mul(a), xs);
    check('sigmoid', (a, b) => a.mul(b).sigmoid(), xs);
    check('composite', (a, b) => a.mul(b).add(a.pow(2)).tanh().mul(b.sigmoid()).sub(a.div(b.add(5))), xs);
  }
});

test('gradients accumulate when a node is used more than once', () => {
  const a = new Value(3);
  const out = a.add(a).mul(a); // 2a² → d/da = 4a
  out.backward();
  assert.equal(a.grad, 12);
});

test('backward() can be called repeatedly without stale gradients', () => {
  const a = new Value(2);
  const b = new Value(-3);
  const out = a.mul(b).add(b);
  out.backward();
  out.backward();
  assert.equal(a.grad, -3);
  assert.equal(b.grad, 3);
});

test('single neuron: analytic gradients match finite differences for every activation', () => {
  for (const act of ACTIVATIONS) {
    const gap = neuronGradCheck({ x1: 0.8, x2: -0.6, w1: 0.5, w2: -1.2, b: 0.15, act, target: 0.4 });
    assert.ok(gap < TOL, `${act}: ${gap}`);
  }
});

test('single neuron: chain rule values are consistent', () => {
  const g = neuronGraph({ x1: 2, x2: 0, w1: -3, w2: 1, b: 6.8813735870195432, act: 'tanh', target: 1 });
  // n ≈ 0.8814 → tanh ≈ 0.7071 (the classic micrograd example).
  assert.ok(Math.abs(g.o.data - Math.SQRT1_2) < 1e-9);
  const dLdo = 2 * (g.o.data - 1);
  assert.ok(Math.abs(g.o.grad - dLdo) < 1e-12);
  assert.ok(Math.abs(g.n.grad - dLdo * (1 - g.o.data ** 2)) < 1e-12);
  assert.ok(Math.abs(g.w1.grad - g.n.grad * 2) < 1e-12);
});

test('single neuron: one gradient step lowers the loss', () => {
  for (const act of ['tanh', 'sigmoid', 'linear', 'relu'] as Activation[]) {
    const { before, after } = neuronStep({ x1: 1, x2: 0.5, w1: 0.3, w2: 0.2, b: 0.1, act, target: 0.9 }, 0.1);
    assert.ok(after < before, `${act}: ${before} → ${after}`);
  }
});

test('MLP: every parameter gradient matches finite differences', () => {
  for (const sizes of [
    [2, 3, 1],
    [2, 4, 1],
    [2, 8, 8, 1],
  ]) {
    for (const hidden of ['tanh', 'relu', 'sigmoid'] as Activation[]) {
      const model = new MLP(sizes, { seed: 3, hidden, output: 'tanh' });
      const data = makeDataset('xor', 12, 9);
      const loss = mseLoss(model, data);
      loss.backward();
      const params = model.parameters();
      let worst = 0;
      const h = 1e-6;
      for (const p of params) {
        const orig = p.data;
        p.data = orig + h;
        const up = lossValue(model, data);
        p.data = orig - h;
        const down = lossValue(model, data);
        p.data = orig;
        worst = Math.max(worst, Math.abs((up - down) / (2 * h) - p.grad));
      }
      assert.ok(worst < TOL, `${sizes.join('-')} ${hidden}: ${worst}`);
      assert.ok(Math.abs(loss.data - lossValue(model, data)) < 1e-12);
    }
  }
});

test('MLP: graph forward equals numeric predict()', () => {
  const model = new MLP([2, 4, 1], { seed: 11 });
  for (const x of [
    [0.1, 0.9],
    [-0.7, 0.2],
  ] as Array<[number, number]>) {
    assert.ok(Math.abs(model.call(x).data - model.predict(x)) < 1e-12);
  }
});

test('MLP: training lowers the loss and learns separable data', () => {
  const data = makeDataset('clusters', 60, 5);
  const model = new MLP([2, 4, 1], { seed: 1 });
  const first = lossValue(model, data);
  for (let i = 0; i < 150; i++) trainStep(model, data, 0.1);
  assert.ok(lossValue(model, data) < first * 0.5);
  assert.ok(accuracy(model, data) >= 0.95);
});

test('MLP: XOR becomes solvable with a hidden layer', () => {
  const data = makeDataset('xor', 80, 42);
  const model = new MLP([2, 6, 1], { seed: 2 });
  const first = lossValue(model, data);
  for (let i = 0; i < 400; i++) trainStep(model, data, 0.2);
  assert.ok(lossValue(model, data) < first);
  assert.ok(accuracy(model, data) >= 0.85, `xor acc ${accuracy(model, data)}`);
});

test('datasets are deterministic, bounded and labelled ±1', () => {
  for (const id of DATASETS) {
    const a = makeDataset(id, 50, 1);
    assert.deepEqual(a, makeDataset(id, 50, 1));
    for (const s of a) {
      assert.ok(Math.abs(s.x[0]) <= 1.0001 && Math.abs(s.x[1]) <= 1.0001, id);
      assert.ok(s.y === 1 || s.y === -1);
    }
    assert.ok(a.some((s) => s.y === 1) && a.some((s) => s.y === -1), id);
  }
});

test('deep graphs do not overflow the stack', () => {
  let v = new Value(0.001);
  const start = v;
  for (let i = 0; i < 50_000; i++) v = v.add(0.0001);
  v.backward();
  assert.equal(start.grad, 1);
});
