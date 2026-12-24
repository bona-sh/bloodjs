// refused: throw
function assert(c) { if (!c) throw new Error("x"); }
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
assert(ctx.tick > 0); ctx.hud.score = 1;
} }];
