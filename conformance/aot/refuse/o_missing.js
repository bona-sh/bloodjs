// a property that is not in the literal
const o = {a: 1};
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = o.b === undefined ? 1 : 2;
} }];
