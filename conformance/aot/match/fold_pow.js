// constant folding of **
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = 2 ** 53 + 3 ** 5; ctx.transforms[0] = (-2) ** 3; ctx.transforms[1] = 1 / (-0) ** 3; ctx.transforms[2] = 0 ** 0; ctx.transforms[3] = NaN ** 0; ctx.transforms[4] = 1 ** Infinity; ctx.transforms[5] = (-1) ** Infinity; ctx.transforms[6] = 7 ** 64 % 1000; ctx.transforms[7] = 1 / (-0) ** 0; ctx.transforms[8] = 10 ** 15 % 1024; ctx.transforms[9] = 1 / (-0) ** 2; ctx.transforms[10] = 1 ** NaN;
} }];
