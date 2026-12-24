const s = { r: 0 };
function hang() { while (true) { s.r = (s.r + 1) & 7; } }
export const systems = [{ name: 's', run(ctx) {
  if (ctx.tick < 3) { ctx.hud.score = ctx.tick; return; }
  hang();
  ctx.transforms[1] = s.r;
} }];
