// systems declared before the constants they use
export const systems = [{ name: "x", run(ctx) { ctx.hud.score = K + f(); } }];
const K = 4; let z = 3; function f() { return z; }
z = 10;
