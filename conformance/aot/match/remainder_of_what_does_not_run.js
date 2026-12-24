// Compiled code may compute a remainder early, for operands that JavaScript never divides. Some processors stop there.
const a = new Float64Array(1), u = new Int32Array(1), z = new Int32Array(2);
const A = new Float64Array(256), B = new Float64Array(256);
export const systems = [{ name: 'z', run(ctx) {
  const t = ctx.transforms;
  a[0] = -1e300;
  const x = a[0], y = u[ctx.tick], d = ctx.tick % 2 - 2, e = z[0], n = z[1] - 1;
  u[0] = 7;
  let s = 0;
  for (let i = 0; i < 2; i++) if (x > -9 && x < 9) s += (x | 0) % d;
  for (let i = 0; i < 2; i++) if (y !== undefined) s += y % d;
  for (let i = 0; i < 2; i++) if (e !== 0) s += (y | 0) % e;
  for (let i = 0; i < 6; i++) t[i] = (i - 3) % n;
  t[6] = 1 / (-4 % n); t[7] = 1 / (4 % n); t[8] = 5 % e; t[9] = -7 % d;
  for (let i = 0; i < 256; i++) A[i] = i % 5 === 2 ? -1e300 : i;
  for (let i = 0; i < 256; i++) {
    const v = A[i], w = Math.sqrt(v * v + 1) * 0.5 + Math.abs(v) * 0.25;
    B[i] = w * w - v * 3 + (v > -9 && v < 9 ? (v | 0) % -1 : 1);
  }
  ctx.hud.score = B[2] + s + B[9];
} }];
