// var in a loop keeps its value
export const systems = [{ name: "x", run(ctx) {
let s = 0; for (let i = 0; i < 4; i++) { var x; if (i == 1) x = 5; s = s * 10 + (x === undefined ? 1 : x); } ctx.hud.score = s;
} }];
