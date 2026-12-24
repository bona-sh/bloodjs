// push on an array
const v = [1, 2, 3];
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  v.push(4); ctx.hud.score = v.length;
} }];
