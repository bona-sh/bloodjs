// function indexes a var array before it is assigned: TypeError in JS
function g() { return arr[0]; }
const a = g();
var arr = [1, 2];
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = a + g();
} }];
