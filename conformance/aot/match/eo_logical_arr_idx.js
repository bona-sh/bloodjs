// logical assignment to a[i++] evaluates the index once and the right side only when needed
const a = new Float64Array(4);
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let i = 0; a[i++] ||= i++; a[i++] ||= i++; a[0] &&= 0; ctx.hud.score = i * 1000 + a[0] + a[1] * 10 + a[2] * 100 + a[3];
} }];
