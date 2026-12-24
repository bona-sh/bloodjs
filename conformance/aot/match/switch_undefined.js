// switch on a value that may be undefined
const a = new Int32Array([1, 2, 3]);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
switch (a[ctx.tick]) { case undefined: ctx.hud.score = 1; break; case 2: ctx.hud.score = 2; break; default: ctx.hud.score = 3; }
} }];
