// ** with negative, zero and infinite operands
export const systems = [{ name: "s", run(ctx) {
const x = ctx.tick - 3; ctx.transforms[0] = x ** 3; ctx.transforms[1] = (-(ctx.tick & 1)) ** 3; ctx.transforms[2] = x ** -1; ctx.transforms[3] = x ** 0.5; ctx.transforms[4] = 1 ** (x / 0); ctx.transforms[5] = (-1) ** (1 / 0 * ctx.tick); ctx.transforms[6] = (x / 0) ** 0; ctx.transforms[7] = Math.pow(ctx.tick, 2) % 7; let p = 1; p **= x; ctx.transforms[8] = p; ctx.hud.score = 2 ** ctx.tick | 0;
} }];
