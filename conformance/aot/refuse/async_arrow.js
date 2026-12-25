const f = async () => 1;
export const systems = [{ name: "t", run(ctx) { f(); ctx.hud.score = 1; } }];
