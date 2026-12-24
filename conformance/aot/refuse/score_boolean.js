// hud.score cannot hold a boolean
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = ctx.tick > 2;
} }];
