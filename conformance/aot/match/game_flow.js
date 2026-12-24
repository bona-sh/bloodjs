// BFS flow field with ring queue; agents follow it
const W = 24, H = 16, N = W * H, INF = 0xffff;
const dist = new Uint16Array(N), blocked = new Uint8Array(N), q = new Int32Array(N), fx = new Float32Array(N), fy = new Float32Array(N);
const A = 20, ax = new Float32Array(A), ay = new Float32Array(A);
const OFFS = [1, -1, W, -W];
let dirty = true, goal = 0;
for (let i = 0; i < A; i++) { ax[i] = 1.5 + (i % 5); ay[i] = 1.5 + (i / 5 | 0); }
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || (x % 6 === 5 && y % 5 !== 2)) blocked[y * W + x] = 1;
function rebuild() {
  dist.fill(INF); let head = 0, tail = 0;
  dist[goal] = 0; q[tail++] = goal;
  while (head < tail) {
    const c = q[head++], nd = dist[c] + 1;
    for (let k = 0; k < 4; k++) { const n = c + OFFS[k]; if (n < 0 || n >= N || blocked[n] || dist[n] <= nd) continue; dist[n] = nd; if (tail < N) q[tail++] = n; }
  }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; let best = dist[i], bx = 0, by = 0;
    if (dist[i + 1] < best) { best = dist[i + 1]; bx = 1; by = 0; }
    if (dist[i - 1] < best) { best = dist[i - 1]; bx = -1; by = 0; }
    if (dist[i + W] < best) { best = dist[i + W]; bx = 0; by = 1; }
    if (dist[i - W] < best) { best = dist[i - W]; bx = 0; by = -1; }
    fx[i] = bx; fy[i] = by;
  }
}
export const systems = [{ name: "flow", run(ctx) {
  if (ctx.tick % 3 === 1) { goal = (H - 3) * W + W - 2 - ctx.tick; dirty = true; }
  if (dirty) { rebuild(); dirty = false; }
  for (let s = 0; s < 20; s++) for (let i = 0; i < A; i++) { const c = Math.floor(ay[i]) * W + Math.floor(ax[i]); ax[i] += fx[c] * 0.1; ay[i] += fy[c] * 0.1; }
  let sum = 0; for (const d of dist) sum += d === INF ? 0 : d;
  ctx.hud.score = sum;
  for (let i = 0; i < 6; i++) { ctx.transforms[i * 12] = ax[i * 3]; ctx.transforms[i * 12 + 1] = ay[i * 3]; }
} }];
