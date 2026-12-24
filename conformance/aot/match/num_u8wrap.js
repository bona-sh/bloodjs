// wrap-around of Uint8/Uint16/Uint32 elements
const b = new Uint8Array(4); const w = new Uint16Array(2); const u = new Uint32Array(2);
export const systems = [{ name: "s", run(ctx) {
b[0]--; b[1] += 200; b[2] = b[2] - 3; const r = b[3]--; const q = --b[3]; w[0]--; w[1] += 40000; u[0]--; u[1] += 3e9; ctx.hud.score = b[0] + b[1] * 3 + b[2] * 5 + r * 7 + q * 11 + w[0] * 13 + w[1] * 17 + u[0] * 19 + u[1] * 23;
} }];
