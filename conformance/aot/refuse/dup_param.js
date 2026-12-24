// duplicate parameter names are a SyntaxError
function f(a, a) { return a; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = f(1, 2);
} }];
