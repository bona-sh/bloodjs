// A SyntaxError in a module
function g() { return 1; }
function g() { return 2; }
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = g(); } }];
