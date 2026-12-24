// hex literals above 2^53 round to even
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = 0x80000000000008001 - 0x80000000000000000; ctx.transforms[0] = 0x40000000000003 % 32; ctx.transforms[1] = 0x400000000000021 % 1024;
} }];
