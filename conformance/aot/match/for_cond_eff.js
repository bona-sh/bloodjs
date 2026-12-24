// for condition with an effect in an index
const a = [3, 1, 4, 1, 5];
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let s = 0;
for (let i = 0; a[i++] > (i > 3 ? 4 : 0); s++) s = s * 3 + i;
ctx.hud.score = s;
} }];
