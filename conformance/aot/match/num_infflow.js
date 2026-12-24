// infinities through comparisons, % and clz32
export const systems = [{ name: "s", run(ctx) {
let n = 1 / 0; let s = 0; const m = ctx.tick > 3 ? n : ctx.tick > 1 ? -n : 7; if (m > 1e308) s += 1; if (m < 10) s += 2; if (m === n) s += 4; s += m === Math.floor(m) ? 8 : 0; s += (m | 0) + (m % 5 || 0) + Math.min(m, 3) * 0 || 0; s += 5 % m; s += m - m === 0 ? 16 : 0; s += Math.sign(m) + Math.clz32(m); ctx.hud.score = s;
} }];
