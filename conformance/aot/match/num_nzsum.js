// -0 through +, -, ||, && and |
export const systems = [{ name: "s", run(ctx) {
let a = 0; for (let i = 0; i < 3; i++) a = a * -1; let b = a + a; let c = a - 0; let d = 0 - a; let e = a + 0; ctx.transforms[0] = a; ctx.transforms[1] = b; ctx.transforms[2] = c; ctx.transforms[3] = d; ctx.transforms[4] = e; let f = a; f += -0; ctx.transforms[5] = f; f -= 0; ctx.transforms[6] = f; f = f || -0; ctx.transforms[7] = f; ctx.transforms[8] = a && 3; ctx.transforms[9] = a | 0;
} }];
