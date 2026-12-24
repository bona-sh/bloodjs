// an object as a parameter default
const o = {a: undefined}; function f({a = 5} = {a: 9}) { return a; }
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = f(o) + f() * 10;
} }];
