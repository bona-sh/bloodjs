// this in a method
const o = { n: 0, add(k) { this.n += k; return this.n; } };
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = o.add(3);
} }];
