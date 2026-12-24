// verlet rope + cloth with constraints and pinned points
const W = 10, H = 8, N = W * H;
const x = new Float32Array(N), y = new Float32Array(N), z = new Float32Array(N), ox = new Float32Array(N), oy = new Float32Array(N), oz = new Float32Array(N), pinned = new Uint8Array(N);
const REST = 0.25, ITER = 5, G = -9.8, DAMP = 0.99;
function reset() { for (let j = 0; j < H; ++j) for (let i = 0; i < W; ++i) { const k = j * W + i; x[k] = ox[k] = i * REST; y[k] = oy[k] = -j * REST; z[k] = oz[k] = 0; pinned[k] = j === 0 && i % 3 === 0; } }
reset();
function satisfy(a, b, rest) {
  let dx = x[b] - x[a], dy = y[b] - y[a], dz = z[b] - z[a];
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
  const diff = (d - rest) / d;
  const wa = pinned[a] ? 0 : pinned[b] ? 1 : 0.5, wb = pinned[b] ? 0 : pinned[a] ? 1 : 0.5;
  dx *= diff; dy *= diff; dz *= diff;
  x[a] += dx * wa; y[a] += dy * wa; z[a] += dz * wa;
  x[b] -= dx * wb; y[b] -= dy * wb; z[b] -= dz * wb;
}
export const systems = [{ name: "cloth", run(ctx) {
  const { dt, transforms: t } = ctx;
  const windZ = (ctx.tick & 1 ? 1 : -1) * 3;
  for (let i = 0; i < N; i++) {
    if (pinned[i]) continue;
    const vx = (x[i] - ox[i]) * DAMP, vy = (y[i] - oy[i]) * DAMP, vz = (z[i] - oz[i]) * DAMP;
    ox[i] = x[i]; oy[i] = y[i]; oz[i] = z[i];
    x[i] += vx; y[i] += vy + G * dt * dt; z[i] += vz + windZ * dt * dt;
  }
  for (let it = 0; it < ITER; it++) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    if (i + 1 < W) satisfy(k, k + 1, REST);
    if (j + 1 < H) satisfy(k, k + W, REST);
    if (i + 1 < W && j + 1 < H) satisfy(k, k + W + 1, REST * Math.SQRT2);
  }
  let e = 0;
  for (let i = 0; i < N; i++) e += x[i] * 3 + y[i] * 5 + z[i] * 7;
  ctx.hud.score = e;
  for (let i = 0; i * 12 + 2 < t.length; i++) { const k = N - 1 - i; t[i * 12] = x[k]; t[i * 12 + 1] = y[k]; t[i * 12 + 2] = z[k]; }
} }];
