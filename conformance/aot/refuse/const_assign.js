// assignment to a constant
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
const x = ctx.tick; if (ctx.tick > 100) x = 2; ctx.hud.score = x;
} }];
