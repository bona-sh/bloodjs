// a[f()] = g(), a[f()] += g() where both change shared state
let s = 1;
const a = new Int32Array(8);
function f() { s = s * 2 + 1; return s & 7; }
function g() { s = s * 3; a[3] += 1; return s; }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
a[f()] = g(); a[f()] += g(); a[g() & 7] -= f() + a[3]; let h = s; for (let i = 0; i < 8; i++) h = (h * 31 + a[i]) | 0; ctx.hud.score = h; s &= 255;
} }];
