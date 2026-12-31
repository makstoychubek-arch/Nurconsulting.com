# Поставить изменения ветки на локальный сайт Мака: python3 ins.py <имя копии> <старый коммит> HEAD [--dry]
import hashlib,shutil,re,os,subprocess,sys
S=os.path.expanduser('~/Documents/NR SPACE/site/'); R='/tmp/nr-new/repo/'; B='/tmp/nr-new/base2/'
K=os.path.expanduser('~/Documents/NR SPACE/local/backup/')+sys.argv[1]+'/'
OLD,NEW=sys.argv[2],sys.argv[3]
g_=lambda *a:subprocess.run(['git','-C',R]+list(a),capture_output=True).stdout
rd=lambda p:open(p,encoding='utf-8').read()
ch=[l.split('\t') for l in g_('diff','--name-status','--no-renames',OLD,NEW).decode().splitlines()]
MINE=('dashboard.html','CLAUDE.md','nr-mono.css')
F=[f for s,f in ch if f not in ('nr-term.js','nr-term_test.js') and s!='D' and not f.startswith('dist/') and f not in MINE and not f.startswith(('supabase/','scripts/mac/'))]
skip=[]
M={}
os.makedirs(B,exist_ok=True)
for f in list(F)+[x for x in ('CLAUDE.md','nr-mono.css') if any(x==c[1] for c in ch)]:
    b=g_('show',OLD+':'+f)
    if not os.path.exists(S+f): M[f]=open(R+f,'rb').read(); continue
    cur=open(S+f,'rb').read()
    if cur==b or cur==open(R+f,'rb').read(): M[f]=open(R+f,'rb').read(); continue
    p=B+os.path.basename(f); open(p,'wb').write(b)
    r=subprocess.run(['git','merge-file','-p']+(['--union'] if f=='CLAUDE.md' else [])+[S+f,p,R+f],capture_output=True)
    assert r.returncode==0,('conflict',f,r.returncode)
    M[f]=r.stdout; print('merged',f)
h=rd(S+'dashboard.html'); g=rd(R+'dashboard.html'); old=g_('show',OLD+':dashboard.html').decode()
P=r'dist/([\w-]+)\.([0-9a-f]{8,12})\.((?:min\.)?(?:js|css))'
a={(m[0],m[2]):m[1] for m in re.findall(P,old)}; n={(m[0],m[2]):m[1] for m in re.findall(P,g)}
D={}
for k,v in n.items():
    if a.get(k)==v or k[0] in ('nr-mono','nr-term'): continue
    name='dist/%s.%s.%s'%(k[0],v,k[1]); D[name]=1
    if k in a:
        cur=re.search(r'dist/'+re.escape(k[0])+r'\.([0-9a-f]{8,12})\.'+re.escape(k[1]),h)
        assert cur and cur[1]==a[k],('someone changed',name,cur and cur[1],a[k])
        h=h.replace(cur[0],name)
    else:
        t='<script src="/%s"></script>'%name; i=g.index(t); prev=re.findall(r'<script src="/dist/([\w-]+)\.',g[:i])[-1]
        q=re.search(r'<script src="/dist/'+re.escape(prev)+r'\.[^"]*"></script>',h); assert q,prev; h=h[:q.end()]+t+h[q.end():]
    print(name)
if 'nr-mono.css' in M:
    css='dist/nr-mono.'+hashlib.sha1(M['nr-mono.css']).hexdigest()[:10]+'.css'; h,k=re.subn(r'dist/nr-mono\.[0-9a-f]{10}\.css',css,h); assert k
h=re.sub(r'(<meta name="nr-build" content=")[^"]*',lambda m:m[1]+hashlib.sha1(h.encode()).hexdigest()[:10],h)
strip=lambda s:re.sub(P,'',re.sub(r'<script src="/[^"]*"></script>','',re.sub(r'nr-build" content="[^"]*','',s)))
if strip(old)!=strip(g): print('NOTE: dashboard.html markup changed too')
sub=[('active{color:var(--text-muted) !important;box-shadow:none !important}','active{color:var(--text-muted) !important;background:transparent !important}'),('{color:var(--text-primary) !important;box-shadow:inset 0 -2px 0 var(--text-primary) !important}','{color:var(--text-primary) !important;background:var(--nr-tab2) !important}')]
for x,y in sub:
    if h.count(x)==1: h=h.replace(x,y)
    else: print('no',x[:40])
TS=[("' + (real > 0 ? pf(np / real * 100) : '–') + '</span>')","' + pf(np / mx * 100) + '</span>')"),("(real > 0 ? pf(Math.abs(v) / real * 100, 0) : '–')","pf(Math.abs(v) / mx * 100, 0)"),("(r > 0 ? pf(v / r * 100) : '–')","pf(r ? v / r * 100 : 0)"),
("{ var ft = forecast(M[m], D, k); L.push(['fc', 'Прогноз', k !== 'np' ? '--text-primary' : sum(M[m], R.a, R.b, k) + ft[ft.length - 1][1] < 0 ? '--red' : '--green', 1]); }","L.push(['fc', 'Прогноз', k === 'np' ? '--green' : '--text-primary', 1]);")]
t=rd(S+'nr-term.js'); f0=re.search(r'dist/nr-term\.\w+\.min\.js',h)[0]; assert rd(S+f0)==t
for new,o in TS:
    if t.count(new)==0:
        assert t.count(o)==1,o; t=t.replace(o,new)
tn='dist/nr-term.'+hashlib.sha1(t.encode()).hexdigest()[:10]+'.min.js'; h=h.replace(f0,tn); M['nr-term.js']=t.encode(); print(tn)
if '--dry' in sys.argv: print('dry',sorted(M)); sys.exit()
os.makedirs(K,exist_ok=True)
for f in list(M)+['dashboard.html']:
    if os.path.exists(S+f): shutil.copy(S+f,K+f.replace('/','__'))
for d in D: shutil.copy(R+d,S+d)
if 'nr-mono.css' in M: open(S+css,'wb').write(M['nr-mono.css'])
for f,b in M.items(): os.makedirs(os.path.dirname(S+f) or '.',exist_ok=True); open(S+f,'wb').write(b)
open(S+tn,'w',encoding='utf-8').write(t)
miss=[m for m in re.findall(r'dist/[\w.-]+\.(?:js|css)',h) if not os.path.exists(S+m)]; assert not miss,miss
open(S+'dashboard.html','w',encoding='utf-8').write(h); print('ok',len(M))
