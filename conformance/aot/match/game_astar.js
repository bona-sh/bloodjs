// A* with binary heap on typed arrays
const W = 20, H = 15, N = W * H;
const walls = new Uint8Array(N), g = new Float32Array(N), f = new Float32Array(N), from = new Int32Array(N), closed = new Uint8Array(N), inHeap = new Uint8Array(N);
const heap = new Int32Array(N * 8);
let heapSize = 0;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
function idx(x, y) { return y * W + x; }
function push(n) {
  let i = heapSize++;
  while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[n]) break; heap[i] = heap[p]; i = p; }
  heap[i] = n;
}
function pop() {
  const top = heap[0], last = heap[--heapSize];
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= heapSize) break;
    if (c + 1 < heapSize && f[heap[c + 1]] < f[heap[c]]) c++;
    if (f[heap[c]] >= f[last]) break;
    heap[i] = heap[c]; i = c;
  }
  heap[i] = last;
  return top;
}
function h(a, b) { const dx = Math.abs(a % W - b % W), dy = Math.abs((a / W | 0) - (b / W | 0)); return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy); }
function search(s, e) {
  g.fill(Infinity); f.fill(Infinity); from.fill(-1); closed.fill(0); heapSize = 0;
  g[s] = 0; f[s] = h(s, e); push(s);
  while (heapSize > 0) {
    const cur = pop();
    if (cur === e) return g[e];
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % W, cy = (cur - cx) / W;
    for (let d = 0; d < 8; d++) {
      const nx = cx + DX[d], ny = cy + DY[d];
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const n = idx(nx, ny);
      if (walls[n] || closed[n]) continue;
      const ng = g[cur] + (d < 4 ? 1 : Math.SQRT2);
      if (ng < g[n]) { g[n] = ng; f[n] = ng + h(n, e); from[n] = cur; push(n); }
    }
  }
  return -1;
}
export const systems = [{ name: "a", run({ transforms: t, tick, hud }) {
  walls.fill(0);
  for (let i = 0; i < N; i++) if ((Math.imul(i + tick * 7, 2654435761) >>> 28) < 4) walls[i] = 1;
  walls[0] = 0; walls[N - 1] = 0;
  const c = search(0, N - 1);
  hud.score = c;
  let n = N - 1, k = 0;
  while (n >= 0 && k < 6) { t[k * 12] = n % W; t[k * 12 + 1] = Math.floor(n / W); n = from[n]; k++; }
} }];
