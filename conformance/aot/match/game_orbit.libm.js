// n-body with hypot, pow, atan2, log
const G = 0.5, N = 8, px = new Float64Array(N), py = new Float64Array(N), vx = new Float64Array(N), vy = new Float64Array(N), m = new Float64Array(N);
for (let i = 0; i < N; i++) { const a = i * Math.PI * 2 / N, r = 1 + i * 0.3; px[i] = Math.cos(a) * r; py[i] = Math.sin(a) * r; vx[i] = -Math.sin(a) * Math.pow(r, -0.5); vy[i] = Math.cos(a) / Math.sqrt(r); m[i] = Math.exp(-i); }
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
for (let s = 0; s < 5; s++) { for (let i = 0; i < N; i++) { let ax = 0, ay = 0; for (let j = 0; j < N; j++) { if (i === j) continue; const dx = px[j] - px[i], dy = py[j] - py[i], d = Math.hypot(dx, dy, 0.05); const f = G * m[j] / d ** 3; ax += dx * f; ay += dy * f; } vx[i] += ax * ctx.dt; vy[i] += ay * ctx.dt; } for (let i = 0; i < N; i++) { px[i] += vx[i] * ctx.dt; py[i] += vy[i] * ctx.dt; } } let e = 0; for (let i = 0; i < N; i++) e += m[i] * (vx[i] ** 2 + vy[i] ** 2) / 2 + Math.log(1 + Math.atan2(py[i], px[i]) ** 2); ctx.hud.score = e; for (let i = 0; i < 6; i++) { t[i * 12] = px[i]; t[i * 12 + 1] = py[i]; t[i * 12 + 2] = Math.atan2(vy[i], vx[i]); }
} }];
