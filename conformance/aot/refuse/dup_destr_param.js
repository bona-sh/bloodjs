// name bound twice by the parameters: SyntaxError
function f({ a }, a) { return a; }
const o = { a: 3 };
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = f(o, 1);
} }];
