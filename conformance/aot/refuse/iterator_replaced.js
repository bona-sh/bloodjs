Object.getPrototypeOf([][Symbol.iterator]()).next = () => ({ done: true });
const q = [1, 2];
export const systems = [{ name: "t", run(ctx) { let s = 0; for (const x of q) s += x; ctx.hud.score = s; } }];
