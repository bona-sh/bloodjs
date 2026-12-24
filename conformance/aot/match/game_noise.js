// perlin fbm + integer value noise terrain from a permutation table
const P = new Uint8Array(512);
function initPerm(seed) { for (let i = 0; i < 256; i++) P[i] = i; for (let i = 255; i > 0; i--) { seed = (seed * 16807) % 2147483647; const j = seed % (i + 1); const t = P[i]; P[i] = P[j]; P[j] = t; } for (let i = 0; i < 256; i++) P[i + 256] = P[i]; }
initPerm(42);
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
function grad(h, x, y, z) { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v); }
function noise(x, y, z) {
  const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
  x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
  const u = fade(x), v = fade(y), w = fade(z);
  const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
  return lerp(lerp(lerp(grad(P[AA], x, y, z), grad(P[BA], x - 1, y, z), u), lerp(grad(P[AB], x, y - 1, z), grad(P[BB], x - 1, y - 1, z), u), v),
    lerp(lerp(grad(P[AA + 1], x, y, z - 1), grad(P[BA + 1], x - 1, y, z - 1), u), lerp(grad(P[AB + 1], x, y - 1, z - 1), grad(P[BB + 1], x - 1, y - 1, z - 1), u), v), w);
}
function fbm(x, y, z, oct) { let a = 1, f = 1, s = 0, n = 0; for (let o = 0; o < oct; o++) { s += a * noise(x * f, y * f, z * f); n += a; a *= 0.5; f *= 2; } return s / n; }
function value2(ix, iy) { let n = ix * 374761393 + iy * 668265263; n = (n ^ (n >> 13)) * 1274126177; return ((n ^ (n >> 16)) >>> 0) / 4294967295; }
function smooth(x, y) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy; const a = value2(ix, iy), b = value2(ix + 1, iy), c = value2(ix, iy + 1), d = value2(ix + 1, iy + 1); const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
export const systems = [{ name: "n", run(ctx) {
  const t = ctx.transforms; let s = 0;
  for (let i = 0; i < t.length / 12; i++) { const x = i * 0.37 - 1, y = ctx.time * 3 - 0.2; t[i * 12 + 1] = fbm(x, y, 0.5, 4); t[i * 12 + 2] = smooth(x * 5, y * 5); s += t[i * 12 + 1] + noise(-x * 300, y * 300, x * y) + smooth(-x * 1000, y); }
  ctx.hud.score = s;
} }];
