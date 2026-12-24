// refused: swapping two arrays through variables
let cur = new Float32Array(8), nxt = new Float32Array(8);
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
for (let i = 0; i < 8; i++) nxt[i] = cur[(i + 1) % 8] + i; const tmp = cur; cur = nxt; nxt = tmp; ctx.hud.score = cur[2];
} }];
