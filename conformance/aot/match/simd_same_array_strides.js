// fields of one array whose strides meet across iterations
// entities: 20
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 20; i++) { const b = i * 12; t[b] = t[b] * 0.5 + t[b + 9] * 0.1 + 1; t[b + 9] = t[b + 1] * 0.25 - t[b]; }
  for (let i = 0; i < 40; i++) { const b = i * 3; t[b + 4] = t[b + 1] * 0.5 + t[b] * 0.25 + 0.125; }
  for (let i = 0; i < 40; i++) { const b = i * 3; t[b] = t[b + 7] * 0.5 + t[b + 3] * 0.25 + 0.125; }
  for (let i = 0; i < 40; i++) { const b = i * 3; t[b + 2] = t[b + 15] * 0.5 + t[b + 14] * 0.25 + 0.125; }
  for (let i = 0; i < 20; i++) { const v = t[i * 2 + 1] * 0.5 + 0.75; t[i * 3] = v * 0.5 - t[i * 2] * 0.25; }
  for (let i = 0; i < 20; i++) { const v = t[i] * 0.5 + 0.75; t[39 - i] = v * 0.5 - t[i + 100] * 0.25; }
  for (let i = 0; i < 40; i++) { const v = t[i] * 0.5 + 0.75; t[39 - i] = v * 0.5 - t[i + 100] * 0.25; }
  ctx.hud.score = t[0] + t[39] + t[120];
} }];
