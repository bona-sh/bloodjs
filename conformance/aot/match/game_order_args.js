// order of evaluation of arguments with ++ and assignments
let n = 0; const f = (a, b, c) => a * 100 + b * 10 + c; const nx = () => ++n;
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
let i = ctx.tick; ctx.hud.score = f(i++, i++, i) + f(nx(), nx(), nx()) * 1000 + f(i, i = 5, i) * 1e7;
} }];
