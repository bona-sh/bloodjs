// conversion of extreme values into every typed array kind
const S = [0.5, -0.5, -1.5, 255.5, 256, 65535.9, 65536, 2147483647.5, 2147483648, 4294967295.5, 4294967296, 1e10, -1e10, 1e19, -1e19, 1e21, 1e300, Infinity, -Infinity, NaN, -0, 5e-324, 9223372036854775807, -9223372036854775808, 9007199254740992];
const a = new Uint8Array(32), b = new Uint16Array(32), c = new Int32Array(32), d = new Uint32Array(32), e = new Float32Array(32), f = new Float64Array(32);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
let s = 0; for (let i = 0; i < S.length; i++) { const x = S[i] * ctx.tick; a[i] = x; b[i] = x; c[i] = x; d[i] = x; e[i] = x; f[i] = x; s = (s * 31 + a[i] + b[i] * 7 + c[i] * 3 + d[i]) % 1000003; T[i] = e[i]; T[i + 32] = f[i]; } ctx.hud.score = s;
} }];
