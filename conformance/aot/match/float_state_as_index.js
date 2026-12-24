// float state turned into indices by | 0, floor, min and max
let v=0;
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
v=(v+0.7)%1;const i=(v*8)|0;t[i]=i;t[Math.min(Math.max(i,0),3)]+=1;t[Math.floor(v*12)%12]+=1;
}}];
