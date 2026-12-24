// module-level loops, hoisted functions, switch at load time
const S = new Float32Array(16); const T = []; let acc = 0;
for (let i = 0; i < S.length; i++) { S[i] = sq(i) / 3; acc += S[i]; }
function sq(x) { return x * x; }
{ let k = 3; while (k--) acc += k; }
switch (S.length) { case 16: acc += 0.5; }
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = acc + S[ctx.tick]; acc += 1;
} }];
