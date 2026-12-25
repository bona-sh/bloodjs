const tag = (s) => 1;
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = tag`a`; } }];
