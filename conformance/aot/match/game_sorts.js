// insertion, heap, shell, radix, quick (explicit stack), sorting network
const N = 100;
const src = new Float32Array(N), a = new Float32Array(N), b = new Float32Array(N), ord = new Uint16Array(N), keys = new Uint32Array(N), tmpK = new Uint32Array(N), cnt = new Uint32Array(256), stk = new Int32Array(64);
let seed = 7;
const rnd = () => (seed = Math.imul(seed, 48271) % 2147483647, (seed & 0x7fffffff) / 2147483647);
function insertion(x, n) { for (let i = 1; i < n; i++) { const v = x[i]; let j = i - 1; while (j >= 0 && x[j] > v) { x[j + 1] = x[j]; j--; } x[j + 1] = v; } }
function heapSort(x, n) {
  const sift = 0;
  for (let i = (n >> 1) - 1; i >= 0; i--) down(x, i, n);
  for (let e = n - 1; e > 0; e--) { const t = x[0]; x[0] = x[e]; x[e] = t; down(x, 0, e); }
  return sift;
}
function down(x, i, n) { for (;;) { let c = i * 2 + 1; if (c >= n) return; if (c + 1 < n && x[c + 1] > x[c]) c++; if (x[i] >= x[c]) return; [x[i], x[c]] = [x[c], x[i]]; i = c; } }
function quick(x, n) { let sp = 0; stk[sp++] = 0; stk[sp++] = n - 1;
  while (sp) { let hi = stk[--sp], lo = stk[--sp]; if (lo >= hi) continue; const p = x[(lo + hi) >> 1]; let i = lo, j = hi;
    while (i <= j) { while (x[i] < p) i++; while (x[j] > p) j--; if (i <= j) { const t = x[i]; x[i] = x[j]; x[j] = t; i++; j--; } }
    stk[sp++] = lo; stk[sp++] = j; stk[sp++] = i; stk[sp++] = hi; } }
function radix(n) { for (let sh = 0; sh < 32; sh += 8) { cnt.fill(0); for (let i = 0; i < n; i++) cnt[keys[i] >>> sh & 255]++; let s = 0; for (let i = 0; i < 256; i++) { const c = cnt[i]; cnt[i] = s; s += c; } for (let i = 0; i < n; i++) tmpK[cnt[keys[i] >>> sh & 255]++] = keys[i]; for (let i = 0; i < n; i++) keys[i] = tmpK[i]; } }
function argsort(n) { for (let i = 0; i < n; i++) ord[i] = i; for (let g = n >> 1; g > 0; g >>= 1) for (let i = g; i < n; i++) { const v = ord[i], k = src[v]; let j = i; for (; j >= g && src[ord[j - g]] > k; j -= g) ord[j] = ord[j - g]; ord[j] = v; } }
export const systems = [{ name: "s", run(ctx) {
  for (let i = 0; i < N; i++) { src[i] = rnd() * 100 - 50; a[i] = src[i]; b[i] = src[i]; keys[i] = seed * 2; }
  insertion(a, N); heapSort(b, N); let bad = 0;
  for (let i = 0; i < N; i++) if (a[i] !== b[i]) bad++;
  for (let i = 0; i < N; i++) b[i] = src[i];
  quick(b, N); radix(N); argsort(N);
  for (let i = 0; i < N; i++) { if (a[i] !== b[i] || src[ord[i]] !== a[i]) bad++; if (i && keys[i - 1] > keys[i]) bad++; }
  ctx.hud.score = bad * 1e9 + keys[50] + a[10];
  for (let i = 0; i < ctx.transforms.length; i++) ctx.transforms[i] = a[i] + ord[i];
} }];
