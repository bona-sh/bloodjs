// ranges and -0 of sin, cos, exp, cosh, hypot, atan2
export const systems = [{ name: "s", run(ctx) {
let s = 0; const x = ctx.tick - 3;
if (Math.exp(x) >= 0) s += 1; if (Math.cosh(x / 0) > 5) s += 2; if (Math.sin(x / 0) <= 1) s += 4; if (Math.sin(-(ctx.tick & 1) * 0) === 0) s += 8; const h = Math.hypot(x, NaN, 1 / 0); s += h === Infinity ? 16 : 0; s += Math.sin(-(ctx.tick & 1)) * 3 + Math.cos(x) + Math.exp(-1000) + Math.atan2(-(ctx.tick & 1), -1) + Math.hypot(-x) + Math.hypot(3, x, 5) + Math.exp(NaN * x || 0);
ctx.transforms[0] = Math.sin(-(ctx.tick & 1)); ctx.transforms[1] = 1 / Math.sin(-(ctx.tick & 2)); ctx.transforms[2] = Math.tan(-0 * ctx.tick); ctx.transforms[3] = Math.exp(710 * ctx.tick); ctx.transforms[4] = Math.cosh(-0 * ctx.tick); ctx.hud.score = s;
} }];
