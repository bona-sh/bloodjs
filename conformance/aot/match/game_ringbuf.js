// ring buffer with wrapping 16-bit cursors
const Q = new Float32Array(16), MASK = 15; const rb = { r: 0, w: 0 }; const size = () => (rb.w - rb.r) & 0xffff; function push(v) { if (size() >= 16) return false; Q[rb.w & MASK] = v; rb.w = (rb.w + 1) & 0xffff; return true; } function shift() { if (size() === 0) return 0; const v = Q[rb.r & MASK]; rb.r = rb.r + 1 & 0xffff; return v; } rb.r = rb.w = 65530;
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
let ok = 0; for (let i = 0; i < 9; i++) if (push(i * 1.1)) ok++; let s = 0; for (let i = 0; i < 5; i++) s += shift(); ctx.hud.score = s + ok * 100 + size() * 1e4 + rb.r;
} }];
