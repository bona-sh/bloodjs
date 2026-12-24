// order of module-level loops and calls
let k = 0; const a = new Float64Array(8);
for (let i = 0; i < 8; i++) { a[i] = nx(i); }
function nx(i) { k += i; return k; }
const s = a[7] + k; k = 0; const o = { p: nx(4), q: nx(5) };
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = s * 1000 + o.p * 100 + o.q + a[3];
} }];
