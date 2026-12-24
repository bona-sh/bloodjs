// A function that never returns is fine as long as nothing calls it
let m = 0;
function spin() { while (true) { m++; } }
export const systems = [{ name: "s", run(ctx) {
  if (ctx.tick > 100) { const x = spin(); m = spin(); ctx.hud.score = x + 1; }
  ctx.transforms[0] = m;
} }];
