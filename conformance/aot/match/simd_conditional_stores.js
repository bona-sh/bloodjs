// stores under conditions, nested and with else, that leave the other lanes alone
// entities: 16
const life = new Float32Array(27), kind = new Uint8Array(27), hits = new Int32Array(27), e = new Float64Array(27);
let ready = false;
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  if (!ready) { for (let i = 0; i < 27; i++) { life[i] = (i * 7 % 13) * 0.02; kind[i] = i % 5; e[i] = -0; } ready = true; }
  let dead = 0;
  for (let i = 0; i < 27; i++) {
    let l = life[i] - ctx.dt;
    if (l <= 0.05) {
      l = l + 0.21;
      hits[i] = hits[i] + 1.75;
      if (kind[i] > 2) { e[i] = l * 3 - i * 0.5 + 1; kind[i] = i * 100.5 - l; } else { e[i + 0] = e[i] * 0.5 - l * l * 2; }
      dead++;
    } else if (l > 0.15) {
      e[i] = Math.max(e[i], l * 9.5 - 1) + l / 3 - 0.125;
    } else {
      e[i] -= l * 0.5 + 0.25;
    }
    life[i] = l;
  }
  for (let i = 0; i < 27; i++) { t[i] = life[i]; t[i + 27] = kind[i]; t[i + 54] = hits[i]; t[i + 81] = e[i]; }
  ctx.hud.score = dead;
} }];
