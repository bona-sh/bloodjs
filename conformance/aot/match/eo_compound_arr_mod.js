// a[1] += g() where g writes a[1]: the old value is read first
const a = new Float64Array(3);
function g() { a[1] = 100; return 1; }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
a[1] = ctx.tick; a[1] += g(); let r = a[1]; a[1] = ctx.tick; a[1] = g() + a[1]; ctx.hud.score = r * 1000 + a[1];
} }];
