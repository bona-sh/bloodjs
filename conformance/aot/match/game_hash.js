// FNV-1a, CRC32 table, adler32, murmur finaliser over typed arrays
const table = new Uint32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
const buf = new Uint8Array(200);
function crc(len) { let c = -1; for (let i = 0; i < len; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function fnv(len) { let h = 0x811c9dc5; for (let i = 0; i < len; ++i) { h ^= buf[i]; h = Math.imul(h, 0x01000193); } return h >>> 0; }
function fnvAdd(len) { let h = 0x811c9dc5; for (let i = 0; i < len; ++i) { h ^= buf[i]; h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24); } return h >>> 0; }
function adler(len) { let a = 1, b = 0; for (let i = 0; i < len; i++) { a = (a + buf[i]) % 65521; b = (b + a) % 65521; } return ((b << 16) | a) >>> 0; }
function murmur(h) { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; }
function djb2(len) { let h = 5381; for (let i = 0; i < len; i++) h = h * 33 + buf[i]; return h; }
function djb2b(len) { let h = 5381; for (let i = 0; i < len; i++) h = ((h << 5) + h + buf[i]) | 0; return h; }
export const systems = [{ name: "h", run({ transforms, hud, tick }) {
  for (let i = 0; i < buf.length; i++) buf[i] = i * tick * 31 + (i >> 1);
  const cs = [crc(200), fnv(200), fnvAdd(200), adler(200), murmur(tick), djb2(200), djb2b(200)];
  let s = 0;
  for (let i = 0; i < cs.length; i++) { s = s * 3 + cs[i] % 1000003; transforms[i] = cs[i]; }
  hud.score = s;
} }];
