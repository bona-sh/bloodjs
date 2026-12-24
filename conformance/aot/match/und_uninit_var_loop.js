// a var without initialiser keeps its value between iterations
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
let s = 0; for (let i = 0; i < 5; i++) { var x; if (i & 1) x = i; if (x === undefined) s += 100; else s += x; } ctx.hud.score = s + ctx.tick;
} }];
