/* Minimal first-party traffic counters; no profile, IP, full URL, referrer, or device metadata in the database payload. */
(() => {
  'use strict';
  const cfg=window.ORYNIN_CHAT_CONFIG;
  if(!cfg?.url||!cfg?.publishableKey)return;
  const prefKey='orynin-analytics-disabled', browserKey='orynin-analytics-daily';
  const routes=new Set(['home','history','community','market','education','projects','events']);
  let previous=null;
  function privacySignal(){return navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1'}
  function disabled(){try{return privacySignal()||localStorage.getItem(prefKey)==='1'}catch{return true}}
  function route(){
    const file=location.pathname.split('/').pop();
    if(file==='chat.html')return 'chat';
    if(file==='library.html')return 'library';
    if(file==='sadowski.html'||file==='sadowski-en.html')return 'history';
    const hash=location.hash.slice(1);
    // Directory and village pages are aggregated under the existing community category.
    if(hash==='villages'||hash.startsWith('villages/'))return 'community';
    return routes.has(hash)?hash:'home';
  }
  function dayKey(){
    const parts=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Kyiv'}).formatToParts(new Date());
    const get=k=>parts.find(p=>p.type===k)?.value;
    return get('year')+'-'+get('month')+'-'+get('day');
  }
  function browserId(){
    const date=dayKey();
    let v;try{v=JSON.parse(localStorage.getItem(browserKey)||'null')}catch{}
    if(v?.date===date&&typeof v.id==='string'&&/^[0-9a-f-]{36}$/i.test(v.id))return v.id;
    const id=crypto.randomUUID();
    localStorage.setItem(browserKey,JSON.stringify({date,id}));
    return id;
  }
  function record(){
    const page=route();
    if(page===previous||disabled()||document.visibilityState==='hidden')return;
    previous=page;
    let id;try{id=browserId()}catch{return}
    fetch(cfg.url+'/rest/v1/rpc/orynin_record_visit',{
      method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json','Prefer':'return=minimal'},
      body:JSON.stringify({p_browser:id,p_page:page}),credentials:'omit',referrerPolicy:'no-referrer',keepalive:true
    }).catch(()=>{});
  }
  function preference(){
    const footer=document.querySelector('footer');
    if(!footer)return;
    const el=document.createElement('div');
    el.className='analytics-pref';el.setAttribute('data-no-translate','');
    const note=document.createElement('span'),button=document.createElement('button');
    button.type='button';
    function update(){
      const en=document.documentElement.lang==='en';
      const blocked=disabled(), signal=privacySignal();
      note.textContent=en?'Visit statistics: a random browser ID resets daily. No profile, IP address or precise location is saved in our counters.':'Статистика відвідувань: випадковий ідентифікатор браузера змінюється щодня. У лічильнику не зберігаються профіль, IP-адреса чи точне місцеперебування.';
      button.textContent=signal?(en?'Disabled by browser':'Вимкнено браузером'):blocked?(en?'Enable counting':'Увімкнути підрахунок'):(en?'Disable counting':'Вимкнути підрахунок');
      button.disabled=signal;
      button.setAttribute('aria-pressed',String(!blocked));
    }
    button.addEventListener('click',()=>{
      if(privacySignal())return;
      try{
        if(disabled()){localStorage.removeItem(prefKey);previous=null;record()}
        else{localStorage.setItem(prefKey,'1');localStorage.removeItem(browserKey)}
      }catch{}
      update();
    });
    el.append(note,button);footer.append(el);update();
  }
  function start(){
    preference();record();
    window.addEventListener('hashchange',record);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')record()});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();

