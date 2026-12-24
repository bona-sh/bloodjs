// arrays and objects created inside functions and loops are fresh each time
function tmpsum(n) { const w = new Int32Array(5), k = [1, 2, 3]; for (let i = 0; i < 5; i++) w[i] += i * n; k[1] += n; let s = 0; for (const x of w) s += x; for (const x of k) s += x; return s; }
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
let s = 0; for (let i = 0; i < 3; i++) { const b = new Uint8Array(3); b[i] += 5; const o = { q: i, arr: [i, i + 1] }; o.q++; o.arr[0] += o.q; s += b[0] + b[1] * 10 + b[2] * 100 + o.arr[0] + o.arr[1]; } ctx.hud.score = tmpsum(ctx.tick) + tmpsum(tmpsum(2)) + s;
} }];
