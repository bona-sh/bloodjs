// one variable that is undefined, then a boolean, then a number, never two at a join
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
let x; T[0] = x === undefined; x = true; T[1] = x; x = 3; ctx.hud.score = x + ctx.tick;
} }];
