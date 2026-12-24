// A function declared in one case is callable from the others
function g() { return 1; }
export const systems = [{ name: "x", run(ctx) {
  let s = 0;
  switch (ctx.tick & 1) { case 0: s = g(); break; case 1: s = 5; break; function g() { return 2; } }
  ctx.hud.score = s;
} }];
