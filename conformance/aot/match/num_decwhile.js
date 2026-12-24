// counting down with i--, --i and k-- > 0
const a = new Int32Array(8).fill(2);
export const systems = [{ name: "s", run(ctx) {
let i = 8; let s = 0; while (i--) { s = s * 2 + a[i]; } s += i; let j = 8; while (--j) s += a[j]; s += j; let n = 8; do { s += a[--n]; } while (n); for (let k = 7; k >= 0; k--) s += a[k] * k; for (let k = 8; k-- > 0;) s += a[k] * k; ctx.hud.score = s;
} }];
