// functions passed as arguments, object methods
function ap(f, x) { return f(x) + f(x + 1); } function a(x) { return x * 2; } const b = (x) => x * 3; const o = { c(x) { return ap(a, x); } };
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = ap(a, 1) + ap(b, 1) * 100 + ap(o.c, 1) * 10000;
} }];
