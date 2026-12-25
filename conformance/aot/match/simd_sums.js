// sums whose value depends on the order, products, extremes, counts
// entities: 16
const v = new Float64Array(23), big = new Float64Array(23);
let total = 0, peak = -Infinity;
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 23; i++) { v[i] = 0.1 * (i + 1) * (i % 2 ? -1 : 1) + ctx.tick * 1e-3; big[i] = i % 3 === 0 ? 1e16 : i % 3 === 1 ? -1e16 : 0.7; }
  let s = 0, p = 1, lo = Infinity, hi = -0, n = 0, m = -0, d = 100;
  for (let i = 0; i < 23; i++) s += big[i] * 1.5 + v[i] * v[i];
  for (let i = 0; i < 23; i++) p *= 1 + v[i] * 0.01 + v[i] * v[i] * 0.001;
  for (let i = 0; i < 23; i++) lo = Math.min(lo, v[i] * 3 - big[i] * 1e-16 + 0.5);
  for (let i = 0; i < 23; i++) hi = Math.max(hi, -(v[i] * 3 - big[i] * 1e-16 + 0.5));
  for (let i = 0; i < 23; i++) if (v[i] * 2 + 0.25 > big[i] * 1e-16) n++;
  for (let i = 0; i < 23; i++) m += v[i] * 0 * -1;
  for (let i = 0; i < 23; i++) d = d - v[i] * 2 - (d > 99 ? 0.3 : v[i] / 3);
  for (let i = 0; i < 23; i++) { const x = v[i] * v[i] * 7 + 1; total += x / 3 - big[i]; if (x > peak) peak = x; }
  t[0] = s; t[1] = p; t[2] = lo; t[3] = hi; t[4] = n; t[5] = 1 / m; t[6] = d; t[7] = peak;
  ctx.hud.score = total + s;
} }];
