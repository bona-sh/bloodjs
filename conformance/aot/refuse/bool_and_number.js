// a variable read as boolean and as number
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
let x = ctx.tick > 2; T[0] = x; x = 7; ctx.hud.score = x;
} }];
