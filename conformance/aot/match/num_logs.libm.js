// logarithms and inverse functions outside their domains
export const systems = [{ name: "s", run(ctx) {
const x = ctx.tick - 2; ctx.transforms[0] = Math.log(x); ctx.transforms[1] = Math.log2(1 << ctx.tick); ctx.transforms[2] = Math.log10(x * 0); ctx.transforms[3] = Math.log1p(-0 * ctx.tick); ctx.transforms[4] = Math.expm1(-0 * ctx.tick); ctx.transforms[5] = Math.cbrt(-x); ctx.transforms[6] = Math.atanh(x); ctx.transforms[7] = Math.acosh(x); ctx.transforms[8] = Math.asinh(-x * 0); ctx.transforms[9] = Math.asin(x); ctx.transforms[10] = Math.acos(x / 2); const lv = Math.floor(Math.log2(ctx.tick * 100)); ctx.hud.score = lv + (Math.log(x) > 0 ? 1 : 0);
} }];
