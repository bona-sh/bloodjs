// A nested function is callable from the start of its block, even when it stands after a return
function g() { return 1; }
function h() { return g(); function g() { return 2; } }
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = h(); } }];
