// switch: duplicate cases, switch(true), NaN and -0 selectors, undefined, empty bodies

export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
switch(ctx.tick){case 1:case 1:t[0]=1;break;case 2:t[0]=2;case 3:t[1]=3;break;}switch(true){case ctx.tick>3:t[2]=1;break;case ctx.tick>1:t[2]=2;break;default:t[2]=3;}switch(0/ (ctx.tick-1)){case NaN:t[3]=1;break;case 0:t[3]=2;break;case -0:t[3]=3;break;}switch(undefined){case undefined:t[4]=1;}switch(ctx.tick){}switch(ctx.tick){default:}
}}];
