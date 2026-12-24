// integers at the edge of 2^53
let a=9007199254740991;let b=-9007199254740991;
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
a=a-1;b=b+1;ctx.hud.score=a+b+(a%1000)*(b%997);t[0]=a%3;t[1]=(a*2)%7;t[2]=(a+a)%10;
}}];
