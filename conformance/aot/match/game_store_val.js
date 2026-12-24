// the value of an assignment to a typed array is the value before conversion
const u8 = new Uint8Array(4), f3 = new Float32Array(4), i3 = new Int32Array(4);
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
const a = u8[0] = 300 + ctx.tick, b = f3[1] = 0.1 * ctx.tick, c = i3[2] = -1.5 * ctx.tick; const d = u8[1] += 255.7, e = u8[2]--, g = --u8[3], h = f3[2] += 0.1; ctx.hud.score = a * 1000 + b + c * 7 + d + e * 3 + g * 5 + h; t[0] = u8[0]; t[1] = i3[2]; t[2] = u8[2]; t[3] = u8[3];
} }];
