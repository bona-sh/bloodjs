// The properties of an object that a function gets are module variables, also when the function reads none
const a = new Float32Array(32), b = new Float32Array(32);
function f(p, v) { return v * 2; }
export const systems = [{ name: 'b', run(ctx) {
  for (let i = 0; i < 32; i++) {
    const p = { x: a[i] + 1 };
    b[i] = f(p, i) + Math.sin(p.x) + Math.cos(p.x * 2);
  }
  for (let i = 0; i < 32; i++) { a[i] = b[i] * 0.3; ctx.hud.score += b[i]; }
} }];
