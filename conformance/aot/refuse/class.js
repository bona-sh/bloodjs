// refused: classes
class V { constructor(x) { this.x = x; } } const v = new V(1);
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
ctx.hud.score = v.x;
} }];
