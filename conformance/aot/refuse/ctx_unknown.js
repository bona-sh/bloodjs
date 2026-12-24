// an unknown ctx field
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = ctx.foo === undefined ? 1 : 0;
} }];
