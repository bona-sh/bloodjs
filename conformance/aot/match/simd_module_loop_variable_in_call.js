// f() reads the module variable that is the loop variable: every iteration has its own value of it
// entities: 6
const o = new Float64Array(20);
let K = 0;
function f() { return K * 0.5; }
export const systems = [{ name: 's', run(ctx) {
  for (K = 0; K < 20; K++) o[K] = f() * 0.5 + o[K] * 0.25 - 1;
  ctx.hud.score = o[1];
} }];
