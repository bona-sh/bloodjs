// clamped indices returned from a helper function
function clampi(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
const a = new Int32Array(8).fill(1);
export const systems = [{ name: "s", run(ctx) {
let s = 0; for (let i = -3; i < 12; i++) { const k = clampi(i, 0, 7); a[k] += i; s = s * 2 + a[k]; }
s += clampi(ctx.tick / 0 - 1 / 0, 0, 5) === 0 ? 1 : 0;
ctx.hud.score = s;
} }];
