// an integer that grows past 2^53 with alternating sign, and % of it
let a=1;
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(let i=0;i<40;i++){a=a*-3;t[i]=a%5;t[i+20]=1/(a%3);}a=1;
}}];
