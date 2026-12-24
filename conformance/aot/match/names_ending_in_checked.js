// Functions that use transforms come in two versions, whose names must not meet others
function a(t, i) { return t[i & 3] + 1; }
function a_checked(t, i) { return t[i & 7] * 2; }
function checked_a(t, i) { return t[i & 1] * 3; }
export const systems = [{ name: "x", run(ctx) {
  ctx.hud.score = a(ctx.transforms, ctx.tick) + a_checked(ctx.transforms, ctx.tick) + checked_a(ctx.transforms, ctx.tick);
} }];
