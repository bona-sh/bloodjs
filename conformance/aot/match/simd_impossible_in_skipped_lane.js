// `x === q` says that x is an integer, and none lies in 5.5 < x <= 5.8, so the analysis finds `x % 7`
// unreachable and the scalar code puts a trap there (Lo.never). In a vector loop the middle expression is
// computed for every lane, also for those where `x === q` is false: with x = r = 5.6 one runs into the trap.
const a = new Float64Array(8), k = new Int32Array(8), b = new Float64Array(8), c = new Float64Array(8);
for (let i = 0; i < 8; i++) { a[i] = 5.6; c[i] = 5.6; k[i] = i; }
export const systems = [{ name: 'x', run(ctx) {
  for (let i = 0; i < 8; i++) {
    const x = a[i], q = k[i], r = Math.min(5.8, Math.max(5.2, c[i]));
    b[i] = x === q ? ((x === r ? (x > 5.5 ? x % 7 : i) : 2) | 0) : Math.sin(x);
  }
  ctx.hud.score = b[0] + b[7];
} }];
