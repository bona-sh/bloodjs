// CCD inverse kinematics with atan2
const seg = [1, 0.8, 0.5], ang = new Float64Array(3); const J = { x: new Float64Array(4), y: new Float64Array(4) }; function fk() { let a = 0, x = 0, y = 0; for (let i = 0; i < 3; i++) { a += ang[i]; x += Math.cos(a) * seg[i]; y += Math.sin(a) * seg[i]; J.x[i + 1] = x; J.y[i + 1] = y; } } function ccd(tx, ty) { for (let it = 0; it < 6; it++) for (let i = 2; i >= 0; i--) { fk(); const a = Math.atan2(J.y[3] - J.y[i], J.x[3] - J.x[i]), b = Math.atan2(ty - J.y[i], tx - J.x[i]); let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; ang[i] += d * 0.7; } }
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
ccd(1 + ctx.time * 3, 1 - ctx.time * 6); fk(); const err = Math.hypot(J.x[3] - 1 - ctx.time * 3, J.y[3] - 1 + ctx.time * 6); ctx.hud.score = err; for (let i = 0; i < 4; i++) { t[i] = J.x[i]; t[i + 12] = J.y[i]; }
} }];
