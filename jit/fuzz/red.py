# red.py SCRATCH FILE OUT [MODE]: drop lines while interpreter and JIT still differ
import subprocess,sys
S,f,o=sys.argv[1:4]; mode=sys.argv[4] if len(sys.argv)>4 else 'soon'
def run(m):
    try: r=subprocess.run([S+'/tpd',m,o],capture_output=True,text=True,timeout=5)
    except subprocess.TimeoutExpired: return None
    return r.stdout if r.returncode==0 else None
def bad(ls):
    open(o,'w').write('\n'.join(ls)); a=run('vm')
    if not a or 'rror' in a: return False
    b=run(mode); return b!=a
ls=open(f).read().split('\n'); assert bad(ls)
n=len(ls)//2
while n:
    i=0; ch=False
    while i<len(ls):
        t=ls[:i]+ls[i+n:]
        if bad(t): ls=t; ch=True
        else: i+=n
    if not ch or n>1: n//=2
    elif n==1 and not ch: break
bad(ls); print('\n'.join(ls))
