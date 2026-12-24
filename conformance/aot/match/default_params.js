// defaults with side effects, undefined passed explicitly
let n = 0;
function next() { return ++n; }
function f(a = next(), b = next()) { return a * 100 + b; }
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = f() + f(undefined, 1) * 3 + f(1) * 7;
} }];
