// conversions of values beyond 2^63 and 2^64
export const systems = [{ name: "s", run(ctx) {
let x = 9223372036854775000 + ctx.tick * 1024; let y = -x; let z = 18446744073709551616 + ctx.tick * 4096;
ctx.hud.score = (x | 0) + (y | 0) * 3 + (z | 0) * 5 + (x >>> 0) * 7 + (y >>> 3) * 11 + (x % 1000) + (y % 1000) + Math.clz32(x) * 5 + Math.imul(x, 3) + Math.imul(y, z);
} }];
