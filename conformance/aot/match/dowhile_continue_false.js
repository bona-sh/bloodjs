// continue in do-while(false) leaves the loop
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let s = 0;
do { s++; if (ctx.tick & 1) continue; s += 10; } while (false);
ctx.hud.score = s;
} }];
