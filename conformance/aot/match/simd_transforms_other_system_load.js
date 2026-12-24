// entities: 1
// Only the first system may assume that there are 51 numbers
export const systems = [
  { name: 'a', run(ctx) { ctx.transforms[50] = 1; } },
  { name: 'b', run(ctx) {
    let q = 0;
    for (let i = 0; i < 40; i++) if (i % 3 === 0) q += ctx.transforms[i * 2 - i] * 2;
    ctx.hud.score = q > 1 ? 1 : 0;
  } },
];
