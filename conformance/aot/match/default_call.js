// parameter defaults with side effects
let c = 0; function next(){ c++; return c; }
function f(a = next(), b = next()){ return a * 10 + b; }
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = f() + f(1) * 1000 + f(1, 2) * 1e6;
} }];
