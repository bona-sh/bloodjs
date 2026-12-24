// Number.isX and isX over undefined and booleans
let u;
export const systems = [{ name: "x", run(ctx) {
if (ctx.tick > 3) u = 5; const b = ctx.tick > 2; let s = 0;
if (Number.isNaN(u)) s += 1; if (isNaN(u)) s += 2; if (Number.isFinite(b)) s += 4; if (isFinite(b)) s += 8; if (Number.isInteger(b)) s += 16; if (Number.isInteger(u)) s += 32; if (isNaN()) s += 64; if (Number.isNaN()) s += 128; if (isFinite()) s += 256; if (Number.isSafeInteger(9007199254740992)) s += 512; if (Number.isInteger(1e300)) s += 1024; if (Number.isInteger(-0)) s += 2048; if (isFinite(u)) s += 4096;
ctx.hud.score = s + Number(b) * 8192 + Number() * 16384; ctx.transforms[0] = Number(u); ctx.transforms[1] = Number(true) + Number(undefined === u);
} }];
