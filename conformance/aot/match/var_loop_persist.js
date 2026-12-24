// var in a loop body keeps its value, undefined before the first assignment
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let s = 0;
for (let i = 0; i < 4; i++) { if (i === 2) { var v = i; } if (v !== undefined) s += v + 1; }
ctx.hud.score = s;
} }];
