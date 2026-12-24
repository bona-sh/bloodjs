// var assigned before its declaration, read by a hoisted function
x = 3; var y = x; var x = 5; function g() { return x; }
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = y * 10 + g();
} }];
