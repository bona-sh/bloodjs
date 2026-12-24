// the same let in two cases: SyntaxError
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
switch (ctx.tick) { case 1: let a = 1; break; case 2: let a = 2; }
} }];
