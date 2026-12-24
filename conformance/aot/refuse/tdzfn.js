// a function called before a let it uses
const v = f(); let k = 4; function f() { return k; }
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = v;
} }];
