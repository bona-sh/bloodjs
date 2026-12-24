// parameter defaults that use earlier parameters
function f(a, b = a * 2, c = b + 1){ return a + b * 10 + c * 100; }
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = f(1) + f(1, 2) * 1000 + f(1, undefined, 5) * 1e6;
} }];
