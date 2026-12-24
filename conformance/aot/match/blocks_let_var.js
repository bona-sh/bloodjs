// a var next to blocks with a let of the same name
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  { let a = 1; ctx.hud.score = a; } { var a = 2; } ctx.hud.score += a * 10; { let a = 5; ctx.hud.score += a * 100; } a++; ctx.hud.score += a * 1000;
} }];
