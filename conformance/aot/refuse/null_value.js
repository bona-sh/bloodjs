// null as a value
let target = null;
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
if (target == null) target = 5; ctx.hud.score = target;
} }];
