// Memory that a vector was loaded from changes in some lanes only, and is then read again
const N = 24;
const A = new Float32Array(N), B = new Float32Array(N), C = new Float64Array(N), D = new Float64Array(N);
export const systems = [{
    run(ctx) {
        const t = ctx.transforms;
        for (let i = 0; i < N; i++) {
            A[i] = i * 0.37 + ctx.time;
            C[i] = 5 - i * 0.61;
            B[i] = Math.sin(i * 1.7 + ctx.tick);
        }
        let s = 0;
        for (let i = 0; i < N; i++) {
            const v = A[i] * 1.5 + C[i];
            if (B[i] > 0.1) A[i] = s += v;
            if (B[i] < 0.4) C[i] = C[i] * 0.5 - v;
            D[i] = A[i] * 2.5 + C[i] * 0.25 + v;
        }
        for (let i = 0; i < N; i++) t[i] = D[i];
        ctx.hud.score = s;
    }
}];
