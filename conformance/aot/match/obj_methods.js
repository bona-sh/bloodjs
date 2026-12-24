// functions in object literals that change the object by name
const o = { n: 0, add(k) { o.n += k; return o.n; }, f: (z) => o.add(z) * 2 };
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = o.f(3) + o.n * o.add(1);
} }];
