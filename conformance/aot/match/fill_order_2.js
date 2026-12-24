// fill() evaluates value, start and end in order
const a=new Float64Array(6);let g=0;function n(x){g=g*10+x;return x;}
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
a.fill(n(3),n(1),n(4));t[0]=g;for(const v of a)t[++k]=v;g=0;
}}];
