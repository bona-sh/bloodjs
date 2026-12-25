class A { #v = 1; get() { return this.#v; } }
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = new A().get(); } }];
