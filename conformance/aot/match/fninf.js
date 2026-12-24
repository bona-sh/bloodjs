// functions whose only exit is a return inside an endless loop
function f(n){for(;;){n=n*2+1;if(n>100)return n;}}function g(n){while(true){if(n++>5)return n;}}function h(n){do{n+=1;if(n>4)return n;}while(true);}
export const systems=[{name:"x",run(ctx){const t=ctx.transforms;let k=0;
t[0]=f(ctx.tick)+g(ctx.tick)+h(ctx.tick);
}}];
