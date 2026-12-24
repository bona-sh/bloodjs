// destructuring swap of a number and undefined
let a, b = 3;
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
[a, b] = [b, a]; T[0] = a; T[1] = b; ctx.hud.score = a === undefined ? 1 : 2;
} }];
