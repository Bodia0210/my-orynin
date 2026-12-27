(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const nf=new Intl.NumberFormat('uk-UA');
  const sections={home:'Головна',history:'Історія',community:'Спільнота та села',market:'Ринок',education:'Освіта',projects:'Ініціативи',events:'Події',library:'Бібліотека',chat:'Загальний чат'};
  const villages={orynin:'Оринін',adamivka:'Адамівка',dobrovillia:'Добровілля','zalissia-pershe':'Залісся Перше',kadyivtsi:'Кадиївці',kizia:'Кізя',niverka:'Ніверка',novovolodymyrivka:'Нововолодимирівка',paraivka:'Параївка',pidpylippia:'Підпилип’я',podoliany:'Подоляни',pryvorottia:'Привороття',ripyntsi:'Ріпинці',surzha:'Суржа',teklivka:'Теклівка',chornokozyntsi:'Чорнокозинці',shustivtsi:'Шустівці'};
  const fmt=n=>nf.format(Number(n)||0);
  const svgNS='http://www.w3.org/2000/svg';
  const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
  const svg=(tag,attrs={})=>{const n=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
  const val=v=>Math.max(0,Number(v)||0);
  const shortDate=d=>String(d).slice(5).split('-').reverse().join('.');
  const date=d=>{const s=String(d||'');return /^\d{4}-\d{2}-\d{2}$/.test(s)?s.split('-').reverse().join('.'):s};
  const ids=['browsers','views','average','accounts','approved','pending-members','pending-ideas'];
  let client,session=null,revision=0,disposed=false,authEpoch=0,loggingOut=false;
  function clearReport(){
    $('dashboard').hidden=true;
    ids.forEach(id=>{$(id).textContent='—'});
    for(const id of ['chart','daily-rows','sections','villages','idea-list'])$(id).replaceChildren();
    $('period-label').textContent='';$('report-message').textContent='';
  }
  function gate(title,message,{login=false,retry=false}={}){
    clearReport();$('gate').hidden=false;$('gate-title').textContent=title;$('gate-message').textContent=message;
    $('login').hidden=!login;$('retry').hidden=!retry;$('logout').hidden=!session;
  }
  function guest(message='Увійди до свого облікового запису сайту. Доступ до звітів має лише визначений власник.'){
    gate('Приватний кабінет',message,{login:true});
  }
  function rank(root,labels,rows,key){
    const map=new Map((Array.isArray(rows)?rows:[]).map(x=>[x[key],val(x.pageviews)]));
    const items=Object.entries(labels).map(([id,label])=>({label,n:map.get(id)||0})).sort((a,b)=>b.n-a.n||a.label.localeCompare(b.label,'uk'));
    const max=Math.max(1,...items.map(x=>x.n));
    root.replaceChildren();
    for(const {label,n} of items){
      const row=el('div',undefined,'rank-row'),heading=el('div',undefined,'rank-title'),bar=el('div',undefined,'bar');
      heading.append(el('span',label),el('strong',fmt(n)));
      const graphic=svg('svg',{viewBox:'0 0 100 7',preserveAspectRatio:'none','aria-hidden':'true'});
      graphic.append(svg('rect',{x:0,y:0,width:100*n/max,height:7,rx:2}));bar.append(graphic);row.append(heading,bar);root.append(row);
    }
  }
  function chart(rows){
    const root=$('chart'),body=$('daily-rows');root.replaceChildren();body.replaceChildren();
    const data=Array.isArray(rows)?rows:[];
    if(!data.length){root.append(el('p','Даних за вибраний період поки немає.','muted'));return;}
    const w=760,h=240,p={left:50,right:25,top:15,bottom:33};
    const high=Math.max(1,...data.flatMap(x=>[val(x.pageviews),val(x.browsers)]));
    const step=Math.max(1,Math.ceil(high/4));const top=4*step;
    const x=i=>p.left+(data.length===1?(w-p.left-p.right)/2:i*(w-p.left-p.right)/(data.length-1));
    const y=n=>h-p.bottom-val(n)*(h-p.top-p.bottom)/top;
    const graph=svg('svg',{viewBox:'0 0 '+w+' '+h,'aria-hidden':'true'});
    for(let i=0;i<=4;i++){
      const v=i*step,yy=y(v);graph.append(svg('line',{x1:p.left,y1:yy,x2:w-p.right,y2:yy,class:'gridline'}));
      const label=svg('text',{x:p.left-9,y:yy+4,'text-anchor':'end'});label.textContent=fmt(v);graph.append(label);
    }
    const ticks=new Set(Array.from({length:Math.min(6,data.length)},(_,i)=>data.length===1?0:Math.round(i*(data.length-1)/Math.max(1,Math.min(6,data.length)-1))));
    for(const i of ticks){const n=svg('text',{x:x(i),y:h-8,'text-anchor':'middle'});n.textContent=shortDate(data[i].visit_date);graph.append(n)}
    for(const [key,cls,dot] of [['pageviews','views-line','views-dot'],['browsers','browser-line','browser-dot']]){
      if(data.length>1)graph.append(svg('polyline',{points:data.map((d,i)=>x(i)+','+y(d[key])).join(' '),class:cls}));
      if(data.length<=31)for(let i=0;i<data.length;i++)graph.append(svg('circle',{cx:x(i),cy:y(data[i][key]),r:3,class:dot}));
    }
    root.append(graph);root.setAttribute('aria-label','Графік за '+data.length+' днів. Точні значення наведено у таблиці за днями.');
    for(const d of [...data].reverse()){const tr=el('tr');tr.append(el('td',date(d.visit_date)),el('td',fmt(d.browsers)),el('td',fmt(d.pageviews)));body.append(tr)}
  }
  function render(data){
    if(!data||!Array.isArray(data.daily)||!Array.isArray(data.sections)||!Array.isArray(data.villages)||!data.start_date||!data.end_date)throw Error('Invalid report');
    $('browsers-label').textContent=$('period').value==='1'?'Унікальні браузери за день':'Браузеро-дні';
    $('browsers').textContent=fmt(data.browser_days);$('views').textContent=fmt(data.pageviews);
    $('average').textContent=val(data.browser_days)?nf.format(Math.round(10*val(data.pageviews)/val(data.browser_days))/10):'—';
    $('accounts').textContent=fmt(data.registered);$('approved').textContent=fmt(data.approved_members);$('pending-members').textContent=fmt(data.pending_members);$('pending-ideas').textContent=fmt(data.pending_initiatives);
    $('period-label').textContent=date(data.start_date)+' – '+date(data.end_date)+' · Київський час';
    $('report-message').textContent=data.first_date?'Наявні записи починаються з '+date(data.first_date)+'.':'Статистика ще не накопичена.';
    chart(data.daily);rank($('sections'),sections,data.sections,'page');rank($('villages'),villages,data.villages,'village');
    const ideas=$('idea-list');ideas.replaceChildren();
    for(const idea of Array.isArray(data.initiative_titles)?data.initiative_titles:[])ideas.append(el('li',String(idea.title||'')));
    if(!ideas.children.length)ideas.append(el('li','Немає ініціатив на розгляді.'));
    else if(val(data.pending_initiatives)>ideas.children.length)ideas.append(el('li','Показано останні 20 заявок.'));
    updatePreference();
    $('gate').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;
  }
  function privacySignal(){return navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1'}
  function updatePreference(){
    try{const signal=privacySignal();$('exclude').checked=signal||localStorage.getItem('orynin-analytics-disabled')==='1';$('exclude').disabled=signal;$('exclude-status').textContent=signal?'Підрахунок вимкнено налаштуванням приватності браузера.':$('exclude').checked?'Майбутні переходи в цьому браузері не враховуються.':'Майбутні переходи в цьому браузері враховуються.'}
    catch{$('exclude').disabled=true;$('exclude-status').textContent='Налаштування сховища браузера недоступне.'}
  }
  async function report(){
    const ticket=++revision,uid=session?.user?.id;
    if(!uid){guest();return}
    gate('Перевіряємо право доступу…','Сервер перевіряє, чи цей обліковий запис належить власнику.');
    try{
      const {data,error}=await client.rpc('orynin_owner_analytics',{p_days:Number($('period').value)});
      if(ticket!==revision||disposed||session?.user?.id!==uid)return;
      if(error){
        if(error.code==='42501'||error.code==='PGRST301'||error.code==='PGRST303'){gate('Доступ заборонено','Цей обліковий запис не має доступу до приватних звітів. Вийди та увійди як власник.');return}
        if(error.code==='PGRST202'||error.code==='42883'){gate('Панель ще не активована','Власнику потрібно виконати одноразову активацію в SQL Editor Supabase.',{retry:true});return}
        throw error;
      }
      render(data);
    }catch{if(ticket===revision&&!disposed)gate('Не вдалося завантажити звіт','Спробуй оновити дані трохи пізніше.',{retry:true})}
  }
  function sync(next){session=next||null;revision++;if(!session)guest();else report()}
  $('login').addEventListener('submit',async e=>{
    e.preventDefault();if(!client)return;$('signin').disabled=true;
    try{const r=await client.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});$('password').value='';if(r.error)throw r.error;sync(r.data.session)}
    catch{$('password').value='';guest('Не вдалося увійти. Перевір пошту та пароль свого облікового запису сайту.')}
    finally{$('signin').disabled=false}
  });
  $('logout').addEventListener('click',async()=>{
    if(loggingOut)return;loggingOut=true;authEpoch++;revision++;
    gate('Завершуємо сеанс…','Приватний звіт закрито.');$('logout').disabled=true;
    try{const r=await client.auth.signOut({scope:'local'});if(r.error)throw r.error;sync(null)}
    catch{gate('Не вдалося вийти','Приватний звіт закрито. Спробуй ще раз завершити сеанс.');}
    finally{loggingOut=false;$('logout').disabled=false}
  });
  $('retry').addEventListener('click',report);$('refresh').addEventListener('click',report);$('period').addEventListener('change',report);
  $('exclude').addEventListener('change',()=>{try{if(privacySignal())return;if($('exclude').checked){localStorage.setItem('orynin-analytics-disabled','1');localStorage.removeItem('orynin-analytics-daily')}else localStorage.removeItem('orynin-analytics-disabled')}catch{}updatePreference()});
  // Avoid restoring a rendered private report from the browser's back/forward cache.
  window.addEventListener('pagehide',()=>{disposed=true;revision++;gate('Перевіряємо доступ…','Авторизація власника потрібна для перегляду даних.')});
  window.addEventListener('pageshow',async e=>{if(e.persisted&&client){disposed=false;try{const r=await client.auth.getSession();sync(r.data?.session)}catch{guest()}}});
  async function start(){
    try{
      const cfg=window.ORYNIN_CHAT_CONFIG;
      if(!window.supabase?.createClient||!cfg?.url||!cfg.publishableKey?.startsWith('sb_publishable_'))throw Error('Configuration');
      client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{storageKey:'orynin-community-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
      client.auth.onAuthStateChange((event,next)=>{
        if(event==='INITIAL_SESSION')return;
        const epoch=++authEpoch;
        if(event==='SIGNED_OUT'){sync(null);return}
        if(loggingOut)return;
        if(event==='SIGNED_IN'||event==='TOKEN_REFRESHED'||event==='USER_UPDATED'){
          if(next?.user?.id===session?.user?.id&&!$('dashboard').hidden){session=next;return}
          setTimeout(()=>{if(!disposed&&epoch===authEpoch&&!loggingOut)sync(next)},0)
        }
      });
      const result=await client.auth.getSession();if(result.error)throw result.error;sync(result.data?.session);
    }catch{gate('Не вдалося відкрити кабінет','З’єднання із сервером недоступне. Онови сторінку та спробуй ще раз.')}
  }
  start();
})();
