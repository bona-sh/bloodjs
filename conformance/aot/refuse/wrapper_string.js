const s = new String("abc");
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = s.length + ctx.tick; } }];
