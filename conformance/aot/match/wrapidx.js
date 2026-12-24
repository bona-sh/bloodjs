// toroidal grid indices with % on integers that are never negative
const N=8;const g=new Uint8Array(N*N);
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(let y=0;y<N;y++)for(let x=0;x<N;x++){let n=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){n+=g[((y+dy+N)%N)*N+(x+dx+N)%N];}g[y*N+x]=(n+x*y+ctx.tick)&1;}for(let i=0;i<64;i++)t[i]=g[i];
}}];
