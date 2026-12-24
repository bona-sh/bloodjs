// a missing parameter assigned in a loop
function f(a, b) { let s = 0; for (let i = 0; i < 4; i++) { if (b === undefined) s += 100; b = a + i; s += b; } return s; }
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = f(ctx.tick) + f(ctx.tick, 2);
} }];
