// nested destructuring with renames copies the values
const c = { a: { b: 2, k: 7 }, d: 3 };
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  const { a: { b: q, k }, d } = c; c.a.b += 1; c.d += 2; ctx.hud.score = q * 100 + k * 10 + d;
} }];
