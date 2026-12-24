// mutual recursion
function f(x) { return x <= 0 ? 0 : g(x - 1); } function g(x) { return f(x); }
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = f(5);
} }];
