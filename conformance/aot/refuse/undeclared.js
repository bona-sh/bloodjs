// refused: assignment to an undeclared variable (throws in module code)
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
total = 5; ctx.hud.score = total;
} }];
