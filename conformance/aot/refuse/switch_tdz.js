// a case entered without running the let of an earlier case
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
switch (ctx.tick) { case 1: let x = 1; case 2: x = 5; ctx.hud.score = x; }
} }];
