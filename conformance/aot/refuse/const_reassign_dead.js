// refused: assignment to a constant, even in code that may not run (throws in JavaScript)
const SPEED = 3;
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
if (ctx.tick > 100) SPEED = 4; ctx.hud.score = SPEED;
} }];
