// an extra argument with a side effect
let n = 0;
function f(x) { return x; }
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = f(ctx.tick, n++) + n;
} }];
