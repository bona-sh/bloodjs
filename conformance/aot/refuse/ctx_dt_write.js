// ctx.dt is read-only
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.dt = 5; ctx.hud.score = 1;
} }];
