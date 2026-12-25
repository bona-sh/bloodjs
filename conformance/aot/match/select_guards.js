// sums whose addend may only be computed when the test holds
// entities: 6
const a = new Float64Array(9), k = new Int32Array(12), z = new Int32Array(12);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 9; i++) a[i] = i * 0.5 + 1;
  for (let i = 0; i < 12; i++) { k[i] = i * 5 % 12 - 1; z[i] = i % 3; }
  let s = 0, n = 0, m = 0, e = 0;
  for (let i = 0; i < 12; i++) {
    const j = k[i];
    if (j >= 0 && j < 9) { s += a[j]; n++; }
    if (z[i] > 0) { m += 100 % z[i]; const q = j + 1; if (q < 9) e += a[q]; }
    const x = Math.floor(a[i % 9] * 1e15);
    if (x < 3e15) { m += x * 2; }
  }
  t[0] = s; t[1] = n; t[2] = m; t[3] = e;
  ctx.hud.score = s + m;
} }];
