// writing the length of an array
const v = [1, 2, 3];
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  v.length = 1; ctx.hud.score = v.length;
} }];
