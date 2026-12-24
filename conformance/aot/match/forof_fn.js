// the loop body changes the array through a function
const a = new Int32Array([1, 2, 3]); function g(v) { a[2] = v; a[0] += 1; return v; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  let s = 0; for (const x of a) s = s * 3 + g(x); ctx.hud.score = s;
} }];
