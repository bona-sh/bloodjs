// one var redeclared in blocks, for heads and a case
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
var a = 1; { var a = a + 1; { var a = a * 5; } } for (var a = a; a < 14; a += 2) { var b = a; } switch (a) { case 14: var a = b + 100; } ctx.hud.score = a;
} }];
