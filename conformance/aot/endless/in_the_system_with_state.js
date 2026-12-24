export const systems = [{ name: 's', run(ctx) { let a = 1; for (; ctx.tick === 3;) { a = 1 - a; } ctx.hud.score = ctx.tick; } }];
