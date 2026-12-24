// a let without initialiser is undefined again on every iteration
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
let s = 0; for (let i = 0; i < 5; i++) { let x; if (i & 1) x = i; if (x === undefined) s += 100; else s += x; } ctx.hud.score = s + ctx.tick;
} }];
