// -0 returned from functions
function f(a){if(a>2)return a*-0;return -a;}
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
t[0]=1/f(ctx.tick);t[1]=1/f(0);t[2]=1/Math.max(f(0),0);t[3]=1/(f(0)+0);t[4]=1/(f(0)-0);
}}];
