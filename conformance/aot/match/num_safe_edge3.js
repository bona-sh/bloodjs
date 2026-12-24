// integer products just below and above 2^53
export const systems = [{ name: "s", run(ctx) {
let x = 94906265 + ctx.tick;
let y = x * x; let z = -x * x; let w = x * 94906267;
ctx.hud.score = (y % 1000) * 1e6 + (z % 1000) * 1e3 + (w % 1000);
} }];
