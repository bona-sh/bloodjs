// hud.score set to undefined, read back with ??=
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score ??= 9; T[0] = ctx.hud.score; if (ctx.tick & 1) ctx.hud.score = undefined; else ctx.hud.score = 5;
} }];
