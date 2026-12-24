// constant folding of shifts
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = (1 << 31) + (1 << 32) + (-1 >>> 0) + (-1 >>> 32) + (1e10 | 0) + (1e20 >> 1) + (-1e10 >>> 1); ctx.transforms[0] = 2147483648 >> 31; ctx.transforms[1] = 1 << -1; ctx.transforms[2] = 5 >>> -3; ctx.transforms[3] = Infinity | 0; ctx.transforms[4] = ~~-5.9; ctx.transforms[5] = ~4294967295; ctx.transforms[6] = 1.5e300 ^ 1;
} }];
