class A { #v = 1; static has(o) { return #v in o; } }
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = A.has(new A()) ? 1 : 0; } }];
