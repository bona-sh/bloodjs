// Int32Array from values beyond 2^31, 2^32, 2^53 and 2^64
const a = new Int32Array([-1, 65536, 2147483648, -0.5, -2147483649, NaN, 1e20, 4294967295, -4294967297, -Infinity, true, undefined, 9007199254740993, 1.8446744073709552e19, 1e300]);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
let s = 0; for (let i = 0; i < a.length; i++) { T[i] = a[i]; s = s * 3 + a[i]; } ctx.hud.score = s;
} }];
