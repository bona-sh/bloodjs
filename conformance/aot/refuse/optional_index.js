const q = [1, 2];
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = q?.[1]; } }];
