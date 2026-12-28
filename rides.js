(() => {
'use strict';
const en=window.OryninI18n?.lang==='en',t=(a,b)=>en?b:a,lang=en?'en':'uk';
const V=[{"id":"orynin","uk":"Оринін","en":"Orynin"},{"id":"adamivka","uk":"Адамівка","en":"Adamivka"},{"id":"dobrovillia","uk":"Добровілля","en":"Dobrovillia"},{"id":"zalissia-pershe","uk":"Залісся Перше","en":"Zalissia Pershe"},{"id":"kadyivtsi","uk":"Кадиївці","en":"Kadyivtsi"},{"id":"kizia","uk":"Кізя","en":"Kizia"},{"id":"niverka","uk":"Ніверка","en":"Niverka"},{"id":"novovolodymyrivka","uk":"Нововолодимирівка","en":"Novovolodymyrivka"},{"id":"paraivka","uk":"Параївка","en":"Paraivka"},{"id":"pidpylippia","uk":"Підпилип’я","en":"Pidpylippia"},{"id":"podoliany","uk":"Подоляни","en":"Podoliany"},{"id":"pryvorottia","uk":"Привороття","en":"Pryvorottia"},{"id":"ripyntsi","uk":"Ріпинці","en":"Ripyntsi"},{"id":"surzha","uk":"Суржа","en":"Surzha"},{"id":"teklivka","uk":"Теклівка","en":"Teklivka"},{"id":"chornokozyntsi","uk":"Чорнокозинці","en":"Chornokozyntsi"},{"id":"shustivtsi","uk":"Шустівці","en":"Shustivtsi"}];
const E=(tag,cls='',txt)=>{let x=document.createElement(tag);x.className=cls;if(txt!==undefined)x.textContent=txt;return x};
const B=(txt,fn,cls='mk-btn')=>{let x=E('button',cls,txt);x.type='button';x.onclick=fn;return x};
const F=(txt,x)=>window.OryninDateTime.field(txt,x,'mk-label');
const I=(type='text',max=120,required=true)=>{let x=E('input');x.type=type;x.maxLength=max;x.required=required;return x};
const S=(options,value)=>{let x=E('select');options.forEach(([v,n])=>{let o=E('option','',n);o.value=v;x.append(o)});if(value)x.value=value;return x};
const offer=t('Підвезу','Offering a ride'),request=t('Шукаю попутника','Looking for a ride');
const kinds=[['offer',offer],['request',request]],costs=[['free',t('Безкоштовно','Free')],['fuel',t('Разом на пальне','Share fuel costs')],['negotiable',t('За домовленістю','By agreement')]];
const name=id=>V.find(v=>v.id===id)?.[lang]||id;
const fmt=x=>new Intl.DateTimeFormat(en?'en-CA':'uk-UA',{timeZone:'Europe/Kyiv',dateStyle:'medium',timeStyle:'short',hourCycle:'h23'}).format(new Date(x));
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv'}).format(new Date());
let active,subscribed=false,lastUser;
const live=s=>s===active&&s.root.isConnected;
async function rpc(s,method,args,publicFallback=false){
 let c=await window.OryninInitiatives?.getClient().catch(()=>null);
 if(c){
   s.client=c;
   if(!subscribed){subscribed=true;c.auth.onAuthStateChange((event,session)=>{const id=session?.user?.id||null,changed=lastUser!==undefined&&lastUser!==id;lastUser=id;if(changed)setTimeout(()=>{if(active&&live(active)){active.scope='public';active.editor.replaceChildren();refresh(active)}},0)})}
   const r=await c.rpc(method,args);if(!r.error)return r.data;if(!publicFallback)throw r.error;
 }
 if(!publicFallback)throw Error('Sign in required');
 const cfg=window.ORYNIN_CHAT_CONFIG;
 const r=await fetch(cfg.url+'/rest/v1/rpc/'+method,{method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json'},body:JSON.stringify(args)});
 if(!r.ok)throw Error('Unavailable');return await r.json();
}
const message=e=>e?.message?.includes('Not enough seats')?t('Місць уже недостатньо. Оновіть список.','Not enough seats. Refresh the list.'):t('Не вдалося виконати дію. Перевірте доступ і спробуйте ще раз.','Could not complete the action. Check access and try again.');
function login(){let a=E('a','mk-btn primary',t('Увійти / Зареєструватися','Sign in / Register'));a.href='chat.html?lang='+lang;return a}
async function action(s,method,args,confirmText){if(s.busy||confirmText&&!confirm(confirmText))return;s.busy=true;
 try{await rpc(s,method,args);if(live(s)){await refresh(s);window.OryninAnnouncements?.refresh()}}catch(e){if(live(s))s.status.textContent=message(e)}finally{s.busy=false}}
function booking(s,r,card){
 const form=E('form','mk-form'),seats=I('number'),contact=I('text',160);seats.min='1';seats.max=String(r.available+(r.my_booking?.status==='reserved'?r.my_booking.seats:0));seats.value=String(r.my_booking?.status==='reserved'?r.my_booking.seats:1);contact.minLength=2;
 const consent=I('checkbox'),consentLabel=E('label','mk-check',t('Погоджуюся передати цей контакт водієві.','I agree to share this contact with the driver.'));consentLabel.prepend(consent);
 let submit=E('button','mk-btn primary',t('Підтвердити бронювання','Confirm reservation'));submit.type='submit';const status=E('p','mk-alert');status.setAttribute('role','status');
 form.append(F(t('Кількість місць','Seats'),seats),F(t('Телефон або месенджер для водія','Phone or messenger for driver'),contact),consentLabel,status,submit,B(t('Скасувати','Cancel'),()=>form.remove()));
 card.append(form);seats.focus();
 form.onsubmit=async ev=>{ev.preventDefault();if(s.busy)return;s.busy=true;submit.disabled=true;try{await rpc(s,'orynin_ride_reserve',{p_id:r.id,p_seats:Number(seats.value),p_contact:contact.value.trim()});await refresh(s);window.OryninAnnouncements?.refresh()}catch(e){status.textContent=message(e)}finally{s.busy=false;submit.disabled=false}};
}
function manageSeats(s,r,card){
 if(card.querySelector('.ride-manual-form'))return;
 const online=Number(r.online_reserved),manual=Number(r.manual_reserved),capacity=Number(r.capacity),max=capacity-online;
 if(!Number.isInteger(online)||!Number.isInteger(manual)||max<manual||manual<0)return;
 const f=E('form','mk-form ride-manual-form');
 f.append(E('h4','',t('Керування місцями','Manage seats')),E('p','mk-help',t('Місткість авто: ','Total seats: ')+capacity+' · '+t('Заброньовано на сайті: ','Reserved online: ')+online));
 const choice=S(Array.from({length:max+1},(_,i)=>[String(i),String(i)]),String(manual));
 const availability=E('p','mk-area');const show=()=>{availability.textContent=t('Після збереження вільно: ','Available after saving: ')+(max-Number(choice.value))+' / '+capacity};
 choice.addEventListener('change',show);show();
 const status=E('p','mk-alert');status.setAttribute('role','status');
 const save=E('button','mk-btn primary',t('Зберегти місця','Save seats'));save.type='submit';
 const cancel=B(t('Скасувати','Cancel'),()=>f.remove());const acts=E('div','mk-actions');acts.append(save,cancel);
 f.append(F(t('Зайнято за телефонною / особистою домовленістю','Reserved by phone / in person'),choice),E('p','mk-help',t('Не враховуйте тут пасажирів, які вже забронювали місця на сайті. Якщо домовленість скасовано, зменшіть це число.','Do not count passengers who already reserved on the site. Reduce this number if an offline reservation is cancelled.')),availability,status,acts);
 card.append(f);choice.focus();
 f.onsubmit=async ev=>{
   ev.preventDefault();if(s.busy)return;s.busy=true;save.disabled=cancel.disabled=true;choice.disabled=true;
   try{
     await rpc(s,'orynin_ride_set_manual',{p_id:r.id,p_count:Number(choice.value),p_expected:manual});
     if(live(s)){await refresh(s);window.OryninAnnouncements?.refresh();s.status.textContent=t('Кількість місць оновлено.','Seat availability updated.')}
   }catch(e){
     if(live(s)){
       if(/Seat count changed|Not enough seats|Ride unavailable/i.test(e?.message||'')){
         await refresh(s);s.status.textContent=t('Кількість місць змінилася. Перевірте новий залишок і повторіть дію.','Seat availability has changed. Check the new count and try again.');
       }else status.textContent=message(e);
     }
   }finally{s.busy=false;save.disabled=cancel.disabled=choice.disabled=false}
 };
}
function card(s,r){
 const x=E('article','mk-card');x.id='ride-'+r.id;
 const tags=E('div','mk-card-meta');tags.append(E('span','mk-category',r.kind==='offer'?offer:request),E('span','mk-status',({published:t('Актуально','Active'),withdrawn:t('Скасовано','Cancelled'),hidden:t('Приховано','Hidden'),expired:t('Поїздка минула','Past trip')})[r.status]||r.status));
 x.append(tags,E('h3','',r.origin+' → '+r.destination),E('p','mk-price',fmt(r.departure_at)+' · '+t('за Києвом','Kyiv time')),E('div','mk-area',t('Села маршруту: ','Route villages: ')+r.villages.map(name).join(' → ')),E('p','mk-price',(r.kind==='offer'?t('Вільні місця: ','Seats available: ')+r.available+' / '+r.capacity:t('Потрібно місць: ','Seats needed: ')+r.capacity)+' · '+(costs.find(c=>c[0]===r.cost)?.[1]||'')));
 if(r.return_info)x.append(E('p','mk-body',t('Зворотна поїздка: ','Return trip: ')+r.return_info));
 if(r.notes)x.append(E('p','mk-body',r.notes));
 x.append(E('p','mk-help',t('Автор: ','Posted by: ')+r.author_name));
 if(r.contact)x.append(E('p','mk-contact',t('Контакт: ','Contact: ')+r.contact));
 else if(r.status==='published')x.append(E('p','mk-help',t('Контакт доступний активним учасникам.','Contact is available to active members.')));
 const acts=E('div','mk-actions'),open=r.status==='published'&&new Date(r.departure_at)>new Date();
 if(s.accountData.can_publish&&!r.is_mine&&open&&r.kind==='offer'&&r.available>0&&r.my_booking?.status!=='reserved')acts.append(B(t('Забронювати місце','Reserve a seat'),()=>{if(!x.querySelector('form'))booking(s,r,x)},'mk-btn primary'));
 if(r.my_booking?.status==='reserved'){x.append(E('p','mk-area',t('Ви забронювали місць: ','You reserved seats: ')+r.my_booking.seats));acts.append(B(t('Скасувати бронювання','Cancel reservation'),()=>action(s,'orynin_ride_cancel_booking',{p_id:r.my_booking.id},t('Скасувати бронювання?','Cancel this reservation?')),'mk-btn danger'))}
 if(r.is_mine&&s.accountData.can_publish&&open&&r.kind==='offer'){
   if(Number.isInteger(r.manual_reserved)&&Number.isInteger(r.online_reserved)){
     x.append(E('p','ride-seat-summary',t('Заброньовано на сайті: ','Reserved online: ')+r.online_reserved+' · '+t('За домовленістю: ','Reserved offline: ')+r.manual_reserved));
     acts.append(B(t('Керувати місцями','Manage seats'),()=>manageSeats(s,r,x),'mk-btn primary'));
   }else x.append(E('p','mk-help',t('Ручне керування місцями стане доступним після оновлення бази.','Manual seat management will be available after the database update.')));
 }
 if(r.is_mine&&open)acts.append(B(t('Скасувати поїздку','Cancel trip'),()=>action(s,'orynin_ride_status',{p_id:r.id,p_action:'withdraw'},t('Скасувати поїздку? Повідомте заброньованих пасажирів.','Cancel this trip? Please notify booked passengers.')),'mk-btn danger'));
 if(s.accountData.is_admin&&s.scope==='moderation'){
 if(open)acts.append(B(t('Приховати','Hide'),()=>action(s,'orynin_ride_status',{p_id:r.id,p_action:'hide'},t('Приховати поїздку?','Hide trip?')),'mk-btn danger'));
 if(r.status==='hidden'&&new Date(r.departure_at)>new Date())acts.append(B(t('Відновити','Restore'),()=>action(s,'orynin_ride_status',{p_id:r.id,p_action:'restore'})))}
 x.append(acts);
 if(r.is_mine&&r.bookings?.length){const area=E('div','ride-bookings');area.append(E('h4','',t('Заброньовані пасажири','Reserved passengers')));for(const b of r.bookings){let row=E('div','ride-booking');row.append(E('p','',b.name+' · '+b.seats+' · '+b.contact),B(t('Скасувати місця','Cancel seats'),()=>action(s,'orynin_ride_cancel_booking',{p_id:b.id},t('Скасувати місця? Повідомте пасажира.','Cancel seats? Please notify passenger.')),'mk-btn danger'));area.append(row)}x.append(area)}
 return x;
}
function editor(s){
 s.editor.replaceChildren();const f=E('form','mk-form'),kind=S(kinds),origin=I('text',100),dest=I('text',100),day=window.OryninDateTime.date({required:true,min:today()}),time=window.OryninDateTime.time({required:true}),capacity=I('number'),cost=S(costs),contact=I('text',160),ret=I('text',160,false),notes=E('textarea');origin.minLength=dest.minLength=contact.minLength=2;day.min=today();capacity.min='1';capacity.max='12';capacity.value='1';notes.maxLength=700;notes.rows=3;
 const row=(...els)=>{let x=E('div','mk-form-row');x.append(...els);return x};
 const datalist=E('datalist');datalist.id='ride-place-suggestions';[...V.map(v=>v[lang]),t('Кам’янець-Подільський','Kamianets-Podilskyi')].forEach(n=>{let o=E('option');o.value=n;datalist.append(o)});origin.setAttribute('list',datalist.id);dest.setAttribute('list',datalist.id);
 const field=E('fieldset','mk-village-field'),chosen=[],route=E('div','ride-route'),pick=S([['',t('Оберіть село…','Choose village…')],...V.map(v=>[v.id,v[lang]])]);field.append(E('legend','',t('Села маршруту (у порядку поїздки)','Route villages (in trip order)')),E('p','mk-help',t('Додайте села громади, звідки виїжджаєте, куди їдете або через які проїжджаєте.','Add community villages where you start, stop or pass through.')),row(pick,B(t('+ Додати село','+ Add village'),()=>add(pick.value))),route);
 function draw(){route.replaceChildren();chosen.forEach((id,i)=>{let v=E('div','ride-stop');v.append(E('span','',String(i+1)+'. '+name(id)),B('↑',()=>{if(i){[chosen[i-1],chosen[i]]=[chosen[i],chosen[i-1]];draw()}}),B('↓',()=>{if(i<chosen.length-1){[chosen[i],chosen[i+1]]=[chosen[i+1],chosen[i]];draw()}}),B(t('× Прибрати','× Remove'),()=>{chosen.splice(i,1);draw()}));route.append(v)})}
 function add(id){if(id&&!chosen.includes(id)){chosen.push(id);draw()}pick.value=''}
 if(s.village.value!=='all')add(s.village.value);
 const capLabel=F(t('Кількість вільних місць','Available seats'),capacity);kind.onchange=()=>{capLabel.firstChild.textContent=kind.value==='offer'?t('Кількість вільних місць','Available seats'):t('Скільки місць потрібно','Seats needed')};
 const consent=I('checkbox'),cl=E('label','mk-check',t('Погоджуюся показувати вказаний контакт активним учасникам.','I agree to show this contact to active members.'));cl.prepend(consent);
 const status=E('p','mk-alert');status.setAttribute('role','status');let save=E('button','mk-btn primary',t('Опублікувати','Publish'));save.type='submit';
 f.append(E('h2','',t('Нова поїздка','New trip')),F(t('Тип оголошення','Listing type'),kind),row(F(t('Звідки','From'),origin),F(t('Куди','To'),dest)),datalist,field,row(F(t('Дата виїзду','Departure date'),day),F(t('Час виїзду (Київ)','Departure time (Kyiv)'),time)),row(capLabel,F(t('Умови','Terms'),cost)),F(t('Зворотна поїздка (необов’язково)','Return trip (optional)'),ret),F(t('Додаткові деталі (необов’язково)','Additional details (optional)'),notes),F(t('Телефон або месенджер','Phone or messenger'),contact),cl,E('p','mk-help',t('Оголошення автоматично зникає з публічного списку після часу виїзду.','The listing automatically disappears from the public list after departure time.')),status,save,B(t('Скасувати','Cancel'),()=>s.editor.replaceChildren()));
 s.editor.append(f);origin.focus();const key=crypto.randomUUID();
 f.onsubmit=async ev=>{ev.preventDefault();if(s.busy)return;const endpoints=[origin.value,dest.value];for(const n of endpoints){const v=V.find(v=>v.uk.toLocaleLowerCase()===n.trim().toLocaleLowerCase()||v.en.toLocaleLowerCase()===n.trim().toLocaleLowerCase());if(v&&!chosen.includes(v.id))chosen.push(v.id)}draw();if(!chosen.length){status.textContent=t('Оберіть хоча б одне село громади.','Choose at least one community village.');return}if(origin.value.trim().toLocaleLowerCase()===dest.value.trim().toLocaleLowerCase()){status.textContent=t('Початок і кінцева точка мають відрізнятися.','Start and destination must differ.');return}
 s.busy=true;save.disabled=true;try{await rpc(s,'orynin_ride_create',{p_client_key:key,p_kind:kind.value,p_origin:origin.value.trim(),p_destination:dest.value.trim(),p_villages:chosen,p_day:day.value,p_time:time.value,p_capacity:Number(capacity.value),p_cost:cost.value,p_contact:contact.value.trim(),p_notes:notes.value.trim(),p_return:ret.value.trim()});if(live(s)){s.editor.replaceChildren();s.scope='mine';s.id=null;s.village.value=s.kind.value='all';s.query.value='';s.offset=0;await refresh(s);s.status.textContent=t('Поїздку опубліковано.','Trip published.');window.OryninAnnouncements?.refresh()}}catch(e){status.textContent=message(e)}finally{s.busy=false;save.disabled=false}};
}
async function refresh(s){
 const seq=++s.seq;s.status.textContent=t('Завантаження…','Loading…');try{
 let d=await rpc(s,'orynin_ride_list',{p_scope:s.scope,p_kind:s.kind.value,p_village:s.village.value,p_query:s.query.value.trim(),p_id:s.id,p_offset:s.offset},s.scope==='public');
 if(!live(s)||seq!==s.seq)return;if(!Array.isArray(d.items))throw Error('Invalid response');s.accountData=d;s.account.replaceChildren();s.tabs.replaceChildren();s.list.replaceChildren();s.paging.replaceChildren();
 if(d.can_publish)s.account.append(B(t('+ Додати поїздку','+ Add trip'),()=>editor(s),'mk-btn primary'));
 else if(!d.signed_in)s.account.append(login());else s.account.append(E('p','mk-help',t('Потрібен активний підтверджений профіль.','An active confirmed profile is required.')));
 const tabs=[['public',t('Усі поїздки','All trips')]];if(d.can_publish)tabs.push(['mine',t('Мої оголошення','My listings')],['booked',t('Мої бронювання','My reservations')]);if(d.is_admin)tabs.push(['moderation',t('Модерація','Moderation')]);
 tabs.forEach(([k,n])=>s.tabs.append(B(n,()=>{s.scope=k;s.id=null;s.offset=0;s.editor.replaceChildren();refresh(s)},'mk-btn '+(s.scope===k?'primary':''))));
 if(s.id)s.tabs.append(B(t('Показати всі поїздки','Show all trips'),()=>{s.id=null;s.offset=0;refresh(s)}));
 d.items.slice(0,30).forEach(r=>s.list.append(card(s,r)));
 s.status.textContent=d.items.length?'':t('Поїздок за цими умовами поки немає.','No rides match these filters yet.');
 if(s.offset)s.paging.append(B(t('← Попередні','← Previous'),()=>{s.offset=Math.max(0,s.offset-30);refresh(s)}));if(d.items.length>30)s.paging.append(B(t('Наступні →','Next →'),()=>{s.offset+=30;refresh(s)}))
 }catch(e){if(live(s)&&s.seq===seq){s.status.textContent=t('Розділ тимчасово недоступний. Спробуйте оновити пізніше.','Ride sharing is temporarily unavailable. Please try again later.');s.account.replaceChildren();s.list.replaceChildren();s.tabs.replaceChildren()}}
}
function mount(){
 const root=document.getElementById('shared-rides');if(!root||root.dataset.ready)return;
 root.dataset.ready='1';root.replaceChildren();let s={root,seq:0,scope:'public',offset:0,id:null,busy:false};active=s;
 const path=location.hash.slice(1).split('/');
 if(path[1]==='trip'&&/^[0-9a-f-]{36}$/i.test(path[2]||''))s.id=path[2];
 const head=E('div','mk-head');head.append(E('h1','',t('Попутник','Ride share')),E('p','muted',t('Знайдіть попутників або підвезіть сусідів із 17 сіл громади.','Find a ride or help neighbours get around the 17 villages.')));
 s.account=E('div','mk-account');s.editor=E('div','mk-editor');s.tabs=E('div','mk-tabs');const filters=E('form','mk-filters');
 s.village=S([['all',t('Усі села','All villages')],...V.map(v=>[v.id,v[lang]])],path[1]==='village'&&V.some(v=>v.id===path[2])?path[2]:'all');s.kind=S([['all',t('Усі поїздки','All trips')],...kinds]);s.query=I('text',120,false);s.query.placeholder=t('Наприклад, Кам’янець','For example, Kamianets');const search=E('button','mk-btn',t('Знайти','Search'));search.type='submit';filters.append(F(t('Село маршруту','Route village'),s.village),F(t('Тип','Type'),s.kind),F(t('Пошук маршруту','Search route'),s.query),search);
 const filter=()=>{s.id=null;s.offset=0;refresh(s)};filters.onsubmit=ev=>{ev.preventDefault();filter()};s.kind.onchange=s.village.onchange=filter;
 s.status=E('p','mk-alert');s.status.setAttribute('role','status');s.list=E('div','mk-list');s.paging=E('div','mk-actions');
 root.append(head,s.account,s.editor,s.tabs,filters,s.status,s.list,s.paging,E('p','mk-help mk-note',t('Домовляйтеся напряму та перевіряйте всі деталі поїздки. Сайт не приймає платежів, не надає транспорт і не гарантує поїздок.','Arrange and confirm details directly. The site does not process payments, operate transport, or guarantee rides.')));refresh(s)
}
setInterval(()=>{if(active&&live(active)&&!active.busy&&!active.editor.hasChildNodes()&&!active.list.querySelector('form'))refresh(active)},60000);
window.OryninRides={mount};mount();
})();