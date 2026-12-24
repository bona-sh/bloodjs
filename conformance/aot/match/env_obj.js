// ctx, hud and transforms inside an object passed to a function
function go(e) { e.t[0] += e.c.dt; e.h.score += e.t[1]; e.c.hud.score *= 2; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  const env = { t: ctx.transforms, c: ctx, h: ctx.hud }; go(env); const { c: { tick }, h } = env; h.score += tick;
} }];
