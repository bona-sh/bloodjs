// array elements evaluated in order with side effects
let n = 0; const f = () => ++n; const a = new Float64Array([f(), n * 2, f(), n, (n = 5), f()]);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  let s = 0; for (const x of a) s = s * 10 + x; const b = new Uint8Array([f() * 100, -1, 2.9, NaN, a[0]]); ctx.hud.score = s + b[0] + b[1] + b[2] + b[3] + b[4];
} }];
