// adding a property to an object
const o = { x: 1 };
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  o.z = 3; ctx.hud.score = o.z;
} }];
