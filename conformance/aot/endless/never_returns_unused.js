function spin(x) { while (true) { x = 1 - x; } return x; }
export const systems = [{ name: 's', run(ctx) { if (ctx.tick === 3) { const unused = spin(1); } ctx.hud.score = ctx.tick; } }];
