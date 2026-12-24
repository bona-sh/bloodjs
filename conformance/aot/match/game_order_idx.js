// order of evaluation in indexed assignments
const a = new Int32Array(10); let n = 0; const nx = () => n++ % 10;
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
a[nx()] += nx(); a[nx()] = a[nx()] = nx() + 1; let i = 0; a[i++] += i; a[i++] = i++; a[i] = i = 7; a[i -= 1] *= i -= 2; let s = 0; for (const v of a) s = s * 7 + v; ctx.hud.score = s + i + n;
} }];
