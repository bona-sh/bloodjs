// Run with bloodjs --unlimited benchmarks/copy_json.js or node benchmarks/copy_json.js.
// Each number is the median ms per operation across seven batches.
function measure(label, count, operation) {
  const samples = [];
  const expected = operation();
  for (let i = 0; i < 7; i++) {
    let sum = 0;
    const start = performance.now();
    for (let j = 0; j < count; j++) sum += operation();
    samples.push((performance.now() - start) / count);
    if (sum !== count * expected) throw new Error(label);
  }
  samples.sort((a, b) => a - b);
  console.log(label, samples[3]);
}

const size = 1024 * 1024;
const src = new Uint8Array(size + 2);
const dst = new Uint8Array(size);
const view = src.subarray(1, size + 1);
view[0] = 21;
view[size - 1] = 42;
measure('set-1MiB-view', 32, () => {
  dst.set(view);
  if (dst[0] !== 21 || dst[size - 1] !== 42) throw new Error('byte copy');
  return dst[0] + dst[size - 1];
});

const rows = [];
for (let i = 0; i < 10000; i++) {
  rows.push({ id: i, name: 'item_' + i, active: i % 2 === 0, score: i * 1.5 });
}
function encode() { return JSON.stringify(rows).length; }
measure('stringify-10k', 10, encode);
function Other() {}
Other.prototype.toJSON = function () { throw new Error('unrelated'); };
measure('stringify-10k-unrelated-hook', 10, encode);
