// a function called with numbers, arrays and functions as the same parameter
function get(a, i) { return i < 1 ? a : a + i; }
function ap(f, x, y) { return f(x, y); }
const p = new Float32Array([1, 2]), q = new Int32Array([7, 8]);
const rd = (a, i) => a[i] * 2;
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = ap(get, 1, 2) + ap(rd, p, 1) * 10 + ap(rd, q, 0) * 100;
} }];
