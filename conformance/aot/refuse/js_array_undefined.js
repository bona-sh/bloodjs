// undefined in a plain array
const a = [1, undefined, 3];
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = a[1];
} }];
