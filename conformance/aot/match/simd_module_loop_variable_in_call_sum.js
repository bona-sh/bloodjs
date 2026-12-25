// the same in a sum, which runs lane by lane
// entities: 6
const a = new Float64Array(20);
let K = 0;
function f() { return K * 0.5; }
export const systems = [{ name: 's', run(ctx) {
  a[ctx.tick] = 2.5;
  let s = 0;
  for (K = 0; K < 20; K++) { const v = a[K] * a[K] + K * 0.5, w = Math.sqrt(v) * 0.5 - v / 3; a[K] = w * 0.25 + 1; s += f() + w; }
  ctx.hud.score = s;
} }];
