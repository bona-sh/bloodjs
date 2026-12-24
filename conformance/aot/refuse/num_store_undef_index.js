// an assignment whose index may be undefined
const p = new Int32Array(2); const a = new Float32Array(4);
export const systems = [{ name: "s", run(ctx) {
a[p[ctx.tick]] = 1;
} }];
