const no = new Boolean(false);
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = no ? 1 : 2; } }];
