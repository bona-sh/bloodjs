// var redeclared without and with an initialiser, also in a nested block
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
var a = 5; var a; var b = a; { var a = a + 1; } ctx.hud.score = a * 10 + b;
} }];
