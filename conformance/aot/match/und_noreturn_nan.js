// a function that returns Infinity, NaN or nothing
function f(x) { if (x > 3) return x / 0; if (x > 2) return 0/0; }
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
const v = f(ctx.tick); ctx.hud.score = v; T[0] = isNaN(v); T[1] = v ? 1 : 2;
} }];
