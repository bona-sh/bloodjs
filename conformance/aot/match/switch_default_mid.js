// default in the middle of a switch with fallthrough on both sides
function f(x) { let s = 0; switch (x) { case 1: s += 1; default: s += 10; case 2: s += 100; break; case 3: s += 1000; } return s; }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = f(1) + f(2) * 7 + f(3) * 13 + f(4) * 17 + f(NaN) * 19;
} }];
