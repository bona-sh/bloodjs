// Every iteration that stores, stores into the same element: the last one that ran wins
const N = 16;
const A = new Float32Array(8), B = new Float32Array(N), C = new Float64Array(8), I = new Int32Array(8);
export const systems = [{
    run(ctx) {
        const t = ctx.transforms;
        for (let i = 0; i < N; i++) B[i] = Math.sin(i * 1.3 + ctx.tick * 0.7) * 3;
        for (let i = 0; i < N; i++) {
            const v = B[i] * 1.25 + 0.5;
            const w = v * v - B[i] * 0.3 + i * 0.01;
            const x = Math.sqrt(w * w + v * 0.5 + 9) * 0.7 - v / 3;
            if (x > 1.9) A[5] = v * 2 + w * x;
            if (v < 0.75) C[2] = w * 3 - v * x;
            if (B[i] < 1) I[3] = w * 100 + v * 7;
            C[4] = v * w + x;
        }
        t[0] = A[5];
        t[1] = C[2];
        t[2] = I[3];
        ctx.hud.score = C[4] + A[5] + C[2];
    }
}];
