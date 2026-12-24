// sin, cos, atan2 and hypot in lanes with ordinary, huge and special arguments
// entities: 14
const v = new Float64Array([0, -0, 1, -1, 0.785398163397448, 1.5707963267948966, 3.141592653589793, -4.71238898038469, 100, -12345.678, 67108863, 67108865, 1e22, NaN, Infinity, 1e-9, -3e-310, 0.3, 2.5, 1e200, -1e200, 6.5]);
const o = new Float64Array(22);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  let s = 0;
  for (let r = 0; r < 22; r++) {
    const c = v[r] * ctx.tick;
    for (let i = 0; i < 22; i++) o[i] = Math.atan2(v[i], c) * 57.29578 + Math.hypot(v[i], c) * 0.5;
    for (let i = 0; i < 22; i++) if (o[i] < 1e100) s = s * 0.5 + o[i];
  }
  for (let i = 0; i < 22; i++) {
    const x = v[i] * 0.5 + ctx.time;
    t[i] = Math.sin(v[i]); t[i + 22] = Math.cos(v[i]); t[i + 44] = Math.sin(x) * 2 + Math.cos(x); t[i + 66] = Math.hypot(v[i], x);
    if (v[i] > 0.5) t[i + 88] = Math.atan2(v[i], x) + Math.sin(i * 0.1);
  }
  for (let i = 0; i < 22; i++) t[i + 110] = Math.hypot(v[i] * 1e-160, v[21 - i] * -3e-161) * 1e157 + Math.hypot(v[i] * 1e160, 1e159) * 1e-157;
  ctx.hud.score = s;
} }];
