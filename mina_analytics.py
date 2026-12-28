"""Final output gate: canonical sitemap routes only, including incremental builds."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET
import hashlib
import json
import re

OFFICIAL = 'https://djnaoyaman.github.io/cratediggin'
MARK = re.compile(r'<!-- MINA_ANALYTICS -->.*?<!-- /MINA_ANALYTICS -->', re.S)
OLD = re.compile(r'<!-- GOOGLE_ANALYTICS -->.*?<!-- /GOOGLE_ANALYTICS -->', re.S)
NS = '{http://www.sitemaps.org/schemas/sitemap/0.9}'

class Head(HTMLParser):
    def __init__(self):
        super().__init__(); self.canonical=[]; self.excluded=False
    def handle_starttag(self, tag, attrs):
        attrs=dict(attrs)
        if tag=='link' and attrs.get('rel')=='canonical': self.canonical.append(attrs.get('href'))
        if tag=='meta' and (attrs.get('name','').lower() in ('robots','googlebot') and 'noindex' in attrs.get('content','').lower() or attrs.get('http-equiv','').lower()=='refresh'): self.excluded=True

def clean(text):
    # A previous MINA pass can be reapplied; a legacy cached block may never survive.
    return OLD.sub('', MARK.sub('', text))

def finalize_mina(dist, host):
    dist=Path(dist); host=host.rstrip('/')
    sitemap=dist/'sitemap.xml'
    if not sitemap.is_file(): raise ValueError('Missing authoritative sitemap')
    root=ET.parse(sitemap).getroot()
    routes={}; allowed={}
    base=urlsplit(host).path.rstrip('/')+'/'
    for loc in root.findall(NS+'url/'+NS+'loc'):
        u=loc.text or ''
        if not u.startswith(host+'/'): raise ValueError('Unexpected sitemap host: '+u)
        p=urlsplit(u)
        if p.query or p.fragment or not p.path.startswith(base) or '..' in p.path.split('/'): raise ValueError('Unsafe sitemap path')
        rel=p.path[len(base):]
        target=dist/(rel+'index.html' if not rel or rel.endswith('/') else rel)
        if not target.is_file() or target.suffix!='.html' or target.name=='404.html' or target in allowed: raise ValueError('Invalid sitemap file: '+u)
        text=clean(target.read_text(encoding='utf-8')); head=Head();head.feed(text)
        if head.canonical!=[u] or head.excluded or '</head>' not in text or '<footer' not in text: raise ValueError('Noncanonical or excluded sitemap file: '+u)
        parts=rel.strip('/').removesuffix('.html').split('/')
        content_id=parts[-1] or 'home'
        # URL migration has already moved song URLs to tracks/ and feature
        # URLs to artists/ or producers/. Artist IDs are generated SHA-256
        # prefixes; named IDs under those prefixes identify feature articles.
        group='catalog'
        if len(parts)>1:
            if parts[0]=='tracks': group='song'
            elif parts[0]=='artists': group='artist' if re.fullmatch(r'[0-9a-f]{16}',content_id) else 'feature'
            elif parts[0]=='producers': group='feature'
            elif parts[0]=='guides': group='guide'
        routes[p.path]={'content_group':group,'content_id':content_id}
        allowed[target]=u
    if not routes:raise ValueError('Empty sitemap')
    routes_js=dist/'mina-routes.js'; payload='window.CrateMINARoutes = '+json.dumps(routes,ensure_ascii=True,separators=(',',':'),sort_keys=True)+';\n'
    if host==OFFICIAL:
        routes_js.write_text(payload,encoding='utf-8')
        def asset(name):
            p=dist/name
            if not p.is_file():raise ValueError('Required analytics asset missing: '+name)
            return base+name+'?v='+hashlib.sha256(p.read_bytes()).hexdigest()[:16]
        tags='<!-- MINA_ANALYTICS --><link rel="stylesheet" href="'+asset('mina-consent.css')+'"><script defer src="'+asset('mina-routes.js')+'"></script><script defer src="'+asset('analytics-privacy.js')+'"></script><!-- /MINA_ANALYTICS -->'
    else:
        routes_js.unlink(missing_ok=True);tags=''
    for page in dist.rglob('*.html'):
        before=page.read_text(encoding='utf-8'); original=clean(before)
        if re.search(r'googletagmanager\.com/|\bgtag\s*\(|G-71ENPHWEJH|<!-- GOOGLE_ANALYTICS',original,re.I):raise ValueError('Unrecognized legacy tag: '+str(page))
        # Place the gate before app.js (all scripts are deferred). The route hooks
        # only measure once the app has updated the canonical URL.
        if host==OFFICIAL and page in allowed:
            app=re.search(r'<script\b[^>]*src="[^"]*/app\.js(?:\?[^"]*)?"[^>]*>',original)
            after=original[:app.start()]+tags+original[app.start():] if app else original.replace('</head>',tags+'</head>',1)
            assert MARK.sub('',after)==original and after.count('<!-- MINA_ANALYTICS -->')==1
        else:after=original
        if before!=after:page.write_text(after,encoding='utf-8')
    print(f'MINA gate: {len(routes)} canonical pages; all other HTML excluded; source markup preserved')
    return routes
