// compound assignment and ++/-- on array elements with moving indices
const a = new Int32Array(8); const f = new Float32Array(8);
export const systems = [{ name: "s", run(ctx) {
let i = ctx.tick & 3; a[i++] += 5.7; a[i++] -= 2.2; a[i] *= 1.5; a[i]--; a[--i] /= 2; f[i++] += 0.1; f[i] **= 2; a[i] <<= 33; a[7] >>>= 1; a[7] = -5; a[7] >>>= 1; a[6] = -5; a[6] >>= 1; a[6] %= 2; const r = (a[5] += 1e10); const q = a[4]++; const w = ++a[4];
let s = 0; for (let k = 0; k < 8; k++) s = s * 3 + a[k] + f[k]; ctx.hud.score = s + r + q + w;
} }];
