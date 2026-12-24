// ctx.dt written
export const systems = [{ name: "x", run(ctx) { ctx.dt = 5; ctx.hud.score = ctx.dt; } }];
