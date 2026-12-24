// a variable narrowed by a condition and then changed
export const systems = [{ name: "s", run(ctx) {
let x = ctx.tick * 100; let s = 0;
if (x < 256) { s = x & 255; x = x + 1000; s += x & 255; }
if (x >= 0 && x < 300) { while (x < 500) { x += 37; } s += x; }
ctx.hud.score = s + x;
} }];
