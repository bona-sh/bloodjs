// loops that never run still run their condition and init
let c = 0; function f() { c++; return 0; }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
while (f()) c += 100; for (c += 10; false; c += 100) c += 1000; while (f() && true) c = -1; do c += 3; while (f()); ctx.hud.score = c;
} }];
