// a module variable that is undefined on the first frame
let last;
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
if (last !== undefined) ctx.hud.score += ctx.tick - last; else ctx.hud.score = 1000; last = ctx.tick;
} }];
