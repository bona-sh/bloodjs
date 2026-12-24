// The remainder of -0 is -0
export const systems = [{ name: "s", run(ctx) {
  const x = ctx.tick & 1;
  ctx.transforms[0] = -x % 8;
  ctx.transforms[1] = (x * -1) % 3;
  ctx.transforms[2] = (-(ctx.tick * 4) % 4) % 3;
  ctx.transforms[3] = -0 % ctx.tick;
  ctx.hud.score = 1 / (-x % 8);
} }];
