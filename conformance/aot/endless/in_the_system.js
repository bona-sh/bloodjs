// No call at all, and no effect either
export const systems = [{ name: 's', run(ctx) { if (ctx.tick === 3) while (true) {} ctx.hud.score = ctx.tick; } }];
