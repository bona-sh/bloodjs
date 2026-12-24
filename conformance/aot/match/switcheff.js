// switch: case expressions with side effects run only until one matches
let x=0;
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
switch(x++){case x++:t[0]=1;break;case (x+=2,0):t[0]=2;break;case x++:t[0]=3;break;}t[1]=x;x&=1;
}}];
