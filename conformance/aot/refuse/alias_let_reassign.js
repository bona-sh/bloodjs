// a variable that holds an array gets another one
const a = new Float32Array(3); const b = new Float32Array(3); let c = a;
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  c = b; c[0] = 1; ctx.hud.score = a[0];
} }];
