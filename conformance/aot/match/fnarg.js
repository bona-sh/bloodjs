// functions passed as arguments
function dbl(x) { return x * 2; } function inc(x) { return x + 1; }
function ap(f, g, x) { return f(g(x)); }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = ap(dbl, inc, ctx.tick) * 100 + ap(inc, dbl, ctx.tick);
} }];
