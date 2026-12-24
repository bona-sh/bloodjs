// switch with boolean, NaN and -0 cases
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
switch (ctx.tick) { case true: ctx.hud.score = 1; break; case NaN: ctx.hud.score = 7; break; case -0: ctx.hud.score = 9; default: ctx.hud.score += 3; }
} }];
