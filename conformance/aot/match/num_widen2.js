// loops that double past 2^53, 2^63 and 2^64
export const systems = [{ name: "s", run(ctx) {
let x = 1; for (let i = 0; i < 70; i++) x *= 2; let y = 1; for (let i = 0; i < 53; i++) y = y + y; y++; let z = 1; for (let i = 0; i < 63; i++) z = z * 2; z = z - 1; let w = -1; for (let i = 0; i < 64; i++) w = w * 2; w = w + 1;
ctx.hud.score = (x | 0) + (y % 10) + (z | 0) + (z % 10) + (w % 10) + (w >>> 0);
} }];
