// every bit operation on Uint32Array values above 2^31
const u=new Uint32Array([4294967295,1,0,2147483648]);
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
for(let i=0;i<4;i++){t[k++]=u[i]+1;t[k++]=u[i]*u[i];t[k++]=-u[i]>>>0;t[k++]=u[i]|0;t[k++]=u[i]<<31;t[k++]=u[i]>>31;t[k++]=u[i]>>>31;t[k++]=~u[i];t[k++]=1/-u[i];}u[2]--;t[k++]=u[2];u[0]++;t[k++]=u[0];u[1]=-u[1];t[k++]=u[1];
}}];
