function spin(x) { while (x === 3) {} return x > 0; }
export const systems = [{ name: 's', run(ctx) { ctx.tick > 2 && spin(ctx.tick); ctx.hud.score = ctx.tick; } }];
