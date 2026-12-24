// a boolean score
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = ctx.tick > 2; } }];
