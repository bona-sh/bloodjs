// switch in an endless for with continue, break, nested while and return
function g(n) { let s = 0; for (let i = 0; ; i++) { switch (i % 5) { case 0: case 2: s += i; continue; case 1: while (true) { s++; if (s > n) return s; if (s & 1) break; } break; case 3: { if (i > 20) break; s *= 2; } default: s -= 1; } if (i > 40) return -s; } }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = g(3) + g(ctx.tick * 5) * 100 + g(500) * 10000;
} }];
