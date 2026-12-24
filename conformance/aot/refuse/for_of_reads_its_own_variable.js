// The loop variable hides the array: ReferenceError in JavaScript
const x = [1, 2, 3];
export const systems = [{ name: "x", run(ctx) { let s = 0; for (const x of x) s += x; ctx.hud.score = s; } }];
