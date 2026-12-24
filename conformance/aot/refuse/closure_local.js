// a closure that changes a local
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  let n = 0; const inc = () => { n += 1; }; inc(); inc(); ctx.hud.score = n;
} }];
