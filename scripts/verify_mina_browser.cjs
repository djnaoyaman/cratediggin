/* Isolation: every URL intercepted. No external network, no actual analytics or media. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ROOT=path.resolve('dist'),HOST='https://djnaoyaman.github.io',PREFIX='/cratediggin/',KEY='mina:consent:cratediggin:v1';
const ct={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
async function fixture(browser,requests,options={}){
 const {storage={},reader=true,width=390,...extra}=options;
 const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',userAgent:'MINA isolated reader fixture',...extra});
 await c.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='www.googletagmanager.com'){
   requests.push(u.href);return r.fulfill({status:200,contentType:'application/javascript',body:'window.__minaTagStub=1;'});
  }
  if(u.origin!==HOST||!u.pathname.startsWith(PREFIX))return r.abort();
  let filename=path.resolve(ROOT,decodeURIComponent(u.pathname.slice(PREFIX.length)));
  if(filename!==ROOT&&!filename.startsWith(ROOT+path.sep))return r.abort();
  if(fs.existsSync(filename)&&fs.statSync(filename).isDirectory())filename=path.join(filename,'index.html');
  if(!fs.existsSync(filename)||!fs.statSync(filename).isFile())return r.fulfill({status:404,contentType:'text/html',body:fs.readFileSync(path.join(ROOT,'404.html'))});
  return r.fulfill({status:200,contentType:ct[path.extname(filename)]||'application/octet-stream',body:fs.readFileSync(filename)});
 });
 await c.addInitScript(({reader,storage})=>{if(reader)Object.defineProperty(Navigator.prototype,'webdriver',{get:()=>false});for(const [k,v] of Object.entries(storage))localStorage.setItem(k,v)},{reader,storage});
 return c;
}
const events=p=>p.evaluate(()=>Array.from(window.dataLayer||[]).filter(x=>x[0]==='event').map(x=>[x[1],x[2]]));
const views=p=>p.evaluate(()=>Array.from(window.dataLayer||[]).filter(x=>x[0]==='event'&&x[1]==='page_view').length);
const waitViews=(p,n)=>p.waitForFunction(n=>Array.from(window.dataLayer||[]).filter(x=>x[0]==='event'&&x[1]==='page_view').length===n,n,{timeout:20000});
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [390,1200]){
   const requests=[],c=await fixture(browser,requests,{width}),p=await c.newPage();
   await p.goto(HOST+PREFIX,{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.CrateAnalyticsPrivacy&&document.getElementById('search'),null,{timeout:25000});
   assert.equal(requests.length,0);assert.equal((await events(p)).length,0);
   await p.getByRole('button',{name:'アクセス解析の設定　オフ',exact:true}).click();
   await p.getByRole('button',{name:'許可する',exact:true}).click();await waitViews(p,1);
   await p.waitForFunction(()=>window.__minaTagStub===1);assert.equal(requests.length,1);assert.equal(requests[0],'https://www.googletagmanager.com/gtm.js?id=GTM-5C8NB8QH');
   await p.evaluate(()=>window.__minaDocumentToken=1);
   await p.locator('header [data-nav="songs"]').click();await waitViews(p,2);
   assert.equal(new URL(p.url()).pathname,PREFIX+'tracks/');assert.equal(await p.evaluate(()=>window.__minaDocumentToken),1);
   const actual=await p.evaluate(()=>window.CrateMINARoutes);
   const trackPaths=Object.keys(actual).filter(k=>/^\/cratediggin\/tracks\/[a-zA-Z0-9_-]+\.html$/.test(k));
   assert(trackPaths.length>0);
   assert(trackPaths.every(k=>actual[k].content_group==='song'&&actual[k].content_id===k.split('/').pop().replace(/\.html$/,'')));
   assert(!Object.keys(actual).some(k=>k.startsWith('/cratediggin/songs/')));
   const firstTrack=trackPaths[0], alias=firstTrack.replace(PREFIX+'tracks/',PREFIX+'songs/');
   assert(!fs.readFileSync(path.join(ROOT,alias.slice(PREFIX.length)),'utf8').includes('MINA_ANALYTICS'));
   await p.evaluate(()=>{window.CrateAnalyticsPrivacy.view();window.CrateAnalyticsPrivacy.view()});assert.equal(await views(p),2);
   await p.goBack({waitUntil:'domcontentloaded'});await waitViews(p,3);assert.equal(new URL(p.url()).pathname,PREFIX);assert.equal(await p.evaluate(()=>window.__minaDocumentToken),1);
   await p.locator('header [data-nav="songs"]').click();await waitViews(p,4);
   const es=await events(p);assert(es.every(x=>x[1].site_id==='cratediggin'&&x[1].send_to==='G-H8FLV1B8H1'&&x[1].page_referrer===''&&!x[1].page_location.includes('?')));
   await p.locator('#search').fill('PRIVATE PROBE');await p.waitForFunction(()=>window['ga-disable-G-H8FLV1B8H1']===true);
   await p.evaluate(()=>{window.CrateAnalyticsPrivacy.view();window.CrateAnalyticsPrivacy.send('share',{method:'native',query:'PRIVATE PROBE'});});
   assert.deepEqual(await events(p),es);
   await p.goto(HOST+PREFIX+'tracks/',{waitUntil:'domcontentloaded'});await waitViews(p,1);
   await p.getByRole('button',{name:'アクセス解析の設定　オン',exact:true}).click();await p.getByRole('button',{name:'許可しない',exact:true}).click();
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),KEY),'denied');await p.reload({waitUntil:'domcontentloaded'});
   assert.equal((await events(p)).length,0);assert.equal(requests.length,2);await c.close();
   // A public canonical song and its legacy redirect are tested against
   // the real generated allowlist, with network and event delivery isolated.
   const trackReq=[],tc=await fixture(browser,trackReq,{width,storage:{[KEY]:'granted'}}),tp=await tc.newPage();
   await tp.goto(HOST+alias,{waitUntil:'commit'});
   await tp.waitForURL(HOST+firstTrack);await waitViews(tp,1);
   const expectedId=actual[firstTrack].content_id;
   const accepted=await tp.evaluate(id=>window.CrateAnalyticsPrivacy.send('playback_start',{song_id:id,content_type:'song'}),expectedId);
   assert.equal(accepted,true);
   const trackEvents=await events(tp);assert.equal(trackEvents.length,2);
   assert.equal(trackEvents[0][1].content_group,'song');assert.equal(trackEvents[0][1].page_location,HOST+firstTrack);
   assert.equal(trackEvents[1][0],'playback_start');assert.equal(trackEvents[1][1].item_id,expectedId);
   await tp.waitForFunction(()=>window.__minaTagStub===1);assert.equal(trackReq.length,1);await tc.close();
  }
  for(const [suffix,storage,opts] of [['404.html',{},{}],['missing.html',{},{}],['?q=PRIVATE',{},{}],['?preview=1',{},{}],['?qa=true',{},{}],['?gtm_debug=1',{},{}],['?via=test',{},{}],['?mina_internal=1',{},{}],['#debug',{},{}],['',{'mina:production':'1'},{}],['',{'ga-disable-G-71ENPHWEJH':'true'},{}],['',{}, {userAgent:'CodexBrowser fixture'}],['',{}, {reader:false}]]){
   const req=[],c=await fixture(browser,req,{storage:{[KEY]:'granted',...storage},...opts}),p=await c.newPage();
   await p.goto(HOST+PREFIX+suffix,{waitUntil:'load'});
   if(suffix.startsWith('?')||suffix.startsWith('#')){
    await p.waitForFunction(()=>window.CrateAnalyticsPrivacy&&document.getElementById('search'),null,{timeout:25000});
    await p.evaluate(()=>{history.replaceState(history.state,'',location.pathname);window.CrateAnalyticsPrivacy.view();window.CrateAnalyticsPrivacy.view();});
    await p.locator('header [data-nav="songs"]').click();
    await p.waitForURL(u=>u.pathname===PREFIX+'tracks/');
    await p.evaluate(()=>window.CrateAnalyticsPrivacy.view());
    await p.getByRole('button',{name:'アクセス解析の設定　オフ',exact:true}).click();
    assert(await p.getByRole('button',{name:'許可する',exact:true}).isDisabled(),suffix);
   }
   assert.equal((await events(p)).length,0,suffix);assert.equal(req.length,0,suffix);await c.close();
  }
  console.log('PASS isolated Chromium 390/1200, consent/SPA/back/refusal, search, 404, production and legacy opt-out; all external requests intercepted');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
