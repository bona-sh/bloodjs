// NaN, both zeros, infinities and undefined next to each other in one chunk
// entities: 14
const v = new Float64Array([0, -0, NaN, Infinity, -Infinity, 1.5, -1.5, 2.5, -2.5, 0.5, -0.5, 5e-324, 1e300, -1e300, 0.49999999999999994, 4503599627370497, -0.2, 3]);
const w = new Float64Array([-0, 0, 1, NaN, 2, -0, 0, -1, Infinity, -Infinity, 1e-300, 7, -7, 1e300, 0.1, 0.2, NaN, -3]);
const o = new Float64Array(18);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  let s = 0;
  for (let r = 0; r < 18; r++) {
    const c = w[r];
    for (let i = 0; i < 18; i++) {
      const x = v[i];
      const y = Math.min(x, c) * 0.5 + Math.max(x, w[i]);
      const z = Math.round(x) + Math.floor(x) * 2 + Math.ceil(c) + Math.trunc(x) - Math.sign(x);
      const q = (x || c) - (x && c) + (x < c ? -x : +c) + (x === c ? 1 : 0) + (x !== c ? 2 : 0);
      o[i] = 1 / (Math.min(x, w[i]) * 0 + (x < 1e9 ? x : 1)) + Math.abs(y) + Math.sqrt(Math.abs(z)) + Math.fround(q);
      t[i] = 1 / Math.max(x, w[i]);
      t[i + 18] = 1 / Math.min(x, w[i]);
      t[i + 36] = 1 / Math.round(x);
      t[i + 54] = 1 / Math.ceil(x);
      t[i + 72] = 1 / Math.sign(x);
      t[i + 90] = 1 / -x;
      t[i + 108] = z;
      t[i + 126] = q;
      t[i + 144] = y;
    }
    for (let i = 0; i < 18; i++) if (o[i] < 1e100) s = s * 0.5 + o[i];
  }
  ctx.hud.score = s;
} }];
