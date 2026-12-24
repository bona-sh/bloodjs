// a default must not see a let of the body
let x = 7;
function f(a = x){ let x = 2; return a * 10 + x; }
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = f();
} }];
