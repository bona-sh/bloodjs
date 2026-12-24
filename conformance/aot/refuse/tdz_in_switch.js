// another case assigns a let that was never initialised
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  switch (ctx.tick) { case 1: let q = 5; ctx.hud.score = q; break; case 2: q = 3; ctx.hud.score = 9; }
} }];
