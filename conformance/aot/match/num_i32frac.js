// ToInt32/ToUint32 of fractions next to the ends of the 32-bit ranges
export const systems = [{ name: "s", run(ctx) {
let x = -2147483648.5 + (ctx.tick - 3) * 0.5;
let y = 2147483647.5 + (ctx.tick - 3) * 0.5;
let z = 4294967295.5 + (ctx.tick - 3) * 0.5;
let w = -0.75 + (ctx.tick - 3) * 0.25;
ctx.hud.score = (x | 0) + (x >>> 0) * 3 + (y | 0) * 5 + (y >>> 0) * 7 + (z | 0) * 11 + (z >>> 0) * 13 + (w | 0) * 17 + (w >>> 0) * 19;
} }];
