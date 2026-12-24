function spin(x) { let n = 0; while (x === 3) { n = 1 - n; } return x + n; }
export const systems = [{ name: 's', run(ctx) { ctx.hud.score = spin(ctx.tick); } }];
