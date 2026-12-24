// What the function returns is impossible to know: it never does
function spin(x) { while (true) { x = 1 - x; } return x; }
export const systems = [{ name: 's', run(ctx) { ctx.hud.score = ctx.tick < 3 ? ctx.tick : spin(ctx.tick); } }];
