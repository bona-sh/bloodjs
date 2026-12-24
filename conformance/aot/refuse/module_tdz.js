// a function reads a let before it is initialised
function f() { return z; } let y = f(); let z = 3;
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = y;
} }];
