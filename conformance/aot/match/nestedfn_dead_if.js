// a function declared in a dead block is not visible outside
function g(){ return 1; }
export const systems = [{ name: "x", run(ctx) {
if (false) { function g(){ return 2; } } ctx.hud.score = g();
} }];
