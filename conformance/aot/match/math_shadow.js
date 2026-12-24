// the module defines its own Math
const Math = { floor: (x) => x + 1, PI: 3 };
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = Math.floor(2.5) * Math.PI;
} }];
