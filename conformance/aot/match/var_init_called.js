// a function called at load time sees a var that is still undefined
g();
var x = 5;
function g() { return x === undefined ? (x = 3) : x; }
const y = g();
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = x * 10 + y;
} }];
