/**
 * Scalar reverse-mode automatic differentiation, in the spirit of Andrej Karpathy's
 * micrograd (MIT licence): every operation records its inputs and a closure that
 * pushes the output gradient back to them; `backward()` walks the graph in reverse
 * topological order and applies the chain rule once per node.
 */

export type Activation = 'tanh' | 'relu' | 'sigmoid' | 'linear';
export const ACTIVATIONS: readonly Activation[] = ['tanh', 'relu', 'sigmoid', 'linear'];

let nextId = 0;

export class Value {
  data: number;
  grad = 0;
  readonly id: number;
  readonly prev: readonly Value[];
  readonly op: string;
  label: string;
  backwardFn: () => void = () => {};

  constructor(data: number, prev: readonly Value[] = [], op = '', label = '') {
    this.data = data;
    this.prev = prev;
    this.op = op;
    this.label = label;
    this.id = nextId++;
  }

  static of(x: number | Value): Value {
    return x instanceof Value ? x : new Value(x);
  }

  add(other: number | Value): Value {
    const o = Value.of(other);
    const out = new Value(this.data + o.data, [this, o], '+');
    out.backwardFn = () => {
      this.grad += out.grad;
      o.grad += out.grad;
    };
    return out;
  }

  mul(other: number | Value): Value {
    const o = Value.of(other);
    const out = new Value(this.data * o.data, [this, o], '×');
    out.backwardFn = () => {
      this.grad += o.data * out.grad;
      o.grad += this.data * out.grad;
    };
    return out;
  }

  /** this ** k for a constant exponent k. */
  pow(k: number): Value {
    const out = new Value(this.data ** k, [this], `^${k}`);
    out.backwardFn = () => {
      this.grad += k * this.data ** (k - 1) * out.grad;
    };
    return out;
  }

  neg(): Value {
    return this.mul(-1);
  }

  sub(other: number | Value): Value {
    return this.add(Value.of(other).neg());
  }

  div(other: number | Value): Value {
    return this.mul(Value.of(other).pow(-1));
  }

  exp(): Value {
    const e = Math.exp(this.data);
    const out = new Value(e, [this], 'exp');
    out.backwardFn = () => {
      this.grad += e * out.grad;
    };
    return out;
  }

  tanh(): Value {
    const t = Math.tanh(this.data);
    const out = new Value(t, [this], 'tanh');
    out.backwardFn = () => {
      this.grad += (1 - t * t) * out.grad;
    };
    return out;
  }

  relu(): Value {
    const r = this.data > 0 ? this.data : 0;
    const out = new Value(r, [this], 'ReLU');
    out.backwardFn = () => {
      this.grad += (this.data > 0 ? 1 : 0) * out.grad;
    };
    return out;
  }

  sigmoid(): Value {
    const s = sigmoid(this.data);
    const out = new Value(s, [this], 'σ');
    out.backwardFn = () => {
      this.grad += s * (1 - s) * out.grad;
    };
    return out;
  }

  activate(act: Activation): Value {
    switch (act) {
      case 'tanh':
        return this.tanh();
      case 'relu':
        return this.relu();
      case 'sigmoid':
        return this.sigmoid();
      case 'linear':
        return this;
    }
  }

  /** Nodes reachable from this one, inputs first. Iterative, so deep graphs cannot overflow the stack. */
  topo(): Value[] {
    const order: Value[] = [];
    const seen = new Set<Value>();
    const stack: Array<[Value, boolean]> = [[this, false]];
    while (stack.length) {
      const [node, expanded] = stack.pop()!;
      if (expanded) {
        order.push(node);
        continue;
      }
      if (seen.has(node)) continue;
      seen.add(node);
      stack.push([node, true]);
      for (const child of node.prev) if (!seen.has(child)) stack.push([child, false]);
    }
    return order;
  }

  backward(): void {
    const order = this.topo();
    for (const node of order) node.grad = 0;
    this.grad = 1;
    for (let i = order.length - 1; i >= 0; i--) order[i].backwardFn();
  }
}

export function sigmoid(x: number): number {
  return x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x));
}

export function activateNumber(x: number, act: Activation): number {
  switch (act) {
    case 'tanh':
      return Math.tanh(x);
    case 'relu':
      return x > 0 ? x : 0;
    case 'sigmoid':
      return sigmoid(x);
    case 'linear':
      return x;
  }
}

/** Deterministic PRNG (mulberry32) so every reset gives the same network and dataset. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- Single neuron (calculus inspector) ---------- */

export interface NeuronInputs {
  x1: number;
  x2: number;
  w1: number;
  w2: number;
  b: number;
  act: Activation;
  target: number;
}

export interface NeuronGraph {
  x1: Value;
  x2: Value;
  w1: Value;
  w2: Value;
  b: Value;
  x1w1: Value;
  x2w2: Value;
  sum: Value;
  n: Value;
  o: Value;
  diff: Value;
  loss: Value;
}

/** o = act(x1·w1 + x2·w2 + b), loss = (o − y*)². Runs forward and backward. */
export function neuronGraph(p: NeuronInputs): NeuronGraph {
  const x1 = new Value(p.x1, [], '', 'x₁');
  const x2 = new Value(p.x2, [], '', 'x₂');
  const w1 = new Value(p.w1, [], '', 'w₁');
  const w2 = new Value(p.w2, [], '', 'w₂');
  const b = new Value(p.b, [], '', 'b');
  const x1w1 = x1.mul(w1);
  x1w1.label = 'x₁w₁';
  const x2w2 = x2.mul(w2);
  x2w2.label = 'x₂w₂';
  const sum = x1w1.add(x2w2);
  sum.label = 'Σ';
  const n = sum.add(b);
  n.label = 'n';
  const o = n.activate(p.act);
  const out = p.act === 'linear' ? n.mul(1) : o;
  out.label = 'o';
  const diff = out.sub(p.target);
  diff.label = 'o − y*';
  const loss = diff.pow(2);
  loss.label = 'L';
  loss.backward();
  return { x1, x2, w1, w2, b, x1w1, x2w2, sum, n, o: out, diff, loss };
}

/** One gradient-descent step on w1, w2, b. Returns the new inputs and the loss before/after. */
export function neuronStep(p: NeuronInputs, lr: number): { next: NeuronInputs; before: number; after: number } {
  const g = neuronGraph(p);
  const next: NeuronInputs = {
    ...p,
    w1: p.w1 - lr * g.w1.grad,
    w2: p.w2 - lr * g.w2.grad,
    b: p.b - lr * g.b.grad,
  };
  return { next, before: g.loss.data, after: neuronGraph(next).loss.data };
}

/* ---------- MLP ---------- */

export class Neuron {
  readonly w: Value[];
  readonly b: Value;
  readonly act: Activation;

  constructor(nin: number, act: Activation, rand: () => number) {
    // Xavier-style uniform init keeps tanh units out of saturation at the start.
    const scale = Math.sqrt(6 / (nin + 1));
    this.w = Array.from({ length: nin }, () => new Value((rand() * 2 - 1) * scale));
    this.b = new Value(0);
    this.act = act;
  }

  call(x: readonly Value[]): Value {
    let s = this.b;
    for (let i = 0; i < this.w.length; i++) s = s.add(this.w[i].mul(x[i]));
    return s.activate(this.act);
  }

  parameters(): Value[] {
    return [...this.w, this.b];
  }
}

export class Layer {
  readonly neurons: Neuron[];

  constructor(nin: number, nout: number, act: Activation, rand: () => number) {
    this.neurons = Array.from({ length: nout }, () => new Neuron(nin, act, rand));
  }

  call(x: readonly Value[]): Value[] {
    return this.neurons.map((n) => n.call(x));
  }

  parameters(): Value[] {
    return this.neurons.flatMap((n) => n.parameters());
  }
}

export interface MLPOptions {
  seed?: number;
  hidden?: Activation;
  output?: Activation;
}

export class MLP {
  readonly sizes: readonly number[];
  readonly layers: Layer[];

  /** sizes = [inputs, hidden…, outputs], e.g. [2, 4, 1]. */
  constructor(sizes: readonly number[], opts: MLPOptions = {}) {
    if (sizes.length < 2) throw new RangeError('An MLP needs at least an input and an output size.');
    const rand = mulberry32(opts.seed ?? 7);
    const hidden = opts.hidden ?? 'tanh';
    const output = opts.output ?? 'tanh';
    this.sizes = [...sizes];
    this.layers = [];
    for (let i = 0; i < sizes.length - 1; i++) {
      const last = i === sizes.length - 2;
      this.layers.push(new Layer(sizes[i], sizes[i + 1], last ? output : hidden, rand));
    }
  }

  call(x: ReadonlyArray<number | Value>): Value {
    let h: Value[] = x.map((v) => Value.of(v));
    for (const layer of this.layers) h = layer.call(h);
    return h[0];
  }

  /** Same forward pass on plain numbers (no graph) for fast heatmaps. */
  predict(x: readonly number[]): number {
    let h = [...x];
    for (const layer of this.layers) {
      h = layer.neurons.map((n) => {
        let s = n.b.data;
        for (let i = 0; i < n.w.length; i++) s += n.w[i].data * h[i];
        return activateNumber(s, n.act);
      });
    }
    return h[0];
  }

  parameters(): Value[] {
    return this.layers.flatMap((l) => l.parameters());
  }

  /** Weight matrix per layer: weights[l][j][i] = weight from unit i of layer l to unit j of layer l + 1. */
  weights(): number[][][] {
    return this.layers.map((l) => l.neurons.map((n) => n.w.map((w) => w.data)));
  }
}

/* ---------- Datasets and training ---------- */

export type DatasetId = 'xor' | 'circle' | 'diagonal' | 'clusters';
export const DATASETS: readonly DatasetId[] = ['xor', 'circle', 'diagonal', 'clusters'];

export interface Sample {
  x: [number, number];
  /** Class label in {−1, +1}. */
  y: number;
}

/** Points in [−1, 1]² with labels ±1. Deterministic for a given seed. */
export function makeDataset(id: DatasetId, n = 80, seed = 42): Sample[] {
  const rand = mulberry32(seed);
  const u = () => rand() * 2 - 1;
  const gauss = () => {
    const a = Math.max(rand(), 1e-12);
    return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * rand());
  };
  const out: Sample[] = [];
  for (let i = 0; i < n; i++) {
    switch (id) {
      case 'xor': {
        let x = u();
        let y = u();
        // Keep a small margin around the axes so the classes are separable.
        if (Math.abs(x) < 0.08) x += Math.sign(x || 1) * 0.08;
        if (Math.abs(y) < 0.08) y += Math.sign(y || 1) * 0.08;
        out.push({ x: [x, y], y: x * y > 0 ? 1 : -1 });
        break;
      }
      case 'circle': {
        const inner = i % 2 === 0;
        const r = inner ? rand() * 0.45 : 0.65 + rand() * 0.3;
        const t = rand() * 2 * Math.PI;
        out.push({ x: [r * Math.cos(t), r * Math.sin(t)], y: inner ? 1 : -1 });
        break;
      }
      case 'diagonal': {
        const x = u();
        let y = u();
        if (Math.abs(y - x) < 0.12) y = x + (y >= x ? 0.12 : -0.12);
        y = Math.max(-1, Math.min(1, y));
        out.push({ x: [x, y], y: y > x ? 1 : -1 });
        break;
      }
      case 'clusters': {
        const pos = i % 2 === 0;
        const cx = pos ? 0.45 : -0.45;
        const cy = pos ? 0.4 : -0.4;
        const x = Math.max(-1, Math.min(1, cx + gauss() * 0.2));
        const y = Math.max(-1, Math.min(1, cy + gauss() * 0.2));
        out.push({ x: [x, y], y: pos ? 1 : -1 });
        break;
      }
    }
  }
  return out;
}

/** Mean squared error over the dataset, as a differentiable Value. */
export function mseLoss(model: MLP, data: readonly Sample[]): Value {
  let total = new Value(0);
  for (const s of data) total = total.add(model.call(s.x).sub(s.y).pow(2));
  return total.mul(1 / Math.max(1, data.length));
}

export function lossValue(model: MLP, data: readonly Sample[]): number {
  let total = 0;
  for (const s of data) total += (model.predict(s.x) - s.y) ** 2;
  return total / Math.max(1, data.length);
}

export function accuracy(model: MLP, data: readonly Sample[]): number {
  let ok = 0;
  for (const s of data) if (Math.sign(model.predict(s.x)) === Math.sign(s.y)) ok++;
  return data.length ? ok / data.length : 0;
}

/** One full-batch gradient-descent step. Returns the loss measured before the update. */
export function trainStep(model: MLP, data: readonly Sample[], lr: number): number {
  const loss = mseLoss(model, data);
  loss.backward();
  for (const p of model.parameters()) p.data -= lr * p.grad;
  return loss.data;
}

/* ---------- Gradient checking ---------- */

/**
 * Central finite difference of f with respect to each input:
 * (f(x + h) − f(x − h)) / 2h. Used to verify analytic gradients.
 */
export function numericGradient(f: (xs: number[]) => number, xs: readonly number[], h = 1e-6): number[] {
  return xs.map((_, i) => {
    const plus = [...xs];
    const minus = [...xs];
    plus[i] += h;
    minus[i] -= h;
    return (f(plus) - f(minus)) / (2 * h);
  });
}

/** Largest |analytic − numeric| gradient gap for the single-neuron loss. */
export function neuronGradCheck(p: NeuronInputs): number {
  const g = neuronGraph(p);
  const analytic = [g.w1.grad, g.w2.grad, g.b.grad, g.x1.grad, g.x2.grad];
  const f = ([w1, w2, b, x1, x2]: number[]) => neuronGraph({ ...p, w1, w2, b, x1, x2 }).loss.data;
  const numeric = numericGradient(f, [p.w1, p.w2, p.b, p.x1, p.x2]);
  return Math.max(...analytic.map((a, i) => Math.abs(a - numeric[i])));
}
