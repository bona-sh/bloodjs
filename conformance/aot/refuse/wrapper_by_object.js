const n = Object(3);
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = n + ctx.tick; } }];
