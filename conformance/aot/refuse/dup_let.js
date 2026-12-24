// refused: duplicate let
let a = 1; let a = 2;
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
ctx.hud.score = a;
} }];
