// conversions when storing to every typed array
const t = new Int32Array(3), u8 = new Uint8Array(3), u16 = new Uint16Array(3), u32 = new Uint32Array(3), f = new Float32Array(3); let u;
export const systems = [{ name: "x", run(ctx) {
const v = (ctx.tick - 3) * 1e10 + 0.5; t[0] = v; u8[0] = v; u16[0] = v; u32[0] = v; f[0] = v; t[1] = u; f[1] = u; t[2] = ctx.tick > 2; ctx.hud.score = t[0] + u8[0] * 3 + u16[0] * 5 + u32[0] * 7 + f[0]; ctx.transforms[0] = t[1]; ctx.transforms[1] = f[1]; ctx.transforms[2] = t[2]; const as = (u8[1] = 300); ctx.transforms[3] = as; ctx.transforms[4] = u8[1]; ctx.transforms[5] = u8[2] = -1; ctx.transforms[6] = u8[2]--; ctx.transforms[7] = u8[2]; ctx.transforms[8] = ++u16[1]; u8[2] = 255; ctx.transforms[9] = ++u8[2]; ctx.transforms[10] = u8[2];
} }];
