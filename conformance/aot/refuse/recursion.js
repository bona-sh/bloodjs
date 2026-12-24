// recursion
function f(n) { return n <= 0 ? 0 : n + f(n - 1); }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = f(5);
} }];
