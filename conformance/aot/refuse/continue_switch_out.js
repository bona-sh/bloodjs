// continue in a switch outside a loop: SyntaxError
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
switch (ctx.tick) { case 1: continue; }
} }];
