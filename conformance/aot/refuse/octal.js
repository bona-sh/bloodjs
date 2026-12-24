// refused: legacy octal literal
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
ctx.hud.score = 017;
} }];
