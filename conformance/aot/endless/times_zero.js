function spin(x) { while (x === 3) {} return x; }
export const systems = [{ name: 's', run(ctx) { ctx.hud.score = (spin(ctx.tick) | 0) * 0 + ctx.tick; } }];
