class A { #m() { return 1; } get() { return this.#m(); } }
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = 1; } }];
