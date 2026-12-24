// a var declared twice and read by a function
var v = 5; function g() { return v; } var w = v; var v = 6;
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = g() * 10 + w; v = w + v;
} }];
