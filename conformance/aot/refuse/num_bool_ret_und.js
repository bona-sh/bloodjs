// a function that returns true or nothing
function hit(a) { if (a > 3) return true; }
export const systems = [{ name: "s", run(ctx) {
ctx.hud.score = hit(ctx.tick) ? 1 : 0;
} }];
