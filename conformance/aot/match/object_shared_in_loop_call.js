// The function that makes the object assigns its properties, and a loop that calls it has to know that
function len(v) { return Math.hypot(v.x, v.y); }
function f(i) { const v = { x: i, y: 2 }; return len(v); }
export const systems = [{ run(ctx) { let s = 0; for (let i = 0; i < 9; i++) s += f(i); ctx.hud.score = s; } }];
