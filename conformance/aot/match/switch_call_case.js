// case expressions with side effects run until one matches
let n = 0; function f() { return n++; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  let s = 0; switch (f()) { case f(): s = 1; break; default: s = 2; case f() - 2: s += n; break; case 1: s = 9; } ctx.hud.score = s + n * 10;
} }];
