// Date.now
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = Date.now();
} }];
