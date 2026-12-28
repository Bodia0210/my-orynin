(() => {
'use strict';
const en=window.OryninI18n?.lang==='en',t=(a,b)=>en?b:a;
const root=document.getElementById('announcement-ticker');if(!root)return;
const E=(tag,cls='',txt)=>{let x=document.createElement(tag);x.className=cls;if(txt!==undefined)x.textContent=txt;return x};
const label=E('span','ann-label',t('Оголошення','Updates')),track=E('div','ann-track'),link=E('a','ann-link'),pause=E('button','ann-control','Ⅱ'),next=E('button','ann-control','›');
label.setAttribute('aria-hidden','true');link.href='#market';track.append(link);root.append(label,track,pause,next);
pause.type=next.type='button';next.title=next.getAttribute('aria-label')||t('Наступне оголошення','Next announcement');next.setAttribute('aria-label',next.title);
let items=[],index=0,paused=matchMedia('(prefers-reduced-motion: reduce)').matches,timer,loading=false,seq=0,shown=null;
const updatePause=()=>{root.classList.toggle('ann-paused',paused);pause.textContent=paused?'▶':'Ⅱ';pause.title=paused?t('Відновити рух','Resume scrolling'):t('Зупинити рух','Pause scrolling');pause.setAttribute('aria-label',pause.title);pause.setAttribute('aria-pressed',String(paused))};
pause.onclick=()=>{paused=!paused;updatePause();if(!paused&&items.length){if(link.classList.contains('ann-moving'))return;draw()}};next.onclick=()=>{if(items.length){index=(index+1)%items.length;draw();}};
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv'}).format(new Date());
const dateLabel=d=>new Intl.DateTimeFormat(en?'en-CA':'uk-UA',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
const tripTime=d=>new Intl.DateTimeFormat(en?'en-CA':'uk-UA',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Kyiv'}).format(new Date(d));
function draw(){
 clearTimeout(timer);link.classList.remove('ann-moving');
 if(!items.length){shown=null;link.textContent=t('Переглянути місцеві оголошення →','Browse local listings →');link.title=link.textContent;link.href='#market';pause.hidden=next.hidden=true;return}
 pause.hidden=false;next.hidden=items.length<2;index=index%items.length;let r=items[index];shown=r.key;link.textContent=r.text;link.href=r.href;link.title=r.text;
 // Keep the headline immediately readable, then scroll left at a gentle pace.
 const w=link.scrollWidth;link.style.setProperty('--ann-duration',Math.max(13,5+w/33)+'s');
 void link.offsetWidth;link.classList.add('ann-moving');
}
link.addEventListener('animationend',()=>{if(!items.length||paused)return;index=(index+1)%items.length;draw()});
function liveItem(x){return (!x.lastDay||x.lastDay>=today())&&(!x.departure||Date.parse(x.departure)>Date.now())}
function removeExpired(){const fresh=items.filter(liveItem);if(fresh.length!==items.length){items=fresh;index=Math.max(0,items.findIndex(x=>x.key===shown));if(!items.some(x=>x.key===shown))draw()}}
async function rpc(method,args){
 const cfg=window.ORYNIN_CHAT_CONFIG;if(!cfg?.url||!cfg.publishableKey)throw Error('config');
 const r=await fetch(cfg.url+'/rest/v1/rpc/'+method,{method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('unavailable');const d=await r.json();return Array.isArray(d?.items)?d.items:[];
}
async function refresh(){
 if(loading)return;loading=true;const token=++seq,day=today(),end=new Date(day+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+14);
 try{
 const results=await Promise.allSettled([
 rpc('orynin_market_list',{p_scope:'public',p_category:'all',p_village:'all',p_query:'',p_offset:0}),
 rpc('orynin_ride_list',{p_scope:'public',p_kind:'all',p_village:'all',p_query:'',p_offset:0}),
 rpc('orynin_calendar_list',{p_start:day,p_end:end.toISOString().slice(0,10),p_scope:'public'})
 ]);
 if(token!==seq)return;
 const data=i=>results[i].status==='fulfilled'?results[i].value:[];
 const market=data(0).filter(r=>r.status==='published'&&r.title&&(!r.valid_until||r.valid_until>=day)).slice(0,10).map(r=>({key:'m'+r.id,text:t('Ринок: ','Market: ')+r.title+(r.valid_from&&r.valid_until?' · '+dateLabel(r.valid_from)+(r.valid_from===r.valid_until?'':' – '+dateLabel(r.valid_until)):''),href:'#market/search/'+encodeURIComponent(r.title),lastDay:r.valid_until}));
 const rides=data(1).filter(r=>r.status==='published'&&(r.kind==='request'||r.available>0)&&Date.parse(r.departure_at)>Date.now()).slice(0,10).map(r=>({key:'r'+r.id,text:(r.kind==='offer'?t('Підвезу: ','Ride offer: '):t('Шукаю попутника: ','Ride wanted: '))+r.origin+' → '+r.destination+' · '+tripTime(r.departure_at)+' · '+(r.kind==='offer'?t('місць: ','seats: ')+r.available:t('потрібно місць: ','seats needed: ')+r.capacity),href:'#rides/trip/'+r.id,departure:r.departure_at}));
 const events=data(2).filter(r=>r.title&&r.date>=day&&(!r.status||r.status==='published')).slice(0,10).map(r=>({key:'e'+r.id,text:t('Подія: ','Event: ')+dateLabel(r.date)+' · '+r.title,href:'#events/day/'+r.date,lastDay:r.date}));
 const fresh=[];for(let i=0;i<Math.max(market.length,rides.length,events.length);i++){for(const group of [market,rides,events])if(group[i])fresh.push(group[i])}
 const prior=items.find(x=>x.key===shown),idx=fresh.findIndex(x=>x.key===shown);items=fresh.filter(liveItem);index=Math.max(0,items.findIndex(x=>x.key===shown));
 // Do not restart the currently moving headline on each periodic refresh.
 const current=items[index];if(idx<0||!current||!prior||prior.text!==current.text||prior.href!==current.href)draw();else{next.hidden=items.length<2;pause.hidden=false}
 }finally{loading=false}
}
updatePause();draw();refresh();setInterval(refresh,60000);setInterval(removeExpired,1000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){removeExpired();refresh()}});window.OryninAnnouncements={refresh};
})();