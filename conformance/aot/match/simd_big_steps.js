// loop variables, factors and offsets near the limits of what stays an exact integer
// entities: 6
let last = 0;
const o = new Float64Array(16);
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  let k = 0;
  for (let i = 1e12; i < 1e12 + 9e6; i += 1e6) { t[k] = i * 0.5 + (i - 1e12) * 0.25 + (i * 1024 + 3) * 1e-9; k++; }
  for (let i = 0; i < 16; i++) { o[i] = i * 562949953421312 * 0.5 + i * 1048576 + (i * 1048577 - 5) / 3; }
  for (let i = -8; i < 8; i++) { o[i + 8] = o[i + 8] * 0.5 + i * -3 + (i * 0) * 2 + 1 / (i * 0.5); }
  for (let i = 0; i < 16; i++) { if (i < 3) { o[i] = o[i] * 0.25 + i * 3e15 * 0.5 + 1; } }
  for (let i = 8804691353622; i > 8804691353597; i--) {
    const at = 8804691353622 - i;
    t[at + 40] = t[at + 40] * 0.5 + at * 0.25 - 1;
    if (i <= 8804691353608) t[at + 40] = ((i * 1023 + 1) % 4096) * 0.5 + ((i * 1023 + 1) - 9007199254730000) * 0.25;
  }
  for (let i = ctx.tick > 0 ? 1e15 : 0; i < 1e15 + 13; i++) {
    const x = (i < 8e9 ? i * 1048575 + 3 : i * 0.5) - 5e14 + i / 1e15;
    last = last * 0.5 + x;
  }
  t[70] = last;
  let s = 0;
  for (let i = 0; i < 16; i++) { t[i + 20] = o[i]; if (o[i] < 1e18) s = s * 0.5 + o[i]; }
  ctx.hud.score = s;
} }];
