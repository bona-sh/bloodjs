// A function with a vector loop, called while the lanes of another loop run one by one
const a = new Float64Array(8), b = new Float64Array(8), c = new Float64Array(8);
for (let i = 0; i < 8; i++) { a[i] = i + 1; b[i] = 1; c[i] = i; }
function f(x) { let q = 0; for (let k = 0; k < 8; k++) q += c[k] * x; return q; }
export const systems = [{ name: 'x', run(ctx) {
  let s = 0;
  for (let i = 0; i < 8; i++) s = s + f(2) + a[i] * b[i];
  ctx.hud.score = s; // 484
} }];
