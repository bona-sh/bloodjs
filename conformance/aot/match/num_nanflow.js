// NaN through comparisons, truthiness, min/max and | 0
export const systems = [{ name: "s", run(ctx) {
let n = 0 / 0; let s = 0; if (n < 1) s += 1; if (!(n < 1)) s += 2; if (n !== n) s += 4; if (n) s += 8; if (!n) s += 16; if (n >= 0 || n <= 0) s += 32; const m = ctx.tick > 3 ? n : 2; if (m > 1) s += 64; else s += 128; if (!(m <= 1)) s += 256; if (m == m) s += 512; s += Math.max(m, 1) > 0 ? 1024 : 0; s += (m | 0) + (m || 5); ctx.hud.score = s;
} }];
