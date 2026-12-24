// shift counts that are variable, negative, fractional or above 31
export const systems = [{ name: "s", run(ctx) {
let k = ctx.tick * 11 - 20; let x = 0x12345678 * (ctx.tick - 3);
ctx.hud.score = (x << k) + (x >> k) * 3 + (x >>> k) * 5 + (1 << k) * 7 + (-1 >>> k) * 11 + (x << -1) + (x >> 33) + (x >>> 32) + (x << 32.9) + (x >> -31.5);
} }];
