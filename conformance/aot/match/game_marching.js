// union-find + room dungeon + flood fill + marching squares index
const W = 30, H = 20, N = W * H;
const map = new Uint8Array(N), parent = new Int32Array(N), size = new Int32Array(N), stack = new Int32Array(N * 4), label = new Int32Array(N);
let seed = 2463534242;
const next = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed; };
const rint = (n) => next() % n;
function find(a) { while (parent[a] !== a) { parent[a] = parent[parent[a] | 0]; a = parent[a] | 0; } return a; }
function union(a, b) { a = find(a); b = find(b); if (a === b) return false; if (size[a] < size[b]) { const t = a; a = b; b = t; } parent[b] = a; size[a] += size[b]; return true; }
function flood(s, l) { let sp = 0, n = 0; stack[sp++] = s; while (sp > 0) { const c = stack[--sp] | 0; if (c < 0 || c >= N || !map[c] || label[c]) continue; label[c] = l; n++; const x = c % W; if (x > 0) stack[sp++] = c - 1; if (x < W - 1) stack[sp++] = c + 1; stack[sp++] = c - W; stack[sp++] = c + W; } return n; }
export const systems = [{ name: "d", run(ctx) {
  map.fill(0); label.fill(0);
  for (let r = 0; r < 8; r++) { const w = 3 + rint(5), h = 2 + rint(4), x = 1 + rint(W - w - 2), y = 1 + rint(H - h - 2); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) map[j * W + i] = 1; }
  for (let i = 0; i < N; i++) { parent[i] = i; size[i] = 1; }
  let joins = 0;
  for (let i = 0; i < N; i++) { if (!map[i]) continue; if (map[i + 1] && i % W < W - 1) joins += union(i, i + 1); if (map[i + W]) joins += union(i, i + W); }
  let comps = 0, big = 0;
  for (let i = 0; i < N; i++) if (map[i] && !label[i]) { const n = flood(i, ++comps); if (n > big) big = n; }
  let ms = 0; for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) ms = (ms * 5 + (map[y * W + x] | map[y * W + x + 1] << 1 | map[(y + 1) * W + x + 1] << 2 | map[(y + 1) * W + x] << 3)) | 0;
  ctx.hud.score = joins * 1000 + comps * 100 + big; ctx.transforms[0] = ms; ctx.transforms[1] = seed;
} }];
