// loops whose iterations read what others wrote, at every distance around a chunk of four
// entities: 30
const a0 = new Float64Array(40), b0 = new Float64Array(40);
const a1 = new Float64Array(40), b1 = new Float64Array(40);
const a2 = new Float64Array(40), b2 = new Float64Array(40);
const a3 = new Float64Array(40), b3 = new Float64Array(40);
const a4 = new Float64Array(40), b4 = new Float64Array(40);
const a5 = new Float64Array(40), b5 = new Float64Array(40);
const a6 = new Float64Array(40), b6 = new Float64Array(40);
const a7 = new Float64Array(40), b7 = new Float64Array(40);
let ready = false;
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  if (!ready) { for (let i = 0; i < 40; i++) {
    a0[i] = i * 0.37 + 0; b0[i] = 5 - i * 0.11 * 1;
    a1[i] = i * 0.37 + 1; b1[i] = 5 - i * 0.11 * 2;
    a2[i] = i * 0.37 + 2; b2[i] = 5 - i * 0.11 * 3;
    a3[i] = i * 0.37 + 3; b3[i] = 5 - i * 0.11 * 4;
    a4[i] = i * 0.37 + 4; b4[i] = 5 - i * 0.11 * 5;
    a5[i] = i * 0.37 + 5; b5[i] = 5 - i * 0.11 * 6;
    a6[i] = i * 0.37 + 6; b6[i] = 5 - i * 0.11 * 7;
    a7[i] = i * 0.37 + 7; b7[i] = 5 - i * 0.11 * 8;
  } ready = true; }
  for (let i = 6; i < 34; i++) { a0[i + 0] = a0[i] * 0.99 + b0[i] * 0.5 - 0.25; b0[i - 0] = b0[i] * 0.5 + a0[i] * 0.125 + 1.5; }
  for (let i = 6; i < 34; i++) { a1[i + 1] = a1[i] * 0.99 + b1[i] * 0.5 - 0.25; b1[i - 1] = b1[i] * 0.5 + a1[i] * 0.125 + 1.5; }
  for (let i = 6; i < 34; i++) { a2[i + 2] = a2[i] * 0.99 + b2[i] * 0.5 - 0.25; b2[i - 2] = b2[i] * 0.5 + a2[i] * 0.125 + 1.5; }
  for (let i = 6; i < 34; i++) { a3[i + 3] = a3[i] * 0.99 + b3[i] * 0.5 - 0.25; b3[i - 3] = b3[i] * 0.5 + a3[i] * 0.125 + 1.5; }
  for (let i = 6; i < 34; i++) { a4[i + 4] = a4[i] * 0.99 + b4[i] * 0.5 - 0.25; b4[i - 4] = b4[i] * 0.5 + a4[i] * 0.125 + 1.5; }
  for (let i = 6; i < 34; i++) { a5[i + 5] = a5[i] * 0.99 + b5[i] * 0.5 - 0.25; b5[i - 5] = b5[i] * 0.5 + a5[i] * 0.125 + 1.5; }
  for (let i = 6; i < 34; i++) { a6[i + 6] = a6[i] * 0.99 + b6[i] * 0.5 - 0.25; b6[i - 6] = b6[i] * 0.5 + a6[i] * 0.125 + 1.5; }
  for (let i = 6; i < 34; i++) { a7[i + 7] = a7[i] * 0.99 + b7[i] * 0.5 - 0.25; b7[i - 6] = b7[i] * 0.5 + a7[i] * 0.125 + 1.5; }
  for (let i = 33; i >= 6; i--) { const v = a0[i - 0] * 0.75 + 0.5; a0[i] = v - b0[i] * 0.25; b0[i] = a0[i + 0] * 0.5 + v; }
  for (let i = 33; i >= 6; i--) { const v = a1[i - 1] * 0.75 + 0.5; a1[i] = v - b1[i] * 0.25; b1[i] = a1[i + 1] * 0.5 + v; }
  for (let i = 33; i >= 6; i--) { const v = a2[i - 2] * 0.75 + 0.5; a2[i] = v - b2[i] * 0.25; b2[i] = a2[i + 2] * 0.5 + v; }
  for (let i = 33; i >= 6; i--) { const v = a3[i - 3] * 0.75 + 0.5; a3[i] = v - b3[i] * 0.25; b3[i] = a3[i + 3] * 0.5 + v; }
  for (let i = 33; i >= 6; i--) { const v = a4[i - 4] * 0.75 + 0.5; a4[i] = v - b4[i] * 0.25; b4[i] = a4[i + 4] * 0.5 + v; }
  for (let i = 33; i >= 6; i--) { const v = a5[i - 5] * 0.75 + 0.5; a5[i] = v - b5[i] * 0.25; b5[i] = a5[i + 5] * 0.5 + v; }
  for (let i = 33; i >= 6; i--) { const v = a6[i - 6] * 0.75 + 0.5; a6[i] = v - b6[i] * 0.25; b6[i] = a6[i + 6] * 0.5 + v; }
  for (let i = 33; i >= 6; i--) { const v = a7[i - 6] * 0.75 + 0.5; a7[i] = v - b7[i] * 0.25; b7[i] = a7[i + 0] * 0.5 + v; }
  let s = 0;
  for (let i = 0; i < 40; i++) {
    t[i * 8 + 0] = a0[i]; s = s * 0.5 + b0[i];
    t[i * 8 + 1] = a1[i]; s = s * 0.5 + b1[i];
    t[i * 8 + 2] = a2[i]; s = s * 0.5 + b2[i];
    t[i * 8 + 3] = a3[i]; s = s * 0.5 + b3[i];
    t[i * 8 + 4] = a4[i]; s = s * 0.5 + b4[i];
    t[i * 8 + 5] = a5[i]; s = s * 0.5 + b5[i];
    t[i * 8 + 6] = a6[i]; s = s * 0.5 + b6[i];
    t[i * 8 + 7] = a7[i]; s = s * 0.5 + b7[i];
  }
  ctx.hud.score = s;
} }];
