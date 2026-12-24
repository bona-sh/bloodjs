// calling a missing property throws
const o = { x: 1 };
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  if (ctx.tick > 2) o.y(); ctx.hud.score = 1;
} }];
