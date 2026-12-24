// let that reads itself
let i = 5;
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  { let i = i + 1; ctx.hud.score = i; }
} }];
