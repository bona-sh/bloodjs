// Math.min/max/abs/sign/floor with -0 made from an integer
export const systems = [{ name: "s", run(ctx) {
let x = -(ctx.tick & 1); let y = ctx.tick & 1; let k = 0;
let nx = -y; 
ctx.transforms[k++] = Math.max(nx, 0); ctx.transforms[k++] = Math.min(nx, 0); ctx.transforms[k++] = Math.min(0, nx); ctx.transforms[k++] = Math.max(-0, nx);
ctx.transforms[k++] = Math.max(nx, nx); ctx.transforms[k++] = Math.min(nx, y, -y); ctx.transforms[k++] = Math.max(nx, y, -y, -5); ctx.transforms[k++] = Math.max(nx); ctx.transforms[k++] = Math.abs(nx);
ctx.transforms[k++] = Math.floor(nx); ctx.transforms[k++] = Math.sign(nx); ctx.transforms[k++] = +nx; ctx.transforms[k++] = Number(-y); ctx.transforms[k++] = nx - 0; ctx.transforms[k++] = nx - y * 0; ctx.transforms[k++] = nx + -0; ctx.transforms[k++] = 0 - y * 0; ctx.transforms[k++] = -(y * 0);
} }];
