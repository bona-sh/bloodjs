// a function returning true or nothing
function f(x) { if (x > 3) return true; }
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
if (f(ctx.tick)) ctx.hud.score = 1;
} }];
