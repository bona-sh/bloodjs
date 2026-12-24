// functions called from each lane: early returns, their own loops, module state they read
// entities: 10
const a = new Float64Array(19), w = new Float64Array([1, 0.5, 0.25]);
let bias = 0.5;
function clampTo(x, lo, hi) { if (x < lo) return lo; if (x > hi) return hi; return x + bias * 0; }
function blend(i) { let s = 0; for (let k = 0; k < 3; k++) { const j = i + k; if (j >= 19) break; s += a[j] * w[k]; } return s; }
const curve = (x) => (x > 1 ? 1 / x : x * x * (3 - 2 * x));
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 19; i++) a[i] = i * 0.3 - 2 + ctx.tick * 0.1;
  for (let i = 0; i < 19; i++) t[i] = clampTo(a[i] * 1.5 + 0.1, -1, 2) * 0.5 + curve(a[i] * 0.5) - 1;
  for (let i = 0; i < 19; i++) t[i + 20] = blend(i) * 0.5 + a[i] / 3 + 0.5;
  for (let i = 0; i < 19; i++) { a[i] = blend(i) * 0.5 + 1; t[i + 40] = a[i] * 2 + 0.25; }
  for (let i = 0; i < 19; i++) { bias = bias * 0.5 + a[i] * 0.125; t[i + 60] = clampTo(a[i], bias, 3) * 2 + 1; }
  ctx.hud.score = bias;
} }];
