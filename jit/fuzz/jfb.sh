#!/bin/zsh
# jfb.sh SCRATCH FROM TO: random programs, Node, interpreter and JIT compared; few processes, 3 at a time
S=$1; A=$2; B=$3; D=$S/jfb; mkdir -p $D
cat > $D/node.mjs <<'Q'
import {readFileSync} from 'fs'; import vm from 'vm';
for (const f of process.argv.slice(2)) { let o=''; try { vm.runInNewContext(readFileSync(f,'utf8'),{console:{log:(...a)=>{o+=a.join(' ')+'\n'}}},{timeout:400}); } catch(e) { o='error '+e.message+'\n'; } process.stdout.write(f+' '+o); }
Q
part(){ local a=$1 b=$2 fs=(); for ((j=a;j<=b;j++)); do node $S/jfz.mjs $j $D/$j.js; fs+=($D/$j.js); done
 fs=(${(f)"$(grep -L "k === 25" $fs)"}); node $D/node.mjs $fs > $D/n.$a; fs=(${(f)"$(grep -v " error " $D/n.$a | cut -d" " -f1)"}); nice perl -e 'alarm 170; exec @ARGV' $S/tpd both $fs > $D/b.$a || echo "part $a..$b exit $?"; }
n=$(( (B-A+3)/3 )); for i in 0 1 2; do part $((A+i*n)) $(( A+i*n+n-1<B ? A+i*n+n-1 : B )) & done; wait
python3 - $S $D $A $B <<'Q'
import sys,re
S,D,A,B=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); n=(B-A+3)//3; N={};V={};J={}
for i in range(3):
    for l in open(f'{D}/n.{A+i*n}'):
        k,_,v=l.partition(' '); N[k]=v
    for l in open(f'{D}/b.{A+i*n}'):
        if l.startswith('JIT '): k,_,v=l[4:].partition(' '); J[k]=v
        else: k,_,v=l.partition(' '); V[k]=v
print('left out (Node stops them):',sum(v.startswith('error') for v in N.values())) if any(v.startswith('error') for v in N.values()) else 0
N={k:v for k,v in N.items() if k[:1]=='/' and not v.startswith('error')}
bn=[k for k in N if V.get(k)!=N[k] and not re.search(r'hypot|Math\.(sin|cos|tan|exp|log|pow|atan2)|\*\*',open(k).read())]
print(f'seeds {A}..{B}: ran {len(V)}, interpreter/Node differ {len(bn)}, JIT differs {len(J)}')
f=lambda ks:' '.join(str(x) for x in sorted((int(re.sub(r'\D','',k.split("/")[-1])) for k in ks if k[:1]=="/"))[:12])
if bn: print('node:',f(bn))
if J: print('jit:',f(J))
Q
