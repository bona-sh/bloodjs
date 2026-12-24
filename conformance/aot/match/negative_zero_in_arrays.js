// -0 stored in arrays and read through ||
const a=[0,0];const b=new Float32Array(2);
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
a[0]=-(ctx.tick&1)*0;t[0]=1/a[0];b[1]=(ctx.tick&1)-1;b[0]=b[1]*0;t[1]=1/b[0];t[2]=1/(b[0]||a[0]);
}}];
