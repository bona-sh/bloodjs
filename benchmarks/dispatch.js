// Run unchanged with bloodjs --unlimited, qjs or node. Median ms per batch.
// All four updates perform the same work. The allocation batch publishes
// its results and checks every element outside the timed region.
const N = 50000;
const now = () => performance.now();
function measure(name, batch, check) {
  const samples = [];
  for (let r = 0; r < 41; r++) {
    const start = now();
    const result = batch();
    const elapsed = now() - start;
    if (!check(result)) throw new Error(name);
    if (r >= 20) samples.push(elapsed);
  }
  samples.sort((a, b) => a - b);
  console.log(name, samples[10]);
}
function step(x, i) { return (x + i) & 65535; }
class Counter {
  constructor() { this.x = 0; }
  add(i) { this.x = (this.x + i) & 65535; }
}
const valid = x => x === ((N * (N - 1) / 2) & 65535);
measure('integer-loop', () => {
  let x = 0;
  for (let i = 0; i < N; i++) x = (x + i) & 65535;
  return x;
}, valid);
measure('function-call', () => {
  let x = 0;
  for (let i = 0; i < N; i++) x = step(x, i);
  return x;
}, valid);
measure('property-update', () => {
  const c = new Counter();
  for (let i = 0; i < N; i++) c.x = (c.x + i) & 65535;
  return c.x;
}, valid);
measure('method-call', () => {
  const c = new Counter();
  for (let i = 0; i < N; i++) c.add(i);
  return c.x;
}, valid);
const objects = [];
measure('escaping-objects-10k', () => {
  for (let i = 0; i < 10000; i++) objects[i] = { x: i, y: i + 1 };
  return objects;
}, rows => {
  for (let i = 0; i < 10000; i++) {
    if (rows[i].x !== i || rows[i].y !== i + 1) return false;
  }
  return true;
});
