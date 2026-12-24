function spin(x) { while (x === 3) {} return x; }
export const systems = [{ name: 's', run(ctx) { spin(ctx.tick) + 1; ctx.hud.score = ctx.tick; } }];
