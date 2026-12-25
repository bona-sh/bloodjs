const tag = (s) => 1;
function never() { return tag`a`; }
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = 1; } }];
