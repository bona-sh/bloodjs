// out-of-range array reads in arithmetic, comparisons, || and ??
const a = [1, 2, 3];
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
const v = a[ctx.tick]; ctx.hud.score = (v > 0 ? 1 : 0) + (v == null ? 10 : 0) + (v === undefined ? 100 : 0) + (v + 1 > 0 ? 1000 : 0) + (v || 5) + ((v ?? 7) * 0.01); a[3 + ctx.tick] ; const w = v | 0; t[0] = w; t[1] = v; t[2] = v === undefined ? 0 : v * 2;
} }];
