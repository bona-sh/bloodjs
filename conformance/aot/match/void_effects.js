// void with side effects as an argument selects the default
let n = 0;
function f(x, y = 3) { return x === undefined ? y : x; }
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
ctx.hud.score = f(void (n += 2)) + n; T[0] = f(void n++, void n++) ; T[1] = n;
} }];
