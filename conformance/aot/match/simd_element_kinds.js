// every element kind stored from fractions, huge numbers and NaN, and read back
// entities: 20
const k0 = new Float32Array(21);
const k1 = new Float64Array(21);
const k2 = new Int32Array(21);
const k3 = new Uint32Array(21);
const k4 = new Uint16Array(21);
const k5 = new Uint8Array(21);
const x = new Float64Array(21);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 21; i++) x[i] = i === 5 ? NaN : i === 6 ? Infinity : i === 7 ? -0.4 : i === 8 ? 1e20 : (i - 9) * 1234567.891 * ctx.tick;
  for (let i = 0; i < 21; i++) {
    const v = x[i] * 1.5 + 0.75 - x[i] / 3;
    k0[i] = v;
    k1[i] = v;
    k2[i] = v;
    k3[i] = v;
    k4[i] = v;
    k5[i] = v;
  }
  for (let i = 0; i < 21; i++) {
    t[i * 6 + 0] = k0[i] * 0.5 + k1[i] * 0.25;
    t[i * 6 + 1] = k1[i] * 0.5 + k2[i] * 0.25;
    t[i * 6 + 2] = k2[i] * 0.5 + k3[i] * 0.25;
    t[i * 6 + 3] = k3[i] * 0.5 + k4[i] * 0.25;
    t[i * 6 + 4] = k4[i] * 0.5 + k5[i] * 0.25;
    t[i * 6 + 5] = k5[i] * 0.5 + k0[i] * 0.25;
  }
  for (let i = 0; i < 21; i++) { k2[i] = x[i] > 0; k5[i] = x[i] > 1e6 || x[i] < -1e6; k3[i] = -x[i] * 0.5 - 1; t[i + 130] = k2[i] + k5[i] * 0.5 - k3[i] / 7; }
  let s = 0;
  for (let i = 0; i < 21; i++) s = (s + k3[i] * 0.5 + k4[i]) * 0.5;
  ctx.hud.score = s;
} }];
