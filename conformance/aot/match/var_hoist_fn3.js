// module var assigned by a function before and between its two declarations
function f() { z = 9; return 1; }
var z = f() + 1;
var y = z;
var z = 7;
f();
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = z * 100 + y;
} }];
