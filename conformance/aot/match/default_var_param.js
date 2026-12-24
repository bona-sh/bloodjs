// var with the name of a parameter
function f(a, b = a) { var a; var b; a = 7; return a * 10 + b; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = f(2);
} }];
