// refused: duplicate parameter in an arrow function
const f = (a, a) => a;
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
ctx.hud.score = f(1, 2);
} }];
