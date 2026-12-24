// bytecode interpreter loop: switch with fallthrough, continue and break
const ops = new Uint8Array([1, 2, 3, 0, 4, 2, 5, 9, 1]);
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
let acc = ctx.tick, pc = 0, steps = 0; while (pc < ops.length) { steps++; switch (ops[pc++]) { case 0: acc = -acc; continue; case 1: acc += 3; case 2: acc *= 2; break; case 3: if (acc > 30) { pc++; continue; } break; case 4: { const k = acc & 7; acc ^= k; } break; case 5: if (steps < 20) pc = 2; break; default: acc -= 1; } acc = acc % 1000; } ctx.hud.score = acc * 100 + steps;
} }];
