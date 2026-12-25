const a = new Float32Array(new Number(4));
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = a.length + ctx.tick; } }];
