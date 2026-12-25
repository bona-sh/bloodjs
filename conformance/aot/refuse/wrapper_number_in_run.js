// a wrapper is an object: never equal to another, always true
export const systems = [{ name: "x", run(ctx) { const n = new Number(ctx.tick); ctx.hud.score = (n ? 1 : 0) + (n === n + 0 ? 2 : 0) + (new Number(0) ? 4 : 0) + n; } }];
