// an array property assigned again
const o = { a: new Float32Array(2) }; const u = new Float32Array(2);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  o.a = u; o.a[0] = 1; ctx.hud.score = u[0];
} }];
