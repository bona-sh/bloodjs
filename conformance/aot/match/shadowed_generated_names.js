// deep shadowing and names that look like generated ones
let v = ctx0(); function ctx0() { return 1; } let v_2 = 3; 
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  let v = 5; { let v = 6; v++; ctx.hud.score = v; { let v = 7; v += v_2; ctx.hud.score += v * 10; } ctx.hud.score += v * 100; } v_2 += v; ctx.hud.score += v_2; v++;
} }];
