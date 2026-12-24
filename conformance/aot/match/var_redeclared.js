// var read before, inside and after its declarations
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
T[0] = x; if (ctx.tick > 2) { var x = 1; } T[1] = x; var x = 7; { var x = x + 2; } ctx.hud.score = x;
} }];
