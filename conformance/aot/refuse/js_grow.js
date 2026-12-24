// refused: a write that would make a plain array grow
const a = [1, 2, 3];
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
a[3] = ctx.tick; ctx.hud.score = a.length + a[3];
} }];
