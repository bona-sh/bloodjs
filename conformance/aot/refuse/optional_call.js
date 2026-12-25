const f = () => 1;
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = f?.(); } }];
