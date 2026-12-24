// bit operations on values around -2^31
export const systems = [{ name: "s", run(ctx) {
let x = -2147483643 - ctx.tick * 2;
ctx.hud.score = (x | 0) + (x >> 1) * 3 + (x >>> 0) * 5 + (x << 1) * 7 + (~x) * 11 + (x & 0xff) * 13 + (x ^ 1) * 17 + ((x - 2147483648) | 0) + ((x * 2) >>> 0);
} }];
