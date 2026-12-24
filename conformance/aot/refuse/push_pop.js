// refused: growing arrays
const stack = [];
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
stack.push(ctx.tick); stack.push(2); ctx.hud.score = stack.pop() + stack.length;
} }];
