// comparisons of undefined, booleans and integers
const I=new Int32Array(3);
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
const u=I[ctx.tick];let f=ctx.tick>2;t[0]=f==1?1:2;t[1]=u==f?1:2;t[2]=u==false?1:2;t[3]=(u===0)==f?1:2;t[4]=f<1?1:2;t[5]=f>=u?1:2;t[6]=f+u;t[7]=f*2-u;
}}];
