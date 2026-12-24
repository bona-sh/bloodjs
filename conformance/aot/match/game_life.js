// game of life, wrap-around, two buffers swapped by flag + bit packed variant
const W = 32, H = 32;
const A = new Uint8Array(W * H), B = new Uint8Array(W * H);
let flip = false;
const rows = new Uint32Array(H), next = new Uint32Array(H);
let s = 0x12345678 | 0;
function xs() { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s >>> 0; }
for (let i = 0; i < W * H; i++) A[i] = xs() & 1;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A[y * W + x]) rows[y] |= 1 << x;
function lifeStep(src, dst) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) n += src[((y + dy + H) % H) * W + ((x + dx + W) % W)];
    dst[y * W + x] = n === 3 || (n === 2 && src[y * W + x]) ? 1 : 0;
  }
}
const rol = (v, n) => (v << n | v >>> (32 - n)) >>> 0;
function bitStep() {
  for (let y = 0; y < H; y++) {
    const u = rows[(y + H - 1) & 31], c = rows[y], d = rows[(y + 1) & 31];
    let ones = 0, twos = 0, fours = 0;
    for (let k = 0; k < 8; k++) {
      const v = k === 0 ? rol(u, 1) : k === 1 ? u : k === 2 ? rol(u, 31) : k === 3 ? rol(c, 1) : k === 4 ? rol(c, 31) : k === 5 ? rol(d, 1) : k === 6 ? d : rol(d, 31);
      const c1 = ones & v; ones ^= v; const c2 = twos & c1; twos ^= c1; fours |= c2;
    }
    next[y] = twos & ~fours & (ones | c);
  }
  for (let y = 0; y < H; y++) rows[y] = next[y];
}
function popcount(v) { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; }
export const systems = [{ name: "life", run(ctx) {
  if (flip) lifeStep(B, A); else lifeStep(A, B);
  flip = !flip;
  bitStep();
  let a = 0, b = 0;
  for (let i = 0; i < W * H; i++) a += flip ? B[i] : A[i];
  for (let y = 0; y < H; y++) b += popcount(rows[y]);
  ctx.hud.score = a * 10000 + b;
  for (let i = 0; i < 6; i++) { ctx.transforms[i * 12] = rows[i]; ctx.transforms[i * 12 + 1] = rows[i] | 0; }
} }];
