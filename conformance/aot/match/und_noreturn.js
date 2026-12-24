// a function that returns a number or nothing
function f(x) { if (x > 3) return x * 2; }
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = f(ctx.tick); T[0] = f(ctx.tick) === undefined ? 1 : 0; T[1] = f(ctx.tick) ?? -1; T[2] = f(1) == null;
} }];
