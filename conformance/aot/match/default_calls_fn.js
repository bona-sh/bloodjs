// parameter defaults run left to right, only when needed
let n = 0;
function nx() { return ++n; }
function f(a = nx(), b = nx() + a) { return a * 10 + b; }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = f() + f(5) * 100;
} }];
