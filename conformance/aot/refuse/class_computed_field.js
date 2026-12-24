// refused: classes
const k = "x"; class V { [k] = 1; static ["n"] = 2; } const v = new V();
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
ctx.hud.score = v.x;
} }];
