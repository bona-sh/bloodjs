const q = [1];
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = q instanceof Array ? 1 : 0; } }];
