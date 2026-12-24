// -0 through parameters and defaults
function f(x) { return 1 / x; } function g(x = -0) { return 1 / x; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = (f(-0) < 0 ? 1 : 0) + (f(0) > 0 ? 2 : 0) + (g() < 0 ? 4 : 0) + (f(ctx.tick * -0) < 0 ? 8 : 0) + (f(-(ctx.tick - ctx.tick)) < 0 ? 16 : 0);
} }];
