// missing and undefined arguments
function f(a, b, c) { if (b === undefined) return a; if (c === undefined) return a + b; return a + b + c; }
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = f(1) + f(1, 2) * 10 + f(1, 2, 3) * 100; T[0] = f(); T[1] = f(ctx.tick, ctx.tick); T[2] = f(ctx.tick, undefined, 5);
} }];
