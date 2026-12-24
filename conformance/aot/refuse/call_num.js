// refused: calling a number
const o = { f: 3 };
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
ctx.hud.score = o.f();
} }];
