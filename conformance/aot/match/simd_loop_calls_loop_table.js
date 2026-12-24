// A vector loop that calls a function with one, and reads by a table, which has no vector form in the JIT
const a = new Float64Array(64).fill(0.3);
const d = new Float64Array(64);
function row(k) {
  let s = 0;
  for (let j = 0; j < 64; j++) {
    const q = Math.sin(a[j] + k) * Math.cos(a[j] * k);
    s += q;
  }
  return s;
}
export const systems = [{ run(ctx) {
  for (let i = 0; i < 64; i++) {
    const x = row(i);
    d[(i * 3) % 64] = Math.sin(x) + Math.cos(x * 2) + Math.sin(x * 3);
  }
  ctx.hud.score = d[5] + d[6];
} }];
