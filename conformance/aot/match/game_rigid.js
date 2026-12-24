// circles + impulse solver, broadphase by sorting on x
const N = 24;
const x = new Float64Array(N), y = new Float64Array(N), vx = new Float64Array(N), vy = new Float64Array(N), r = new Float64Array(N), im = new Float64Array(N), w = new Float64Array(N), order = new Int32Array(N);
const CFG = { gravity: -9.81, rest: 0.4, iter: 4, bounds: { minX: -3, maxX: 3, minY: 0 }, fric: 0.2 };
let init = 0;
function setup() { for (let i = 0; i < N; i++) { x[i] = (i % 6) - 2.4 + (i * 13 % 7) * 0.05; y[i] = 0.5 + (i / 6 | 0) * 0.8; r[i] = 0.3 + (i % 3) * 0.05; im[i] = i % 11 === 0 ? 0 : 1 / (r[i] * r[i] * Math.PI); order[i] = i; } }
function sortAxis() { for (let i = 1; i < N; i++) { const v = order[i], k = x[v] - r[v]; let j = i - 1; for (; j >= 0; j--) { const o = order[j]; if (x[o] - r[o] <= k) break; order[j + 1] = o; } order[j + 1] = v; } }
function collide(a, b) {
  const dx = x[b] - x[a], dy = y[b] - y[a], rr = r[a] + r[b], d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr || im[a] + im[b] === 0) return 0;
  const d = Math.sqrt(d2), nx = d > 1e-9 ? dx / d : 1, ny = d > 1e-9 ? dy / d : 0, pen = rr - d, imSum = im[a] + im[b];
  const corr = Math.max(pen - 0.01, 0) / imSum * 0.4;
  x[a] -= nx * corr * im[a]; y[a] -= ny * corr * im[a]; x[b] += nx * corr * im[b]; y[b] += ny * corr * im[b];
  const rvx = vx[b] - vx[a], rvy = vy[b] - vy[a], vn = rvx * nx + rvy * ny;
  if (vn > 0) return 1;
  const j = -(1 + CFG.rest) * vn / imSum;
  vx[a] -= j * nx * im[a]; vy[a] -= j * ny * im[a]; vx[b] += j * nx * im[b]; vy[b] += j * ny * im[b];
  const tx = -ny, ty = nx, vt = rvx * tx + rvy * ty; let jt = -vt / imSum; const mx = j * CFG.fric; jt = Math.min(Math.max(jt, -mx), mx);
  vx[a] -= jt * tx * im[a]; vy[a] -= jt * ty * im[a]; vx[b] += jt * tx * im[b]; vy[b] += jt * ty * im[b]; w[a] += jt; w[b] -= jt;
  return 1;
}
export const systems = [{ name: "p", run(ctx) {
  if (!init) { setup(); init = 1; }
  let contacts = 0;
  for (let sub = 0; sub < 8; sub++) {
    for (let i = 0; i < N; i++) if (im[i] > 0) { vy[i] += CFG.gravity * ctx.dt; x[i] += vx[i] * ctx.dt; y[i] += vy[i] * ctx.dt; }
    sortAxis();
    for (let it = 0; it < CFG.iter; it++) for (let i = 0; i < N; i++) { const a = order[i], right = x[a] + r[a]; for (let j = i + 1; j < N; j++) { const b = order[j]; if (x[b] - r[b] > right) break; contacts += collide(a, b); } }
    for (let i = 0; i < N; i++) { if (y[i] < CFG.bounds.minY + r[i]) { y[i] = CFG.bounds.minY + r[i]; if (vy[i] < 0) vy[i] *= -CFG.rest; } if (x[i] < CFG.bounds.minX) { x[i] = CFG.bounds.minX; vx[i] = -vx[i]; } else if (x[i] > CFG.bounds.maxX) { x[i] = CFG.bounds.maxX; vx[i] = -vx[i]; } }
  }
  let e = 0; for (let i = 0; i < N; i++) e += vx[i] * vx[i] + vy[i] * vy[i] + w[i];
  ctx.hud.score = contacts * 100 + e;
  for (let i = 0; i < 6; i++) { ctx.transforms[i * 12] = x[i]; ctx.transforms[i * 12 + 1] = y[i]; }
} }];
