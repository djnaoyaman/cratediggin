"""Check the incremental publication against the previous live inventory and an independent build."""
import hashlib,json,os,sys,subprocess,concurrent.futures,time,tempfile
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.parse import quote
from xml.etree import ElementTree as ET
from risk import Page,TRACK,read,tree
sys.path.insert(0,str(Path('scripts').resolve()))
from build_pipeline import read_cache,inventory
site='https://djnaoyaman.github.io/cratediggin/'
def snapshot(root):
    result=inventory(root)
    if not set(['index.html','editor.html','sitemap.xml','analytics-privacy.js','mina-routes.js','app.js'])<=result.keys():
        raise RuntimeError('Missing core file')
    return result
def record(root):
    result=snapshot(root)
    digest=hashlib.sha256(json.dumps(result,sort_keys=True).encode()).hexdigest()
    print('Release tree fingerprint',digest,len(result))
    with open(os.environ['GITHUB_OUTPUT'],'a') as stream: print('digest='+digest,file=stream)
    return result
def required_files(a,b):
    lost=a.keys()-b.keys()
    if lost: raise ValueError('Files lost: '+str(sorted(lost)[:20]))
def song_ids(raw):
    rows=json.loads(raw)
    ids=[r['id'] for r in rows]
    assert ids and len(set(ids))==len(ids)
    return ids
def probes(root,ids):
    samples=['index.html','tracks/index.html','editor.html','sitemap.xml','mina-routes.js','analytics-privacy.js','app.js','og-image.jpg','editor-profile.json']
    for i in (0,len(ids)//2,-1): samples.append('songs/'+ids[i]+'.html')
    signatures=list(root.rglob('*signature*.webp'))
    assert signatures,'Missing artist signature'
    samples+=sorted(x.relative_to(root).as_posix() for x in signatures)[:1]
    return {p:hashlib.sha256((root/p).read_bytes()).hexdigest() for p in samples}
def live(samples,retries):
    def verify(path):
        url=site+quote(path.removesuffix('index.html') if Path(path).name=='index.html' else path)
        try:
            with urlopen(Request(url,headers={'Cache-Control':'no-cache'}),timeout=20) as res:
                return res.status==200 and res.url==url and hashlib.sha256(res.read()).hexdigest()==samples[path]
        except OSError:return False
    pending=sorted(samples)
    for i in range(retries):
        if i:time.sleep(15)
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            pending=[p for p,ok in zip(pending,pool.map(verify,pending)) if not ok]
        if not pending:return
        print('Pending:',pending,flush=True)
    raise RuntimeError('Deployment does not match release')
def build(folder,full):
    for mode in ('plan','build'):
        cmd=[sys.executable,'scripts/build_pipeline.py',mode]
        if full:cmd+=['--cache','.mina-independent-empty']
        subprocess.run(cmd,cwd=folder,check=True,stdout=subprocess.DEVNULL,timeout=2100)
def compare(old,new,a,b):
    required_files(a,b)
    def urls(root):
        paths=[node.text for node in ET.parse(root/'sitemap.xml').findall('./{*}url/{*}loc')]
        assert paths and len(paths)==len(set(paths))
        return set(paths)
    assert urls(old)<=urls(new),'Lost sitemap URL'
    for p in ('analytics-privacy.js','robots.txt','mina-consent.css'):
        assert a.get(p)==b.get(p),p
    for p in b:
        if not p.endswith('.html') or a.get(p)==b[p]:continue
        now=Page((new/p).read_text())
        was=Page((old/p).read_text() if p in a else '')
        if p in a:
            assert (now.canon,now.private(),now.tracking)==(was.canon,was.private(),was.tracking),p
            assert was.articles<=now.articles and was.ids<=now.ids,p
        assert not now.broken_social(p,site,b)-was.broken_social(p,site,a),('broken social image',p)
        assert {k for k,u in was.social if u}<={k for k,u in now.social if u},('removed social image',p)
        assert not now.missing(p,site,b)-was.missing(p,site,a),p
        assert not (now.fragments-now.targets)-(was.fragments-was.targets),p
def test_output_social():
    # Exercise the same generated-artifact comparison used before Pages deploy.
    with tempfile.TemporaryDirectory() as tmp:
        old,new=(Path(tmp)/name for name in ('old','new'))
        tag='<meta property="og:image" content="og-image.jpg">'
        page='<html><head>'+tag+'</head><body>Sample</body></html>'
        for root in (old,new):
            root.mkdir()
            (root/'sitemap.xml').write_text('<urlset><url><loc>'+site+'</loc></url></urlset>')
            (root/'og-image.jpg').write_bytes(b'fixture')
            (root/'index.html').write_text(page)
        a=inventory(old)
        for markup,blocked in [
            (page.replace('og-image.jpg','missing.jpg'),True),
            (page.replace(tag,''),True),
            (page.replace('og-image.jpg','og-image.jpg?v=2'),False),
            (page.replace(tag,tag+'<meta name="twitter:image" content="gone.jpg">'),True),
        ]:
            (new/'index.html').write_text(markup)
            try: compare(old,new,a,inventory(new))
            except AssertionError as exc:
                assert blocked and ('social image' in str(exc)),exc
            else: assert not blocked,'Injected social preview loss was not rejected'
        print('4 generated social preview fixtures passed')
def guard():
    base=os.environ['BASE_SHA']
    level=int(os.environ['LEVEL'])
    assert level in range(1,5)
    assert not tree(base).keys()-tree('HEAD').keys()
    for f in ('mina_analytics.py','src/assets/analytics-privacy.js'):
        assert read(base,f)==read('HEAD',f),'Measurement policy change needs approval'
    prior=song_ids(read(base,'tracks.json'))
    ids=song_ids(read('HEAD','tracks.json'))
    assert set(prior)<=set(ids),'Lost track'
    cache=Path('.build-cache')
    state=read_cache(cache)
    if state and state['source_sha']==base:
        old=cache/'site'
    else:
        previous=Path(os.environ['RUNNER_TEMP'])/'previous'
        subprocess.run(['git','worktree','add','--detach',str(previous),base],check=True)
        build(previous,True)
        old=previous/'dist'
    a=snapshot(old)
    if os.environ['GITHUB_EVENT_NAME']=='pull_request':live(probes(old,prior),3)
    print('Compared release baseline',base,len(a),flush=True)
    build(Path.cwd(),level==4 or not state or state['source_sha']!=base)
    new=Path('dist')
    b=record(new)
    Path(os.environ['RUNNER_TEMP'],'independent.json').write_text(json.dumps(b,sort_keys=True))
    compare(old,new,a,b)
    assert all('songs/'+ident+'.html' in b for ident in ids)
    if level>=2:
        from PIL import Image
        for path in json.loads((Path(os.environ['RUNNER_TEMP'])/'mina-risk.json').read_text())['images']:
            with Image.open(path) as im: im.load()
    if level==4:
        test_output_social()
        for key in ('index.html','songs/'+ids[0]+'.html'):
            bad=dict(b); del bad[key]
            try: required_files(b,bad)
            except ValueError: pass
            else: raise AssertionError('Injected loss not detected')
        print('Injected index and song losses rejected')
    print('Protected',len(ids),'songs and',len(b),'files')
if __name__=='__main__':
    if sys.argv[1]=='guard':guard()
    elif sys.argv[1]=='before':
        Path(os.environ['RUNNER_TEMP'],'before.json').write_text(json.dumps(snapshot(Path('dist')),sort_keys=True))
    elif sys.argv[1]=='actual':
        a=json.loads(Path(os.environ['RUNNER_TEMP'],'before.json').read_text())
        b=record(Path('dist'))
        diff=sorted(k for k in a.keys()|b.keys() if a.get(k)!=b.get(k))
        if diff: raise ValueError('Output changed during existing QA: '+str(diff[:50]))
        Path(os.environ['RUNNER_TEMP'],'native.json').write_text(json.dumps(b,sort_keys=True))
        Path(os.environ['RUNNER_TEMP'],'mina-live.json').write_text(json.dumps(probes(Path('dist'),song_ids(Path('tracks.json').read_bytes()))))
    elif sys.argv[1]=='live':
        samples=json.loads(Path(os.environ['RUNNER_TEMP'],'mina-live.json').read_text())
        live(samples,16)
        print('Public files matching '+os.environ['GITHUB_SHA'][:12]+': '+str(len(samples))+'/'+str(len(samples)))
    else:raise ValueError('Unknown action')
