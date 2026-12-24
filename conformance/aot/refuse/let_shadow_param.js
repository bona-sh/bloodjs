// let with the name of a parameter is a SyntaxError
function f(a) { let a = 3; return a; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = f(1);
} }];
