// a destructuring default reads a later name
const o = { a: undefined };
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  const { a = b, b = 1 } = o; ctx.hud.score = a;
} }];
