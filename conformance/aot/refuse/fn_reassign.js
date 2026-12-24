// a function declaration assigned again
function f() { return 1; } function g() { return 2; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  f = g; ctx.hud.score = f();
} }];
