// mulberry32, xorshift128, LCG48 with split, splitmix, sfc32, PCG-ish
let a = 0xdeadbeef;
function mulberry32() { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const st = new Uint32Array([1, 2, 3, 4]);
function xs128() { let t = st[3]; const s = st[0]; st[3] = st[2]; st[2] = st[1]; st[1] = s; t ^= t << 11; t ^= t >>> 8; return st[0] = t ^ s ^ (s >>> 19); }
let hi = 0x5DEEC, lo = 0x66D;
function lcg() { let l = lo * 0xE66D + 0xB, h = hi * 0xE66D + lo * 0x5DEEC + (l / 16777216 | 0); lo = l % 16777216; hi = h % 16777216; return (hi * 16777216 + lo) / 281474976710656; }
let sa = 1, sb = 2, sc = 3, sd = 4;
function sfc32() { sa >>>= 0; sb >>>= 0; sc >>>= 0; sd >>>= 0; let t = (sa + sb) | 0; sa = sb ^ sb >>> 9; sb = sc + (sc << 3) | 0; sc = (sc << 21 | sc >>> 11); sd = sd + 1 | 0; t = t + sd | 0; sc = sc + t | 0; return (t >>> 0) / 4294967296; }
let pcg = 0;
function pcgNext() { const old = pcg; pcg = Math.imul(old, 747796405) + 2891336453 >>> 0; const w = Math.imul((old >>> ((old >>> 28) + 4)) ^ old, 277803737); return ((w >>> 22) ^ w) >>> 0; }
const range = (lo, hi) => lo + Math.floor(mulberry32() * (hi - lo + 1));
export const systems = [{ name: "p", run(ctx) {
  let acc = 0;
  for (let i = 0; i < 100; i++) { acc += mulberry32(); acc += xs128() % 97; acc -= lcg(); acc += sfc32(); acc += pcgNext() / 65536; }
  ctx.hud.score += acc;
  const t = ctx.transforms;
  for (let i = 0; i < t.length; i += 12) { t[i] = range(-5, 5); t[i + 1] = mulberry32() * 2 - 1; t[i + 2] = xs128(); t[i + 3] = lcg(); t[i + 4] = sfc32(); t[i + 5] = pcgNext(); }
} }];
