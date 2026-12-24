// function calls another that reads a let not yet initialised: ReferenceError in JS
function g() { return z; }
function f() { return g() + 1; }
let a = f();
let z = 3;
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = a;
} }];
