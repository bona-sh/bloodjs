// a store that would grow a plain array
const v = [1, 2, 3];
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  v[ctx.tick] = 5; ctx.hud.score = v.length;
} }];
