const a = new Float32Array(4);
export const systems = [{ name: "x", run(ctx) { a[1] = new Number(ctx.tick); ctx.hud.score = a[1]; } }];
