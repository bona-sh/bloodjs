// integer sums crossing 2^53
export const systems = [{ name: "s", run(ctx) {
let x = 9007199254740985 + ctx.tick;
let y = x + 1; let z = x + 2; let w = x + 3; let v = x + 4;
ctx.hud.score = (y % 7) * 1e6 + (z % 7) * 1e4 + (w % 7) * 1e2 + v % 7;
} }];
