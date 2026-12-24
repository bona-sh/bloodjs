// a function that is only called under a condition that never holds
let g = 0;
function f(a) { g = a; }
export const systems = [{ name: "x", run(ctx) { for (let i = 0; i < 6; i++) { let x = i - 3; for (let j = 0; j < 2; j++) { if (x > 2) f(x); x += 0; } } ctx.hud.score = g; } }];
