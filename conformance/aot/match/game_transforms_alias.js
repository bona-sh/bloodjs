// filters that read and write the same array through two parameters
const work = new Float32Array(72); function blur(src, dst, k) { for (let i = 0; i < dst.length; i++) dst[i] = ((src[i - 1] || 0) + src[i] * k + (src[i + 1] || 0)) / (k + 2); }
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
blur(t, work, 2); blur(work, t, 3); blur(t, t, 1); let s = 0; for (const v of t) s += v; ctx.hud.score = s;
} }];
