// defaults that call functions run once per missing argument, in order
let n = 0;
function nx() { n += 1; return n; }
function f(a = nx(), b = nx() * 10) { return a * 1000 + b; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = f() + f(1) * 3 + f(undefined, 4) * 7 + n + f(1, 1);
} }];
