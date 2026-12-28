const fs=require('fs'),vm=require('vm'),path=require('path');
const host='https://djnaoyaman.github.io',prefix='/cratediggin/',id='test-track',key='mina:consent:cratediggin:v1';
function fixture(opts={}){
 const listeners={},storage=new Map(Object.entries(opts.storage||{})),session=new Map(Object.entries(opts.session||{})),scripts=[],nodes=[];
 const loc=new URL(opts.url||host+prefix),canon={url:opts.canonical===undefined?host+loc.pathname.replace(/\/index\.html$/,'/'):opts.canonical},values={};
 const store=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)});
 const elem=tag=>({tag,children:[],attrs:{},events:{},setAttribute(k,v){this.attrs[k]=v},append(...v){this.children.push(...v)},after(v){nodes.push(v)},addEventListener(k,f){this.events[k]=f},focus(){}});
 const source={},frame={contentWindow:source};
 const doc={body:elem('body'),cookie:opts.cookie||'',prerendering:opts.prerendering||false,head:{appendChild(n){scripts.push(n)}},
 querySelector(s){if(s==='footer')return elem('footer');if(s.includes('canonical'))return canon.url?{getAttribute:()=>canon.url}:null;if(s.includes('robots'))return opts.noindex?{getAttribute:()=> 'noindex'}:null;return null;},
 createElement:elem,addEventListener(k,f){(listeners[k]??=[]).push(f)},getElementById(k){if(k==='sample-yt')return frame;return {value:values[k]||'',getAttribute:()=>k==='my-crate-tab'&&opts.privateCrate?'true':'false',hidden:false}}};
 const window={CrateMINARoutes:{[prefix]:{content_group:'catalog',content_id:'home'},[prefix+'tracks/'+id+'.html']:{content_group:'song',content_id:id},[prefix+'tracks/']:{content_group:'catalog',content_id:'tracks'}},addEventListener(k,f){(listeners[k]??=[]).push(f)},...opts.window};
 window.top=opts.iframe?{}:window;window.self=window;
 const ctx={window,document:doc,location:loc,navigator:{userAgent:'Reader',...opts.navigator},localStorage:store(storage),sessionStorage:store(session),URL,URLSearchParams,console};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/assets/analytics-privacy.js'),'utf8'),ctx);
 const api=window.CrateAnalyticsPrivacy;
 const events=()=>Array.from(window.dataLayer||[]).filter(a=>a[0]==='event');
 const section=nodes[0],toggle=section?.children[0],details=section?.children[1],yes=details?.children[1],no=details?.children[3];
 const navigate=p=>{loc.href=host+p;canon.url=host+loc.pathname;api?.view();};
 const fire=(type,e)=>{for(const fn of listeners[type]||[])fn(e);};
 return {ctx,api,window,doc,loc,canon,storage,scripts,events,listeners,yes,no,toggle,navigate,source,values,fire};
}
module.exports={fixture,host,prefix,id,key};
