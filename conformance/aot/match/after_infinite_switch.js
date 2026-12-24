// function whose end is unreachable behind while(true) and switch
function f(k) { while (true) { switch (k) { case 0: return 5; default: k--; } } }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = f(ctx.tick);
} }];
