// undefined test on a value that may be NaN
let last;
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
if (last !== undefined) ctx.hud.score += ctx.time - last; else ctx.hud.score = 1000; last = ctx.time;
} }];
