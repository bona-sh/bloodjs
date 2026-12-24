// assignment to a constant, which throws when it runs
const a = 1;
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  if (ctx.tick > 3) a = 2; ctx.hud.score = ctx.tick;
} }];
