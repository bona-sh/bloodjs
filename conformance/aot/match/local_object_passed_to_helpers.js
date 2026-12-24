// A function's own object, read and changed by the functions it is passed to, also nested and in loops
const xs = new Float64Array([3, 1, 4, 1, 5]);
function len2(v) { return v.x * v.x + v.y * v.y; }
function move(v, d) { v.x += d; v.in.k++; }
function twice(v) { move(v, 1); move(v, 2); return v.in.k; }
function pick({ x, y }, k) { if (k > 3) return x; return y; }
function walk(n) {
  const at = { x: n, y: 0, in: { k: 0 } };
  for (let i = 0; i < 4; i++) {
    const step = { x: xs[i], y: i, in: { k: 1 } };
    at.x += step.x + twice(step);
    move(at, step.x);
  }
  return at.x * 100 + at.in.k;
}
export const systems = [{
  name: "x",
  run(ctx) {
    const p = { x: 3, y: ctx.tick, in: { k: 0 } };
    const before = p.x + twice(p) + p.x;
    ctx.hud.score = len2(p) * 1e6 + before * 1e3 + walk(ctx.tick) + walk(2) + pick(p, ctx.tick);
  },
}];
