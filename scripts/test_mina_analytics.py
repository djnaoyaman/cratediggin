from pathlib import Path
import tempfile
import unittest
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from mina_analytics import finalize_mina, MARK, OFFICIAL
from hashlib import sha256

class MINABuildTest(unittest.TestCase):
    def test_canonical_allowlist_preserves_markup_and_reapplies(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);old={}
            def page(rel,path,robots='index',extra=''):
                p=root/rel;p.parent.mkdir(parents=True,exist_ok=True)
                old[p]='<html><head><meta name="robots" content="'+robots+'"><link rel="canonical" href="'+OFFICIAL+'/'+path+'"><script defer src="/cratediggin/app.js?v=1"></script></head><body><main>Original</main><footer>Footer</footer></body></html>'+extra
                p.write_text(old[p],encoding='utf-8')
            for rel,path in [('index.html',''),('tracks/a.html','tracks/a.html'),('editor.html','editor.html'),('artists/0123456789abcdef.html','artists/0123456789abcdef.html'),('artists/named-feature.html','artists/named-feature.html'),('producers/producer-feature.html','producers/producer-feature.html')]:page(rel,path)
            page('404.html','404.html','noindex')
            page('songs/a.html','tracks/a.html','noindex')
            page('private.html','private.html','noindex')
            xml='<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join('<url><loc>'+OFFICIAL+'/'+p+'</loc></url>' for p in ['', 'tracks/a.html','editor.html','artists/0123456789abcdef.html','artists/named-feature.html','producers/producer-feature.html'])+'</urlset>'
            (root/'sitemap.xml').write_text(xml)
            (root/'analytics-privacy.js').write_text('/* fixture */')
            (root/'mina-consent.css').write_text('/* fixture */')
            (root/'original.webp').write_bytes(b'fixture-original-image')
            image=sha256((root/'original.webp').read_bytes()).hexdigest()
            routes=finalize_mina(root,OFFICIAL)
            self.assertEqual(set(routes),{'/cratediggin/','/cratediggin/tracks/a.html','/cratediggin/editor.html','/cratediggin/artists/0123456789abcdef.html','/cratediggin/artists/named-feature.html','/cratediggin/producers/producer-feature.html'})
            self.assertEqual(routes['/cratediggin/tracks/a.html'],{'content_group':'song','content_id':'a'})
            self.assertEqual(routes['/cratediggin/artists/0123456789abcdef.html']['content_group'],'artist')
            self.assertEqual(routes['/cratediggin/artists/named-feature.html']['content_group'],'feature')
            self.assertEqual(routes['/cratediggin/producers/producer-feature.html']['content_group'],'feature')
            for p,text in old.items():
                new=p.read_text()
                self.assertEqual(MARK.sub('',new),text)
                self.assertEqual(new.count('<!-- MINA_ANALYTICS -->'),int(p.name in ['index.html','editor.html'] or p.parent.name in ['tracks','artists','producers']))
                if MARK.search(new):self.assertLess(new.index('mina-routes.js'),new.index('/app.js'))
            before={p:p.read_bytes() for p in root.rglob('*') if p.is_file()}
            finalize_mina(root,OFFICIAL)
            self.assertEqual(before,{p:p.read_bytes() for p in before})
            self.assertEqual((root/'sitemap.xml').read_text(),xml)
            self.assertEqual(sha256((root/'original.webp').read_bytes()).hexdigest(),image)
            # A new canonical public page must be explicit; noindex in sitemap fails closed.
            (root/'sitemap.xml').write_text(xml.replace('</urlset>','<url><loc>'+OFFICIAL+'/private.html</loc></url></urlset>'))
            with self.assertRaisesRegex(ValueError,'Noncanonical or excluded'):finalize_mina(root,OFFICIAL)

if __name__=='__main__': unittest.main()
