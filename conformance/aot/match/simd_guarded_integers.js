// integer operations that are only safe under their condition, in the lanes where it fails
// entities: 10
const m = new Int32Array(22), big = new Float64Array(22), o = new Float64Array(22);
let zero = 0;
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  const k = ctx.tick % 2;
  for (let i = 0; i < 22; i++) { m[i] = i % 4 - 1; big[i] = i % 5 === 0 ? 9007199254740991 : i * 1e5; }
  for (let i = 0; i < 22; i++) { if (m[i] !== 0) { o[i] = (100 % m[i]) * 0.5 + o[i] * 0.25 + i * 1.5; } }
  for (let i = 0; i < 22; i++) { const x = Math.floor(big[i]); if (x >= 0 && x < 1e6) { o[i] = o[i] * 0.5 + (x * 1000 + 7) * 0.001 + x * x * 1e-9; } }
  for (let i = 0; i < 22; i++) { if (k !== 0) { o[i] = o[i] * 0.5 + (i % k) * 2 + i * 0.25; } }
  for (let i = 0; i < 22; i++) { if (zero !== 0 && o[i] > 0) { o[i] = (i % zero) * 0.5 + o[i] * 2; } }
  for (let i = 0; i < 22; i++) { t[i] = o[i]; t[i + 30] = o[i] * 0.5 + (m[i] === 0 ? 5 : 100 / m[i]) + 1; }
  for (let i = 0; i < 22; i++) {
    const q = m[i], y = Math.sqrt(o[i] * o[i] + i) / 3 + o[i] * 0.25;
    o[i] = y * 0.5 + (q > 0 ? 100 % q : 0.5) + (k !== 0 ? i % k : 0.25) * 1.5 + i / 3;
  }
  for (let i = 0; i < 22; i++) {
    const x = Math.floor(big[i]), y = Math.sqrt(o[i] * o[i] + i) / 3 + o[i] * 0.25;
    o[i] = y * 0.5 + (x < 1e6 ? x * 9007199254 - 7 : 0.5) * 1e-9 + Math.sqrt(y * y + 1) / 7;
    t[i + 90] = (x < 1e6 && x * 9007199254 > 1e15 ? 1.5 : 2) / 3 + y * 0.125 - o[i] / 9;
  }
  for (let i = 0; i < 22; i++) t[i + 60] = o[i];
  ctx.hud.score = o[3] + o[21];
} }];
