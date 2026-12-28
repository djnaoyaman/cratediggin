/* MINA Official: consent-gated, fixed public routes, no automatic or query-derived events. */
(() => {
 'use strict';
 const host='https://djnaoyaman.github.io', prefix='/cratediggin/', site='cratediggin';
 const measurement='G-H8FLV1B8H1', container='GTM-5C8NB8QH';
 const disable='ga-disable-'+measurement, legacyDisable='ga-disable-G-71ENPHWEJH';
 const consent='mina:consent:'+site+':v1';
 const internal=['mina:production','mina:opt-out','mina_internal','mina_analytics_disabled','mina.kpp.internal','kpp_internal','mina.kikizake.internal','buncho.analytics.qa',legacyDisable];
 const routes=window.CrateMINARoutes;
 if (!routes || location.origin!==host || window.top!==window.self || !document.body ||
     window.CrateAnalyticsPrivacy || window.gtag || window.google_tag_manager ||
     window.dataLayer!==undefined || document.querySelector('script[src*="googletagmanager.com/"]')) return;
 function route() {
  const path=location.pathname.replace(/\/index\.html$/,'/');
  const item=Object.hasOwn(routes,path) && routes[path];
  if (!path.startsWith(prefix) || !item || document.querySelector('link[rel="canonical"]')?.getAttribute('href')!==host+path ||
      document.querySelector('meta[name="robots"]')?.getAttribute('content')?.toLowerCase().includes('noindex')) return null;
  return {site_id:site, site_category:'music', content_group:item.content_group, content_id:item.content_id,
          page_location:host+path, page_title:'MINA | Crate Diggin | '+item.content_id, page_referrer:''};
 }
 let blockedDocument=false;
 let started=false, stopped=false, failed=false, lastPath=null, currentPage=null;
 // Capture the entry URL synchronously, before SPA navigation can remove its flags.
 // Once a forbidden URL was observed, this document must never start analytics.
 function captureExclusion() {
  try {
   const query=new URLSearchParams(location.search);
   if(query.get('mina_no_track')==='1'||query.get('mina_internal')==='1') localStorage.setItem('mina:production','1');
   if([...query.keys()].some(k=>/^(?:q|s|search|query|keyword)$|^(?:(?:qa|debug|preview|test|analytics|release|mina_preview|mina_internal|mina_no_track)(?:$|[_-])|gtm_)/i.test(k)) ||
      query.get('via')==='test' || (location.hash && /^#(?:\/|preview|debug|qa|test|gtm_)/i.test(location.hash))) blockedDocument=true;
  } catch { blockedDocument=true; }
  if(blockedDocument)stop();
  return blockedDocument;
 }
 captureExclusion();
 if (!route()) return;
 const on=v=>v==='1'||v==='true';
 function choice() {
  try {
   if (captureExclusion() || !route() || ['search','timeline-search','reading-search'].some(id=>document.getElementById(id)?.value?.trim()) ||
       document.getElementById('my-crate-tab')?.getAttribute('aria-pressed')==='true' || navigator.webdriver || /CodexBrowser|HeadlessChrome/i.test(navigator.userAgent||'') ||
       navigator.globalPrivacyControl || navigator.doNotTrack==='1' || window.doNotTrack==='1' ||
       window.minaOptOut || window.__MINA_INTERNAL__ || window[legacyDisable]===true || (window[disable]&&!stopped) ||
       Object.keys(window).some(k=>k.startsWith('ga-disable-') && k!==disable && window[k]) ||
       internal.some(k=>on(localStorage.getItem(k))||on(sessionStorage.getItem(k))) ||
       localStorage.getItem('analytics_consent')==='denied' || sessionStorage.getItem('analytics_consent')==='denied' ||
       /(?:^|;\s*)(?:(?:mina_internal|mina_analytics_disabled|kpp_internal|mina:production|mina:opt-out|ga-disable-G-71ENPHWEJH)=(?:1|true)|analytics_consent=denied)(?:;|$)/.test(document.cookie)) return 'blocked';
   return localStorage.getItem(consent)==='granted' ? 'granted' : 'denied';
  } catch { return 'blocked'; }
 }
 function stop(){if(started){stopped=true;window[disable]=true;}}
 function tag(){window.dataLayer.push(arguments);}
 function canSend(){
  if(stopped||failed||document.prerendering||choice()!=='granted'){if(started&&choice()!=='granted')stop();return false;}
  return true;
 }
 function publish(name,fields){
  const page=route();
  if(!started||!page||!canSend()||!currentPage||page.page_location!==currentPage.page_location) return false;
  tag('event',name,{...page,...fields,send_to:measurement});
  return true;
 }
 function start(page){
  if(started||!canSend())return;
  started=true;window.dataLayer=[];
  tag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',personalization_storage:'denied'});
  tag('set',{...page,send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,ads_data_redaction:true,url_passthrough:false});
  window.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
  const script=document.createElement('script');script.async=true;script.referrerPolicy='no-referrer';
  script.src='https://www.googletagmanager.com/gtm.js?id='+container;
  script.onerror=()=>{failed=true;stop();refresh();};
  document.head.appendChild(script);
 }
 function view(){
  const page=route();
  if(!page||!canSend())return;
  try{
   start(page);
   if(!started||lastPath===page.page_location)return;
   currentPage=page;
   tag('set',page);
   if(publish('page_view',{}))lastPath=page.page_location;
  }catch{failed=true;stop();}
 }
 function check(){if(started&&choice()!=='granted')stop();refresh(false);}
 const exact=(v,values)=>typeof v==='string'&&values.includes(v);
 function song(v){return typeof v==='string' && /^[A-Za-z0-9_-]+$/.test(v) && Object.hasOwn(routes,prefix+'tracks/'+v+'.html');}
 function send(name,p={}){
  // This boundary rebuilds every payload from public IDs and fixed enumerations.
  if(!p||typeof p!=='object')return false;
  let fields;
  if(name==='playback_start'&&song(p.song_id)&&exact(p.content_type,['song','album']))fields={content_type:p.content_type,item_id:p.song_id};
  else if(name==='sample_playback_start'&&song(p.song_id))fields={content_type:'song',item_id:p.song_id};
  else if(name==='select_filter'&&exact(p.filter_key,['region','era','producer','connection','sound','research','sort']))fields={filter_key:p.filter_key};
  else if(name==='select_listening_shelf')fields={}; // No selected collection or playlist identifiers.
  else if(name==='art_open')fields={};
  else if(name==='share'&&exact(p.method,['native','copy_link']))fields={method:p.method,content_type:'page'};
  else if(name==='site_transition'&&exact(p.destination_site_id,['premiumcuts','suburbia_classica']))fields={destination_site_id:p.destination_site_id};
  else return false;
  return publish(name,fields);
 }
 window.CrateAnalyticsPrivacy=Object.freeze({view,check,send,captureExclusion});
 const panel=document.createElement('section');
 panel.className='mina-analytics-consent';panel.setAttribute('aria-label','アクセス解析の設定');
 const button=label=>{const b=document.createElement('button');b.type='button';b.textContent=label;return b;};
 const toggle=button('アクセス解析の設定'), details=document.createElement('div');
 details.hidden=true;details.id='mina-analytics-details';
 toggle.setAttribute('aria-controls',details.id);toggle.setAttribute('aria-expanded','false');
 const yes=button('許可する'), no=button('許可しない');
 details.append(' 閲覧・再生・共有などの利用状況をGoogle アナリティクスで集計し、サイト改善に利用します。検索語や入力内容は送信せず、広告には利用しません。許可するとCookieを使用します。18歳未満の方は保護者が選択してください。設定はいつでも変更できます。 ',yes,' ',no);
 panel.append(toggle,details);document.querySelector('footer').after(panel);
 function refresh(allowView=true){
  const c=choice();if(c!=='granted')stop();else if(allowView)view();
  yes.disabled=c==='blocked';
  toggle.setAttribute('aria-pressed',String(c==='granted'&&!failed&&!stopped));
  toggle.textContent='アクセス解析の設定　'+(failed?'読込失敗':c!=='granted'?'オフ':stopped?'次の表示からオン':'オン');
 }
 toggle.addEventListener('click',()=>{details.hidden=!details.hidden;toggle.setAttribute('aria-expanded',String(!details.hidden));refresh(false);});
 function choose(value){
  try{if(value==='denied'||choice()!=='blocked')localStorage.setItem(consent,value);}catch{stop();}
  details.hidden=true;toggle.setAttribute('aria-expanded','false');refresh();toggle.focus();
 }
 yes.addEventListener('click',e=>{if(e.isTrusted)choose('granted');});no.addEventListener('click',()=>choose('denied'));
 // Popstate renders the canonical route in router.js; the completed view records the new page.
 window.addEventListener('popstate',()=>{if(captureExclusion())stop();const page=route();if(page&&choice()!=='granted')stop();});
 ['storage','hashchange'].forEach(e=>window.addEventListener(e,()=>refresh(false)));
 window.addEventListener('pageshow',e=>{if(e.persisted)lastPath=null;refresh();});
 document.addEventListener('input',e=>{if(['search','timeline-search','reading-search'].includes(e.target?.id))check();},true);
 document.addEventListener('change',e=>{const el=e.target;if(e.isTrusted&&el?.tagName==='SELECT'&&['region','era','producer','connection','sound','research','sort'].includes(el.id))send('select_filter',{filter_key:el.id});});
 document.addEventListener('click',e=>{if(!e.isTrusted||e.button!==0)return;if(e.target.closest?.('#my-crate-tab')){check();return;}const b=e.target.closest?.('[data-crate],#art-open');if(!b)return;if(b.hasAttribute('data-crate'))send('select_listening_shelf');else if(document.getElementById('art-view')?.hidden===false)send('art_open');});
 document.addEventListener('click',e=>{
  if(!e.isTrusted||e.button!==0)return;
  const a=e.target.closest?.('a[href]');if(!a)return;
  try{const u=new URL(a.href,location.origin);if(u.origin!==host||u.search||u.hash)return;
   if(u.pathname==='/premiumcuts/'||u.pathname.startsWith('/premiumcuts/'))send('site_transition',{destination_site_id:'premiumcuts'});
   else if(u.pathname==='/suburbia-classica/'||u.pathname.startsWith('/suburbia-classica/'))send('site_transition',{destination_site_id:'suburbia_classica'});
  }catch{}
 });
 const states=new WeakMap();
 window.addEventListener('message',e=>{
  if(!['https://www.youtube.com','https://www.youtube-nocookie.com'].includes(e.origin))return;
  const frame=document.getElementById('sample-yt');if(!frame?.contentWindow||e.source!==frame.contentWindow)return;
  let data;try{data=typeof e.data==='string'?JSON.parse(e.data):e.data;}catch{return;}
  const state=data?.event==='onStateChange'?data.info:data?.event==='infoDelivery'?data.info?.playerState:undefined;
  if(![0,1,2,3,5,-1].includes(state))return;
  const prior=states.get(frame);states.set(frame,state);if(state!==1||prior===1)return;
  const id=location.pathname.match(/\/tracks\/([a-zA-Z0-9_-]+)\.html$/)?.[1];send('sample_playback_start',{song_id:id});
 });
 ['visibilitychange','prerenderingchange'].forEach(e=>document.addEventListener(e,()=>refresh()));
 refresh(false);
})();
