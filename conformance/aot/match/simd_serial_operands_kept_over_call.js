// In a vector loop the serial sum first computes a[i] * b[i] for four lanes (`Lo.over`), then runs lane by
// lane. The call comes in between and has a vector loop with a serial sum itself, whose end empties `over`.
// a[i] * b[i] is then computed again, but `i` was never bound to the lane: every lane gets lane 0's product.
const a = new Float64Array(8), b = new Float64Array(8), c = new Float64Array(8);
for (let i = 0; i < 8; i++) { a[i] = i + 1; b[i] = 1; c[i] = i; }
function f(x) { let q = 0; for (let k = 0; k < 8; k++) q += c[k] * x; return q; }
export const systems = [{ name: 'x', run(ctx) {
  let s = 0;
  for (let i = 0; i < 8; i++) s = s + f(2) + a[i] * b[i];
  ctx.hud.score = s; // 484
} }];
