// destructuring reads its own names too early
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
let [a, b] = [b, a]; ctx.hud.score = 1;
} }];
