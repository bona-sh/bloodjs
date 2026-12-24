// Math.min and Math.max with zeros of both signs and NaN, on either side; 1 / x shows the sign
// entities: 6
const a = new Float64Array(24), b = new Float64Array(24), o = new Float64Array(24), n = new Int32Array(24);
const V = new Float64Array([0, -0, NaN, 1, -1, Infinity, -Infinity, 0, -0]);
function see(x) { return x !== x ? 0.125 : 1 / x > 1e9 ? 3 : 1 / x < -1e9 ? 5 : x > 1e9 ? 7 : x < -1e9 ? 11 : x; }
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms, k = ctx.tick;
  for (let i = 0; i < 24; i++) { a[i] = V[(i + k) % 9]; b[i] = V[(i * 4 + (i >> 3) + k) % 9]; n[i] = i % 3 - 1; }
  let s = 0;
  for (let i = 0; i < 24; i++) { if (i % 5 !== 4) o[i] = Math.min(a[i], b[i]); }
  for (let i = 0; i < 24; i++) t[i] = see(o[i]);
  for (let i = 0; i < 24; i++) { if (i % 5 !== 4) o[i] = Math.max(a[i], b[i]); }
  for (let i = 0; i < 24; i++) t[i + 24] = see(o[i]);
  for (let i = 0; i < 24; i++) { if (i % 5 !== 4) o[i] = Math.max(0, a[i]); }
  for (let i = 0; i < 24; i++) t[i + 48] = see(o[i]);
  for (let i = 0; i < 24; i++) { if (i % 5 !== 4) o[i] = Math.min(b[i], 0); }
  for (let i = 0; i < 24; i++) s = s * 3 % 1000003 + see(o[i]);
  for (let i = 0; i < 24; i++) { if (i % 5 !== 4) o[i] = Math.max(b[i], -0); }
  for (let i = 0; i < 24; i++) s = s * 3 % 1000003 + see(o[i]);
  for (let i = 0; i < 24; i++) { if (i % 5 !== 4) o[i] = Math.min(-0, a[i]); }
  for (let i = 0; i < 24; i++) s = s * 3 % 1000003 + see(o[i]);
  for (let i = 0; i < 24; i++) { if (i % 5 !== 4) o[i] = Math.max(-1, Math.min(1, a[i]), n[i]); }
  for (let i = 0; i < 24; i++) s = s * 3 % 1000003 + see(o[i]);
  for (let i = 0; i < 24; i++) { if (i % 5 !== 4) o[i] = Math.min(n[i], a[i], b[i]); }
  for (let i = 0; i < 24; i++) s = s * 3 % 1000003 + see(o[i]);
  ctx.hud.score = s;
} }];
