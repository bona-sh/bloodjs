// Lanes whose condition is false must not read: their index is far outside of the array
const N = 26;
const J = new Int32Array(N), A = new Float32Array(16), B = new Float64Array(N);
export const systems = [{
    run(ctx) {
        const t = ctx.transforms;
        for (let i = 0; i < N; i++) {
            J[i] = (i + ctx.tick) % 3 === 0 ? i % 16 : (i % 2 === 0 ? 2147483000 - i : -2147483000 + i);
            A[i % 16] = i * 0.3 + ctx.dt;
        }
        let s = 0;
        for (let i = 0; i < N; i++) {
            const x = i * 0.5 + ctx.time;
            const j = J[i];
            const v = j >= 0 && j < 16 ? A[j] * 1.5 : x * x + 0.25;
            const w = j >= 0 && j < 16 && A[j] > 1 ? x * 3 : x * 0.1;
            B[i] = v * w + x;
            s += B[i];
        }
        for (let i = 0; i < N; i++) t[i] = B[i];
        ctx.hud.score = s;
    }
}];
