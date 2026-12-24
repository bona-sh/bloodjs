// function assigns a let before its declaration ran: ReferenceError in JS
function f() { z = 4; return 1; }
let a = f();
let z = 3;
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = a + z;
} }];
