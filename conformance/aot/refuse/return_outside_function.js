// return belongs to a function
let x = 1;
if (x > 0) return;
x = 2;
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = x; } }];
