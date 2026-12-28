const {fixture,host,prefix,id,key}=require('./mina_vm_fixture.cjs');
const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const granted={[key]:'granted'}, legacy='ga-disable-G-71ENPHWEJH', next='ga-disable-G-H8FLV1B8H1';
for(const opts of [{},{storage:{[key]:'denied'}},{storage:{...granted,'mina:production':'1'}},{storage:{...granted,'mina:opt-out':'true'}},{storage:{...granted,[legacy]:'true'}},
 {storage:granted,cookie:legacy+'=true'},{storage:granted,window:{[legacy]:true}},{storage:{...granted,analytics_consent:'denied'}},
 {storage:granted,navigator:{webdriver:true}},{storage:granted,navigator:{userAgent:'CodexBrowser'}},{storage:granted,navigator:{userAgent:'HeadlessChrome'}},
 {storage:granted,navigator:{globalPrivacyControl:true}},{storage:granted,navigator:{doNotTrack:'1'}},{storage:granted,url:host+prefix+'?q=PRIVATE'},
 {storage:granted,url:host+prefix+'?mina_internal=1'},{storage:granted,url:host+prefix+'?preview=1'},{storage:granted,url:host+prefix+'?gtm_debug=1'},
 {storage:granted,url:host+prefix+'#debug'},{storage:granted,url:'http://localhost/cratediggin/'},{storage:granted,url:host+prefix+'404.html'},
 {storage:granted,url:host+prefix+'unlisted.html'}, {storage:granted,url:host+prefix+'songs/'+id+'.html',canonical:host+prefix+'tracks/'+id+'.html'},{storage:granted,canonical:host+prefix+'tracks/'},{storage:granted,noindex:true},{storage:granted,iframe:true},
 {storage:granted,prerendering:true},{storage:granted,window:{gtag(){}}},{storage:granted,session:{mina_internal:'1'}},{storage:granted,privateCrate:true}]){
 const f=fixture(opts);f.fire('pageshow',{});f.api?.view();f.api?.send('playback_start',{song_id:id,content_type:'song'});assert.equal(f.scripts.length,0,JSON.stringify(opts));assert.equal(f.events().length,0);
}
// A URL sanitizer or SPA can remove disallowed flags. The entry exclusion
// must survive this even before the first page_view or interactive consent.
for(const suffix of ['?preview=1','?q=PRIVATE','?qa=true','?gtm_debug=1','?via=test','?mina_internal=1','#debug','#/songs']){
 for(const storage of [granted,{}]){
  const x=fixture({storage,url:host+prefix+suffix});
  x.loc.href=host+prefix;x.fire('pageshow',{});x.api.view();
  x.yes.events.click({isTrusted:true});x.api.view();
  assert.equal(x.scripts.length,0,suffix);assert.equal(x.events().length,0,suffix);
 }
}
const normalized=fixture({storage:granted});
normalized.loc.href=host+prefix+'?preview=1';
assert.equal(normalized.api.captureExclusion(),true);
normalized.loc.href=host+prefix;normalized.api.view();
assert.equal(normalized.scripts.length,0);
let f=fixture();f.fire('pageshow',{});assert.equal(f.scripts.length,0);f.yes.events.click({isTrusted:false});assert.equal(f.scripts.length,0);
f.yes.events.click({isTrusted:true});assert.equal(f.scripts.length,1);
assert.equal(f.scripts[0].src,'https://www.googletagmanager.com/gtm.js?id=GTM-5C8NB8QH');assert.equal(f.scripts[0].referrerPolicy,'no-referrer');
assert.equal(f.events().length,1);assert.equal(f.events()[0][2].site_id,'cratediggin');assert.equal(f.events()[0][2].send_to,'G-H8FLV1B8H1');
const consent=Array.from(f.window.dataLayer).find(x=>x[0]==='consent')[2];for(const k of ['ad_storage','ad_user_data','ad_personalization','personalization_storage'])assert.equal(consent[k],'denied');
const router=fs.readFileSync('src/app/router.js','utf8').split(' function route(){')[0];vm.runInContext(router,f.ctx);vm.runInContext('trackPage();trackPage()',f.ctx);
assert.equal(f.events().length,1);
f.navigate(prefix+'tracks/'+id+'.html');f.navigate(prefix+'tracks/'+id+'.html?sort=title#top');assert.equal(f.events().length,2);
f.navigate(prefix);assert.equal(f.events().length,3);
assert.ok(f.events().every(x=>x[2].page_referrer===''&&!x[2].page_location.includes('?')&&!x[2].page_location.includes('#')));
f.api.send('playback_start',{song_id:id,content_type:'song',private:'PRIVATE'});f.api.send('share',{method:'native',url:'PRIVATE'});assert.equal(f.events().length,5);
for(const name of ['add_to_playlist','remove_from_playlist','restore_to_playlist','reorder_playlist','search','view_search_results'])assert.equal(f.api.send(name,{song_id:id,query:'PRIVATE'}),false);
f.api.send('playback_start',{song_id:'PRIVATE',content_type:'song'});f.api.send('share',{method:'PRIVATE'});assert.equal(f.events().length,5);assert.ok(!JSON.stringify(f.events()).includes('PRIVATE'));
f.loc.href=host+prefix+'?q=PRIVATE';f.api.check();assert.equal(f.window[next],true);f.loc.href=host+prefix;f.api.view();assert.equal(f.events().length,5);
f=fixture({storage:granted});f.fire('pageshow',{});assert.equal(f.events().length,1);
f.values.search='PRIVATE';f.fire('input',{target:{id:'search'}});assert.equal(f.window[next],true);f.api.send('share',{method:'native'});assert.equal(f.events().length,1);
f=fixture({storage:granted});f.fire('pageshow',{});f.no.events.click();assert.equal(f.storage.get(key),'denied');assert.equal(f.window[next],true);f.api.view();assert.equal(f.events().length,1);
console.log('PASS initial consent + 27 hard exclusions, 16 normalized-entry exclusion cases, route and back dedupe, safe fixed payloads, no playlist history/search, legacy refusal and opt-out');
