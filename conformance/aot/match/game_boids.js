// boids with a counting-sort spatial grid
const MAX = 64, CELL = 1.5, GW = 16, GH = 16, HALF = GW * CELL / 2;
const cfg = { sep: 0.05, ali: 0.08, coh: 0.01, maxSpeed: 4, view: 1.5 };
const px = new Float32Array(MAX), py = new Float32Array(MAX), vx = new Float32Array(MAX), vy = new Float32Array(MAX);
const cellStart = new Int32Array(GW * GH + 1), cellItems = new Uint16Array(MAX), cellOf = new Int32Array(MAX);
let seeded = false, seed = 1234;
function rnd() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function cellIndex(x, y) {
  const cx = clamp(Math.floor((x + HALF) / CELL), 0, GW - 1);
  const cy = clamp(Math.floor((y + HALF) / CELL), 0, GH - 1);
  return cy * GW + cx;
}
function buildGrid() {
  cellStart.fill(0);
  for (let i = 0; i < MAX; i++) { const c = cellIndex(px[i], py[i]); cellOf[i] = c; cellStart[c]++; }
  let sum = 0;
  for (let c = 0; c <= GW * GH; c++) { const n = cellStart[c]; cellStart[c] = sum; sum += n; }
  for (let i = 0; i < MAX; i++) cellItems[cellStart[cellOf[i]]++] = i;
  for (let c = GW * GH; c > 0; c--) cellStart[c] = cellStart[c - 1];
  cellStart[0] = 0;
}
function step(dt) {
  let pairs = 0;
  for (let i = 0; i < MAX; i++) {
    let sx = 0, sy = 0, ax = 0, ay = 0, cx = 0, cy = 0, n = 0;
    const c = cellOf[i], gx = c % GW, gy = (c / GW) | 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const nx = gx + ox, ny = gy + oy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const k = ny * GW + nx;
      for (let s = cellStart[k], e = cellStart[k + 1]; s < e; s++) {
        const j = cellItems[s];
        if (j === i) continue;
        const dx = px[j] - px[i], dy = py[j] - py[i], d2 = dx * dx + dy * dy;
        if (d2 > cfg.view * cfg.view || d2 === 0) continue;
        const d = Math.sqrt(d2);
        sx -= dx / d; sy -= dy / d; ax += vx[j]; ay += vy[j]; cx += px[j]; cy += py[j]; n++; pairs++;
      }
    }
    if (n > 0) {
      vx[i] += sx * cfg.sep + (ax / n - vx[i]) * cfg.ali + (cx / n - px[i]) * cfg.coh;
      vy[i] += sy * cfg.sep + (ay / n - vy[i]) * cfg.ali + (cy / n - py[i]) * cfg.coh;
    }
    const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    if (sp > cfg.maxSpeed) { vx[i] *= cfg.maxSpeed / sp; vy[i] *= cfg.maxSpeed / sp; }
  }
  for (let i = 0; i < MAX; i++) {
    px[i] += vx[i] * dt; py[i] += vy[i] * dt;
    if (px[i] > HALF) px[i] -= 2 * HALF; else if (px[i] < -HALF) px[i] += 2 * HALF;
    if (py[i] > HALF) py[i] -= 2 * HALF; else if (py[i] < -HALF) py[i] += 2 * HALF;
  }
  return pairs;
}
export const systems = [{ name: "boids", run(ctx) {
  if (!seeded) { seeded = true; for (let i = 0; i < MAX; i++) { px[i] = rnd() * 8 - 4; py[i] = rnd() * 8 - 4; vx[i] = rnd() * 2 - 1; vy[i] = rnd() * 2 - 1; } }
  buildGrid();
  const p = step(ctx.dt);
  ctx.hud.score += p;
  const t = ctx.transforms;
  const n = Math.min(MAX, t.length / 12 | 0);
  for (let i = 0; i < n; i++) { const o = i * 12; t[o] = px[i]; t[o + 1] = py[i]; t[o + 3] = vx[i]; t[o + 4] = vy[i]; }
} }];
