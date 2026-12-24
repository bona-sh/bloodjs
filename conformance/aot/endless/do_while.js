function spin(x) { do { x = x & 3; } while (x === 3); return x; }
export const systems = [{ name: 's', run(ctx) { spin(ctx.tick); ctx.hud.score = ctx.tick; } }];
