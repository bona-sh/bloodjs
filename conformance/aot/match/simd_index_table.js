// elements chosen by a table of indices, and by indices that only some lanes may use
// entities: 14
const at = new Uint16Array(26), a = new Float64Array(20), o = new Float64Array(26), link = new Int32Array(26);
let ready = false;
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  if (!ready) { for (let i = 0; i < 26; i++) { at[i] = i * 11 % 26; link[i] = i * 7 % 26 - 3; } for (let i = 0; i < 20; i++) a[i] = i * i * 0.1; ready = true; }
  for (let i = 0; i < 26; i++) {
    const k = at[i];
    if (k < 20) { o[i] = a[k] * 0.5 + o[i] * 0.25 + 1; t[i] = a[k] * 3 - 0.5; } else { t[i] = k * 0.5 + 0.25; }
  }
  for (let i = 0; i < 26; i++) {
    const j = link[i];
    const v = j >= 0 && j < 20 ? a[j] * 2 - 0.25 : j * 0.5 - 100;
    t[i + 30] = v * 0.5 + o[i] / 3;
  }
  for (let i = 0; i < 26; i++) { const b = (at[i] % 13) * 12 + 3; const dx = t[b] - t[i * 6 + 2], dy = t[b + 1] - t[i * 6 + 3]; o[i] = o[i] * 0.5 + Math.sqrt(dx * dx + dy * dy); }
  for (let i = 0; i < 20; i++) a[at[i] % 20] += o[i] * 0.125 + 0.5;
  let s = 0;
  for (let i = 0; i < 26; i++) s = s * 0.5 + o[i];
  ctx.hud.score = s;
} }];
