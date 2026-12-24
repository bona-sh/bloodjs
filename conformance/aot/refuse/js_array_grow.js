// a write that may make a plain array grow
const a = [1, 2, 3];
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
a[ctx.tick] = 5; ctx.hud.score = a.length;
} }];
