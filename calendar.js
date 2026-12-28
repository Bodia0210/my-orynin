(() => {
  'use strict';
  const D=window.OryninCalendarData;
  const en=window.OryninI18n?.lang==='en', t=(uk,english)=>en?english:uk, locale=en?'en-CA':'uk-UA';
  const categories={holiday:t('Свята за КЗпП','Statutory holidays'),weekend:t('Субота / неділя','Saturday / Sunday'),memory:t('Пам’ятні дати','Commemorations'),culture:t('Культура та традиції','Culture & traditions'),community:t('Громадські заходи','Community events'),education:t('Освіта та спорт','Education & sport'),other:t('Інше','Other')};
  const villages=[{id:'all',uk:'Уся громада',en:'Entire community'},...(window.OryninCommunityGeo?.villages||[])];
  const nameVillage=id=>{const v=villages.find(v=>v.id===id);return v?v[en?'en':'uk']:id};
  const title=r=>r.official?r[en?'en':'uk']:r.title;
  const dateFmt=(date,options={day:'numeric',month:'long'})=>new Intl.DateTimeFormat(locale,{...options,timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
  const E=(tag,cls='',value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n};
  const A=(label,href,cls='cal-source-link')=>{const a=E('a',cls,label);a.href=href;return a};
  const external=(label,href)=>{const a=A(label,href);a.target='_blank';a.rel='noopener noreferrer';return a};
  const B=(label,fn,cls='btn secondary small')=>{const b=E('button',cls,label);b.type='button';b.addEventListener('click',fn);return b};
  const field=(label,el)=>window.OryninDateTime.field(label,el,'cal-control-label');
  function select(options,value){
    const s=E('select');for(const [key,label] of options){const o=E('option','',label);o.value=key;s.append(o)}s.value=value;return s;
  }
  const monthStart=(y,m)=>D.iso(D.utc(y,m,1));
  const monthEnd=(y,m)=>D.iso(D.utc(y,m+1,0));
  function eventRows(start,end,items=[]){return [...D.range(start,end),...items].sort((a,b)=>a.date.localeCompare(b.date)||(a.event_time||'').localeCompare(b.event_time||''));}
  function legal(){
    const p=E('p','cal-legal');
    p.append(t('Субота й неділя позначені як звичайні вихідні п’ятиденного тижня. Свята не означають гарантований вихідний: під час воєнного стану норми ст. 73 не застосовуються. Майбутні дати наведено за правилами, перевіреними 27.12.2026; фактичний графік залежить від законодавства й роботодавця. ','Saturday and Sunday mark the usual five-day workweek weekend. Holidays are not guaranteed days off: Article 73 is suspended during martial law. Future dates use rules reviewed on 27 Dec 2026; actual schedules depend on law and employers. '),
      external(t('Ст. 73 КЗпП','Labour Code, Art. 73'),'https://zakon.rada.gov.ua/laws/show/322-08#Text'),' · ',external(t('Закон № 2136-IX','Law No. 2136-IX'),'https://zakon.rada.gov.ua/laws/show/2136-20#Text'),' · ',external(t('Офіційний календар 2026','Official 2026 calendar'),'https://zakon.rada.gov.ua/laws/main/days2026'));
    return p;
  }
  async function publicList(start,end){
    const cfg=window.ORYNIN_CHAT_CONFIG;
    if(!cfg?.url||!cfg.publishableKey)throw Error('config');
    const r=await fetch(cfg.url+'/rest/v1/rpc/orynin_calendar_list',{method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({p_start:start,p_end:end,p_scope:'public'})});
    if(!r.ok)throw Error('calendar');const data=await r.json();if(!Array.isArray(data?.items))throw Error('calendar');return data;
  }
  function details(row){
    const box=E('div','cal-details'), meta=E('div','cal-event-meta cal-'+row.category,categories[row.category]||categories.other);
    if(!row.official)meta.append(' · '+nameVillage(row.village)+(row.event_time?' · '+row.event_time.slice(0,5):''));
    box.append(meta,E('strong','cal-item-title',title(row)));
    if(row.venue)box.append(E('p','',row.venue));
    if(row.body)box.append(E('p','',row.body));
    if(!row.official&&row.status!=='published')box.append(E('small','muted',row.status==='pending'?t('Очікує схвалення','Awaiting approval'):t('Архів','Archived')));
    return box;
  }
  function listRow(r,withDate=false){
    const node=E('article','cal-event-row');
    if(withDate)node.append(E('div','cal-date-box',dateFmt(r.date,{day:'numeric',month:'short'})));
    node.append(details(r));return node;
  }
  // Home sidebar: keep a complete month visible independently of the main page.
  let miniOpenDate=null;
  function mountMini(){
    const panel=document.getElementById('calendar-mini');if(!panel||panel.dataset.ready)return;
    panel.dataset.ready='1';
    panel.setAttribute('aria-label',t('Календар громади','Community calendar'));
    const now=D.today();
    const s={y:Number(now.slice(0,4)),m:Number(now.slice(5,7)),selected:now,items:[],seq:0,available:null};
    const heading=E('h2','mini-cal-heading',t('Календар','Calendar'));
    const bar=E('div','mini-cal-bar'), monthLabel=E('div','mini-cal-month');
    monthLabel.setAttribute('aria-live','polite');
    const prev=B('‹',()=>change(s.y,s.m-1),'mini-cal-nav');
    const next=B('›',()=>change(s.y,s.m+1),'mini-cal-nav');
    prev.setAttribute('aria-label',t('Попередній місяць','Previous month'));
    next.setAttribute('aria-label',t('Наступний місяць','Next month'));
    const reset=B(t('Сьогодні','Today'),()=>{const d=D.today();change(Number(d.slice(0,4)),Number(d.slice(5,7)),d)},'mini-cal-today');
    bar.append(prev,monthLabel,next);
    const grid=E('div','mini-cal-grid');grid.setAttribute('aria-label',t('Дні місяця','Days of the month'));
    const legend=E('div','mini-cal-legend');
    for(const [cls,label] of [['weekend',t('Сб / Нд','Sat / Sun')],['holiday',t('Свята','Holidays')],['other',t('Інші дати','Other dates')]]){
      const key=E('span','mini-cal-key mini-cal-key-'+cls);
      key.append(E('i','mini-cal-dot'),document.createTextNode(label));legend.append(key);
    }
    const selected=E('div','mini-cal-selected'),dateLabel=E('strong','mini-cal-date'),list=E('div','mini-cal-events');
    selected.setAttribute('aria-live','polite');
    selected.append(dateLabel,list);
    const note=E('p','mini-cal-note',t('Свята — не завжди неробочі дні.','Holidays are not always days off.'));
    const status=E('p','mini-cal-status');status.setAttribute('role','status');
    const actions=E('div','mini-cal-actions'),open=A(t('Увесь календар →','Full calendar →'),'#events','mini-cal-open');
    open.addEventListener('click',e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey)miniOpenDate=s.selected;});
    actions.append(reset,open);
    panel.append(heading,bar,grid,legend,selected,actions,note,status);
    function draw(focusDay=false){
      if(!panel.isConnected)return;
      const start=monthStart(s.y,s.m),end=monthEnd(s.y,s.m);
      const label=dateFmt(start,{month:'long',year:'numeric'});
      monthLabel.textContent=label.charAt(0).toUpperCase()+label.slice(1);
      prev.disabled=s.y===2026&&s.m===1;next.disabled=s.y===2099&&s.m===12;
      const restore=focusDay||grid.contains(document.activeElement);
      const items=eventRows(start,end,s.items);
      grid.replaceChildren();
      const weekdays=en?['Mon','Tue','Wed','Thu','Fri','Sat','Sun']:['Пн','Вт','Ср','Чт','Пт','Сб','Нд'];
      weekdays.forEach((w,i)=>grid.append(E('span','mini-cal-weekday'+(i>=5?' weekend':''),w)));
      const blank=()=>{const b=E('span','mini-cal-blank');b.setAttribute('aria-hidden','true');grid.append(b)};
      const skip=(new Date(start+'T00:00:00Z').getUTCDay()+6)%7;
      for(let i=0;i<skip;i++)blank();
      for(const day of D.eachDay(start,end)){
        const entries=items.filter(r=>r.date===day);
        const b=B(String(Number(day.slice(8))),()=>{s.selected=day;draw(true)},'mini-cal-day'+(D.weekend(day)?' weekend':''));
        b.setAttribute('aria-pressed',String(day===s.selected));
        if(day===D.today())b.setAttribute('aria-current','date');
        b.setAttribute('aria-label',dateFmt(day,{weekday:'long',day:'numeric',month:'long',year:'numeric'})+(entries.length?': '+entries.map(title).join('; '):''));
        if(entries.length){
          const marks=E('span','mini-cal-marks');marks.setAttribute('aria-hidden','true');
          if(entries.some(r=>r.category==='holiday'))marks.append(E('i','mini-cal-dot mini-cal-holiday'));
          if(entries.some(r=>r.category!=='holiday'))marks.append(E('i','mini-cal-dot mini-cal-other'));
          b.append(marks);
        }
        grid.append(b);
      }
      while((grid.children.length-7)%7!==0)blank();
      dateLabel.textContent=dateFmt(s.selected,{weekday:'long',day:'numeric',month:'long'});
      list.replaceChildren();
      const entries=items.filter(r=>r.date===s.selected);
      if(entries.length){
        for(const r of entries.slice(0,2))list.append(E('p','mini-cal-entry cal-'+r.category,title(r)));
        if(entries.length>2)list.append(E('p','mini-cal-overflow',t('Ще подій: ','More dates: ')+(entries.length-2)));
      }else{
        list.append(E('p','',D.weekend(s.selected)?t('Звичайний вихідний','Usual weekend'):t('Немає зазначених подій.','No listed events.')));
      }
      status.textContent=s.available===false?t('Місцеві події поки недоступні.','Local events currently unavailable.'): '';
      if(restore)grid.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    }
    function change(y,m,day){
      const first=D.utc(y,m,1),year=first.getUTCFullYear();
      if(year<2026||year>2099)return;
      s.y=year;s.m=first.getUTCMonth()+1;s.selected=day||D.iso(first);s.items=[];s.available=null;
      const token=++s.seq,start=monthStart(s.y,s.m),end=monthEnd(s.y,s.m);
      draw();
      publicList(start,end).then(data=>{if(panel.isConnected&&token===s.seq){s.items=data.items;s.available=true;draw();}})
        .catch(()=>{if(panel.isConnected&&token===s.seq){s.available=false;draw();}});
    }
    change(s.y,s.m,now);
  }
  function mountHome(){
    mountMini();
    const root=document.getElementById('calendar-home');if(!root||root.dataset.ready)return;
    root.dataset.ready='1';
    const h=E('div','section-heading'), labels=E('div');labels.append(E('h2','',t('Найближчі події','Upcoming dates')),E('p','',t('Свята, пам’ятні дати та заходи громади.','Holidays, commemorations and community events.')));
    h.append(labels,A(t('Відкрити календар →','Open calendar →'),'#events','btn secondary small'));
    const list=E('div','cal-home-list'), note=E('p','note');root.append(h,list,note);
    const start=D.today(),end=D.iso(D.plus(new Date(start+'T00:00:00Z'),62));
    function fill(items){
      if(!root.isConnected)return;list.replaceChildren();
      for(const r of eventRows(start,end,items).slice(0,3)){
        const a=A('','#events','cal-home-item'), date=E('div','datebox');date.append(E('strong','',r.date.slice(8)),E('small','',dateFmt(r.date,{month:'short'})));
        const info=E('div');info.append(E('strong','',title(r)),E('p','',categories[r.category]+(!r.official?' · '+nameVillage(r.village):'')));a.append(date,info);list.append(a);
      }
    }
    fill([]);note.textContent=t('Свята не обов’язково є неробочими днями.','Holidays are not necessarily days off.');
    publicList(start,end).then(d=>fill(d.items)).catch(()=>{if(root.isConnected)note.textContent=t('Показано загальні календарні дати. Місцеві події поки недоступні.','Showing general calendar dates. Local events are currently unavailable.');});
  }
  let root, state, auth;
  const live=s=>s===state&&root?.isConnected;
  const roles=()=>state.account||{};
  async function client(){
    if(!auth)auth=await window.OryninInitiatives.getClient();
    return auth;
  }
  async function rpc(name,args){const c=await client(),r=await c.rpc(name,args);if(r.error)throw r.error;return r.data;}
  const startEnd=()=>[monthStart(state.y,state.m),monthEnd(state.y,state.m)];
  const msg=(str,error=false)=>{state.status.textContent=str;state.status.classList.toggle('error',error)};
  function renderMonth(){
    const s=state,[start,end]=startEnd();
    s.month.value=String(s.m);s.year.value=String(s.y);
    s.prev.disabled=s.y===2026&&s.m===1;s.next.disabled=s.y===2099&&s.m===12;
    const items=eventRows(start,end,s.items);
    const matches=r=>(s.category==='all'||s.category===r.category||(s.category==='weekend'&&D.weekend(r.date)))&&(s.village==='all'||r.village==='all'||r.village===s.village);
    const filtered=items.filter(matches);
    s.grid.replaceChildren();
    const weekdays=en?['Mon','Tue','Wed','Thu','Fri','Sat','Sun']:['Пн','Вт','Ср','Чт','Пт','Сб','Нд'];
    weekdays.forEach(w=>s.grid.append(E('div','cal-weekday',w)));
    const skip=(new Date(start+'T00:00:00Z').getUTCDay()+6)%7;
    for(let i=0;i<skip;i++){const b=E('div','cal-blank');b.setAttribute('aria-hidden','true');s.grid.append(b)}
    for(const day of D.eachDay(start,end)){
      const entries=filtered.filter(r=>r.date===day);
      const b=B('',()=>{s.selected=day;renderMonth();s.grid.querySelector('[aria-pressed=true]')?.focus();},'cal-day'+(D.weekend(day)?' weekend':''));
      b.setAttribute('aria-pressed',String(day===s.selected));if(day===D.today())b.setAttribute('aria-current','date');
      b.setAttribute('aria-label',dateFmt(day,{weekday:'long',day:'numeric',month:'long',year:'numeric'})+(entries.length?': '+entries.map(title).join('; '):''));
      b.append(E('span','cal-number',String(Number(day.slice(8)))));
      for(const row of entries.slice(0,2)){const mark=E('span','cal-mark cal-'+row.category);mark.append(E('span','cal-dot'),E('span','',title(row)));b.append(mark)}
      if(entries.length>2)b.append(E('span','cal-more','+'+(entries.length-2)));
      s.grid.append(b);
    }
    while((s.grid.children.length-7)%7!==0){const b=E('div','cal-blank');b.setAttribute('aria-hidden','true');s.grid.append(b)}
    s.dayTitle.textContent=dateFmt(s.selected,{weekday:'long',day:'numeric',month:'long'});
    s.dayNote.textContent=D.weekend(s.selected)?t('Звичайний вихідний п’ятиденного тижня','Usual five-day workweek weekend'):t('Дати за вибраними фільтрами','Dates matching your filters');
    s.dayItems.replaceChildren();
    const dayItems=filtered.filter(r=>r.date===s.selected);
    if(!dayItems.length)s.dayItems.append(E('p','muted',t('Немає подій на цю дату.','No events on this date.')));
    else dayItems.forEach(r=>s.dayItems.append(listRow(r)));
    s.monthTitle.textContent=t('Події місяця','Dates this month')+' · '+filtered.length;
    s.monthItems.replaceChildren();
    if(s.category==='weekend'){
      const days=D.eachDay(start,end).filter(D.weekend);s.monthTitle.textContent=t('Суботи та неділі','Saturdays and Sundays')+' · '+days.length;
      days.forEach(day=>{const row=E('article','cal-event-row');row.append(E('div','cal-date-box',dateFmt(day,{day:'numeric',month:'short'})),E('div','cal-weekend',dateFmt(day,{weekday:'long'})));s.monthItems.append(row);filtered.filter(r=>r.date===day).forEach(r=>s.monthItems.append(listRow(r,true)))});
    }else if(filtered.length)filtered.forEach(r=>s.monthItems.append(listRow(r,true)));
    else s.monthItems.append(E('p','muted',t('У вибраній категорії немає подій цього місяця.','No dates in this category this month.')));
  }
  function accountBar(){
    const s=state,a=roles();s.accountBar.replaceChildren();
    if(!s.available){s.accountBar.append(E('p','muted',t('Місцеві події та подання пропозицій поки недоступні.','Local events and submissions are currently unavailable.')),B(t('Оновити','Refresh'),()=>refresh()));return;}
    if(!a.signed_in){s.accountBar.append(A(t('Увійти, щоб запропонувати подію','Sign in to suggest an event'),'chat.html?lang='+(en?'en':'uk'),'btn secondary small'));}
    else if(!a.can_submit){s.accountBar.append(A(t('Перевірити профіль','Check your profile'),'chat.html?lang='+(en?'en':'uk'),'btn secondary small'));}
    else s.accountBar.append(B(a.is_editor?t('＋ Додати подію','＋ Add event'):t('＋ Запропонувати подію','＋ Suggest event'),()=>openForm(),'btn small'));
    if(a.signed_in)s.accountBar.append(B(t('Мої події','My events'),()=>queue('mine')));
    if(a.is_editor)s.accountBar.append(B(t('Модерація подій','Moderate events'),()=>queue('moderation')));
  }
  async function refresh(){
    const s=state,token=++s.seq,[p_start,p_end]=startEnd();
    s.items=[];s.account=null;s.available=false;renderMonth();s.accountBar.replaceChildren();s.queue.hidden=true;msg(t('Завантаження місцевих подій…','Loading local events…'));
    try{
      // Shared auth client preserves the community login; no second auth session.
      let data;
      try{data=await rpc('orynin_calendar_list',{p_start,p_end,p_scope:'public'});}
      catch{data=await publicList(p_start,p_end);}
      if(!live(s)||token!==s.seq)return;
      if(!Array.isArray(data?.items))throw Error('response');
      s.items=data.items;s.account=data;s.available=true;renderMonth();accountBar();msg(data.items.length>500?t('Показано перші 501 запис; звузьте період.','Showing the first 501 records.'): '');
    }catch{
      if(!live(s)||token!==s.seq)return;
      renderMonth();accountBar();msg(t('Загальні свята доступні. Спільну базу місцевих подій ще не підключено або немає з’єднання.','General holidays are available. The shared local events database is not connected or is temporarily unavailable.'),true);
    }
  }
  function setMonth(y,m,selectDate){
    const s=state,date=D.utc(y,m,1);const year=date.getUTCFullYear();
    if(year<2026||year>2099)return;
    s.y=year;s.m=date.getUTCMonth()+1;s.selected=selectDate||D.iso(date);
    s.editor.hidden=true;s.queue.hidden=true;refresh();
  }
  async function queue(scope){
    const s=state,token=s.seq,[p_start,p_end]=startEnd();s.queue.hidden=false;
    s.queue.replaceChildren(E('h2','',scope==='mine'?t('Мої події цього місяця','My events this month'):t('Модерація подій цього місяця','Moderate this month’s events')),E('p','note',t('Виберіть відповідний місяць у календарі, щоб побачити інші записи.','Choose a different calendar month to see other records.')));
    const list=E('div');s.queue.append(list);
    try{
      const d=await rpc('orynin_calendar_list',{p_start,p_end,p_scope:scope});if(!live(s)||token!==s.seq||!list.isConnected)return;
      if(!d.items.length)list.append(E('p','muted',t('Записів немає.','No records.')));
      for(const r of d.items){const row=listRow(r,true);if(scope==='moderation'){
          const actions=E('div','cal-actions');
          for(const [key,label] of [['published',r.status==='archived'?t('Відновити','Restore'):t('Схвалити','Approve')],['archived',t('Приховати','Hide')]]){
            if(key===r.status)continue;
            let b=B(label,async()=>{b.disabled=true;try{await rpc('orynin_calendar_moderate',{p_id:r.id,p_expected:r.status,p_status:key});if(live(s)){await refresh();queue(scope);msg(t('Статус події оновлено.','Event status updated.'));}}catch{if(live(s))msg(t('Не вдалося змінити статус. Оновіть список.','Could not change status. Refresh the list.'),true);b.disabled=false;}});
            actions.append(b);
          }row.append(actions);
        }list.append(row)}
      if(d.items.length>500)list.append(E('p','note',t('Показано перші 501 запис.','Showing the first 501 records.')));
    }catch{if(list.isConnected)list.append(E('p','cal-status error',t('Не вдалося завантажити записи.','Could not load records.')));}
    s.queue.scrollIntoView({block:'nearest'});
  }
  function openForm(){
    const s=state,a=roles();if(!a.can_submit)return;
    s.editor.hidden=false;s.editor.replaceChildren(E('h2','',a.is_editor?t('Додати подію','Add event'):t('Запропонувати подію','Suggest an event')));
    const form=E('form','cal-editor-form'), grid=E('div','cal-form-grid');
    const input=(label,type,name,opts={})=>{const el=E(type==='textarea'?'textarea':'input','search');if(type!=='textarea')el.type=type;el.name=name;Object.assign(el,opts);return [field(label,el),el];};
    const min=D.today(),max=D.iso(D.plus(new Date(min+'T00:00:00Z'),730));
    const date=window.OryninDateTime.date({required:true,min,max,value:s.selected>=min&&s.selected<=max?s.selected:min}),dateLabel=field(t('Дата','Date'),date);
    const time=window.OryninDateTime.time(),timeLabel=field(t('Час за Києвом (необов’язково)','Kyiv time (optional)'),time);
    const village=select(villages.map(x=>[x.id,x[en?'en':'uk']]),s.village);village.className='search';
    const category=select(['culture','community','education','memory','other'].map(k=>[k,categories[k]]),'community');category.className='search';
    grid.append(dateLabel,timeLabel,field(t('Село / громада','Village / community'),village),field(t('Категорія','Category'),category));
    const [titleLabel,heading]=input(t('Назва події','Event title'),'text','title',{required:true,minLength:3,maxLength:120});
    const [venueLabel,venue]=input(t('Публічне місце проведення (необов’язково)','Public venue (optional)'),'text','venue',{maxLength:160});
    const [bodyLabel,body]=input(t('Опис','Description'),'textarea','body',{maxLength:1000});
    const buttons=E('div','cal-actions'),submit=E('button','btn',a.is_editor?t('Опублікувати','Publish'):t('Надіслати на розгляд','Submit for review'));submit.type='submit';
    const cancel=B(t('Скасувати','Cancel'),()=>{s.editor.hidden=true;s.editor.replaceChildren()});
    const note=E('p','cal-status');note.setAttribute('role','status');
    buttons.append(submit,cancel);
    form.append(grid,titleLabel,venueLabel,bodyLabel,E('p','note',t('Додавайте лише реальні події та публічні місця. Не вказуйте приватні адреси чи контакти.','Submit real events and public venues only. Do not include private addresses or contact details.')),buttons,note);
    s.editor.append(form);s.editor.scrollIntoView({block:'nearest'});heading.focus();
    const p_client_key=crypto.randomUUID();
    form.addEventListener('submit',async ev=>{ev.preventDefault();if(submit.disabled)return;submit.disabled=true;cancel.disabled=true;
      try{
        await rpc('orynin_calendar_submit',{p_date:date.value,p_time:time.value||null,p_village:village.value,p_category:category.value,p_title:heading.value.trim(),p_body:body.value.trim(),p_venue:venue.value.trim(),p_client_key});
        if(!live(s))return;
        s.editor.hidden=true;s.editor.replaceChildren();
        const day=date.value;s.y=Number(day.slice(0,4));s.m=Number(day.slice(5,7));s.selected=day;s.category='all';s.village='all';s.categorySelect.value='all';s.villageSelect.value='all';
        await refresh();if(!live(s))return;msg(a.is_editor?t('Подію опубліковано.','Event published.'):t('Пропозиція збережена. Вона з’явиться після схвалення.','Suggestion saved. It will appear after approval.'));if(!a.is_editor)queue('mine');
      }catch{if(!live(s))return;note.textContent=t('Не вдалося надіслати. Перевірте дату, профіль та з’єднання. Введені дані залишилися у формі.','Could not submit. Check date, profile and connection. Your entries remain in the form.');note.classList.add('error');submit.disabled=false;cancel.disabled=false;}
    });
  }
  function mount(){
    const next=document.getElementById('community-calendar');if(!next||next===root)return;root=next;
    const requested=location.hash.match(/^#events\/day\/(\d{4}-\d{2}-\d{2})$/)?.[1];const today=(requested&&!isNaN(Date.parse(requested+'T00:00:00Z'))?requested:null)||miniOpenDate||D.today();miniOpenDate=null;
    const s=state={y:Number(today.slice(0,4)),m:Number(today.slice(5,7)),selected:today,items:[],category:'all',village:'all',seq:0,available:false};
    const head=E('div','page-head'), text=E('div');text.append(E('h1','',t('Календар громади','Community calendar')),E('p','',t('Свята, вихідні та події всіх 17 сіл. Дати й час — за Києвом.','Holidays, weekends and events across all 17 villages. Dates and times use Kyiv time.')));
    s.accountBar=E('div','cal-actions');head.append(text,s.accountBar);
    const toolbar=E('div','cal-toolbar'), controls=E('div','cal-controls'),filters=E('div','cal-filters');
    s.prev=B('‹',()=>setMonth(s.y,s.m-1));s.prev.setAttribute('aria-label',t('Попередній місяць','Previous month'));
    s.next=B('›',()=>setMonth(s.y,s.m+1));s.next.setAttribute('aria-label',t('Наступний місяць','Next month'));
    s.month=select(Array.from({length:12},(_,i)=>[String(i+1),dateFmt(monthStart(2027,i+1),{month:'long'})]),String(s.m));s.month.addEventListener('change',()=>setMonth(s.y,Number(s.month.value)));
    s.year=select(Array.from({length:74},(_,i)=>[String(i+2026),String(i+2026)]),String(s.y));s.year.addEventListener('change',()=>setMonth(Number(s.year.value),s.m));
    controls.append(s.prev,field(t('Місяць','Month'),s.month),field(t('Рік','Year'),s.year),s.next,B(t('Сьогодні','Today'),()=>{const now=D.today();setMonth(Number(now.slice(0,4)),Number(now.slice(5,7)),now)}));
    s.categorySelect=select([['all',t('Усі категорії','All categories')],...Object.entries(categories)],'all');s.categorySelect.addEventListener('change',()=>{s.category=s.categorySelect.value;renderMonth()});
    s.villageSelect=select([['all',t('Усі села','All villages')],...villages.slice(1).map(v=>[v.id,v[en?'en':'uk']])],'all');s.villageSelect.addEventListener('change',()=>{s.village=s.villageSelect.value;renderMonth()});
    filters.append(field(t('Категорія','Category'),s.categorySelect),field(t('Село','Village'),s.villageSelect));toolbar.append(controls,filters);
    const layout=E('div','cal-layout'),board=E('div','card cal-board'),side=E('aside','card cal-side');
    s.grid=E('div','cal-grid');s.grid.setAttribute('aria-label',t('Календар місяця','Monthly calendar'));
    const legend=E('div','cal-legend');for(const [key,label] of Object.entries(categories)){const a=E('span','cal-'+key);a.append(E('i','cal-dot'),document.createTextNode(label));legend.append(a)}board.append(s.grid,legend);
    s.dayTitle=E('h2');s.dayNote=E('p');s.dayItems=E('div');side.append(s.dayTitle,s.dayNote,s.dayItems);layout.append(board,side);
    const monthList=E('section','card cal-list');s.monthTitle=E('h2');s.monthItems=E('div');monthList.append(s.monthTitle,s.monthItems);
    s.status=E('p','cal-status');s.status.setAttribute('role','status');
    s.editor=E('section','card cal-editor');s.editor.hidden=true;
    s.queue=E('section','card cal-list');s.queue.hidden=true;
    root.replaceChildren(head,toolbar,layout,s.status,s.editor,s.queue,monthList,legal());
    renderMonth();refresh();
  }
  window.OryninCalendar={mount,mountHome};
  mount();mountHome();
})();
