(() => {
'use strict';
const en=window.OryninI18n?.lang==='en', t=(a,b)=>en?b:a, lang=en?'en':'uk';
const V=[{"id":"orynin","uk":"Оринін","en":"Orynin"},{"id":"adamivka","uk":"Адамівка","en":"Adamivka"},{"id":"dobrovillia","uk":"Добровілля","en":"Dobrovillia"},{"id":"zalissia-pershe","uk":"Залісся Перше","en":"Zalissia Pershe"},{"id":"kadyivtsi","uk":"Кадиївці","en":"Kadyivtsi"},{"id":"kizia","uk":"Кізя","en":"Kizia"},{"id":"niverka","uk":"Ніверка","en":"Niverka"},{"id":"novovolodymyrivka","uk":"Нововолодимирівка","en":"Novovolodymyrivka"},{"id":"paraivka","uk":"Параївка","en":"Paraivka"},{"id":"pidpylippia","uk":"Підпилип’я","en":"Pidpylippia"},{"id":"podoliany","uk":"Подоляни","en":"Podoliany"},{"id":"pryvorottia","uk":"Привороття","en":"Pryvorottia"},{"id":"ripyntsi","uk":"Ріпинці","en":"Ripyntsi"},{"id":"surzha","uk":"Суржа","en":"Surzha"},{"id":"teklivka","uk":"Теклівка","en":"Teklivka"},{"id":"chornokozyntsi","uk":"Чорнокозинці","en":"Chornokozyntsi"},{"id":"shustivtsi","uk":"Шустівці","en":"Shustivtsi"}];
const cats={goods:t('Товари','Goods'),food:t('Продукти','Food'),services:t('Послуги','Services'),jobs:t('Робота','Jobs'),housing:t('Житло','Housing'),other:t('Інше','Other')};
const E=(tag,cls='',txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
const B=(txt,fn,cls='mk-btn')=>{const b=E('button',cls,txt);b.type='button';b.addEventListener('click',fn);return b};
const A=(txt,url,cls='mk-btn')=>{const a=E('a',cls,txt);a.href=url;return a};
const field=(txt,el)=>{const l=E('label','mk-label',txt);l.append(el);return l};
const select=(pairs,val)=>{const el=E('select');for(const [k,v] of pairs){const o=E('option','',v);o.value=k;el.append(o)}el.value=val;return el};
const input=(max,val='',type='text')=>{const el=E('input');el.type=type;el.maxLength=max;el.value=val;return el};
const villageName=id=>V.find(x=>x.id===id)?.[lang]||id;
const area=ids=>ids.includes('all')?t('Уся громада · 17 сіл','Entire community · 17 villages'):ids.map(villageName).join(', ');
let active=null, subscribed=false, lastUser;
const live=s=>active===s&&s.root.isConnected;
const tell=(s,msg)=>{if(live(s))s.status.textContent=msg};
const errorText=err=>err?.message?.includes('Listing limit')?t('Досягнуто ліміту оголошень. Спробуйте пізніше.','Listing limit reached. Try again later.'):t('Не вдалося зберегти зміни. Перевірте доступ і з’єднання, оновіть список та спробуйте ще раз.','Could not save changes. Check your access and connection, refresh the list and try again.');
async function getList(s,args){
 let c;
 try {
   c=await window.OryninInitiatives?.getClient();
   if(c){
     if(!subscribed){subscribed=true;c.auth.onAuthStateChange((event,session)=>{const uid=session?.user?.id||null;const changed=lastUser!==undefined&&uid!==lastUser;lastUser=uid;if(changed||event==='SIGNED_OUT'){setTimeout(()=>{const a=active;if(a&&live(a)){a.editor.replaceChildren();a.scope='public';refresh(a,0)}},0)}});}
     const {data,error}=await c.rpc('orynin_market_list',args);
     if(error)throw error;if(!Array.isArray(data?.items))throw Error('invalid market response');
     s.client=c;return data;
   }
 }catch(err){if(args.p_scope!=='public')throw err}
 if(args.p_scope!=='public')throw Error('sign-in');
 s.client=null;
 const cfg=window.ORYNIN_CHAT_CONFIG;
 if(!cfg?.url||!cfg.publishableKey)throw Error('config');
 const resp=await fetch(cfg.url+'/rest/v1/rpc/orynin_market_list',{method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json'},body:JSON.stringify(args)});
 if(!resp.ok)throw Error('market unavailable');
 const d=await resp.json();if(!Array.isArray(d?.items))throw Error('invalid market response');
 return {...d,signed_in:false,can_publish:false,is_admin:false};
}
function account(s,data){
 s.account.replaceChildren();s.tabs.replaceChildren();
 s.canPublish=!!data.can_publish&&!!s.client;s.admin=!!data.is_admin&&!!s.client;
 if(s.canPublish)s.account.append(B(t('＋ Додати оголошення','＋ Post a listing'),()=>editor(s),'mk-btn primary'));
 else if(data.signed_in)s.account.append(E('p','mk-help',t('Для публікації потрібен активний профіль із підтвердженою поштою.','Posting requires an active profile with verified email.')),A(t('Мій профіль','My profile'),'chat.html?lang='+lang));
 else s.account.append(E('p','mk-help',t('Перегляд доступний усім. Для публікації увійдіть або зареєструйтеся.','Everyone can browse. Sign in or register to post.')),A(t('Увійти / зареєструватися','Sign in / register'),'chat.html?lang='+lang,'mk-btn primary'));
 const opts=[['public',t('Усі оголошення','All listings')]];
 if(data.signed_in&&s.client)opts.push(['mine',t('Мої оголошення','My listings')]);
 if(s.admin)opts.push(['moderation',t('Модерація','Moderation')]);
 for(const [id,txt] of opts){const b=B(txt,()=>{s.scope=id;s.editor.replaceChildren();refresh(s,0)},'mk-btn mk-tab'+(s.scope===id?' active':''));b.setAttribute('aria-pressed',String(s.scope===id));s.tabs.append(b)}
 if(s.admin&&s.scope==='moderation')s.account.append(A(t('Керування учасниками','Manage members'),'admin.html?lang='+lang));
}
async function refresh(s,offset=0,notice=''){
 if(!live(s))return;
 const seq=++s.seq;s.offset=offset;s.list.replaceChildren();s.paging.replaceChildren();s.account.replaceChildren();s.tabs.replaceChildren();tell(s,t('Завантаження оголошень…','Loading listings…'));
 const args={p_scope:s.scope,p_category:s.category.value,p_village:s.village.value,p_query:s.query.value.trim(),p_offset:offset};
 try {
   const data=await getList(s,args);if(!live(s)||seq!==s.seq)return;
   account(s,data);
   if(!s.canPublish)s.editor.replaceChildren();
   const rows=data.items.slice(0,20);
   tell(s,notice||(!rows.length?t('Оголошень за цими умовами поки немає.','No listings match these filters yet.'):''));
   for(const row of rows)s.list.append(card(s,row));
   if(offset)s.paging.append(B(t('← Попередня','← Previous'),()=>refresh(s,Math.max(0,offset-20))));
   if(data.items.length>20)s.paging.append(B(t('Наступна →','Next →'),()=>refresh(s,offset+20)));
 }catch(e){
   if(!live(s)||seq!==s.seq)return;
   s.canPublish=false;s.admin=false;s.editor.replaceChildren();
   tell(s,t('Спільний ринок поки недоступний. Можливо, налаштування сервера ще не завершено або немає з’єднання.','The shared marketplace is unavailable. Server setup may be incomplete or the connection may be down.'));
   s.account.append(B(t('Спробувати ще раз','Try again'),()=>{s.scope='public';refresh(s,0)}));
 }
}
const statuses={published:t('Опубліковано','Published'),withdrawn:t('Знято автором','Withdrawn'),hidden:t('Приховано модератором','Hidden by moderator')};
function card(s,r){
 const node=E('article','mk-card'),head=E('div','mk-card-meta');
 head.append(E('span','mk-category',cats[r.category]||cats.other));
 if(s.scope!=='public')head.append(E('span','mk-status',statuses[r.status]||r.status));
 node.append(head,E('h3','',r.title),E('div','mk-price',r.price||t('Ціна за домовленістю','Price negotiable')),E('p','mk-area',t('Для сіл: ','Villages: ')+area(r.village_ids||[])),E('p','mk-body',r.body));
 if(r.contact)node.append(E('p','mk-contact',t('Контакт: ','Contact: ')+r.contact));
 const date=new Date(r.created_at);
 node.append(E('p','mk-help',t('Автор: ','By: ')+(r.author_name||t('Учасник','Member'))+' · '+(Number.isNaN(+date)?'':date.toLocaleDateString(en?'en-CA':'uk-UA',{timeZone:'Europe/Kyiv'}))));
 if(s.scope==='moderation'&&r.author_active===false)node.append(E('p','mk-help',t('Доступ автора призупинено; оголошення не видно публічно.','Author suspended; listing is not publicly visible.')));
 const actions=E('div','mk-actions');
 if(s.canPublish&&r.is_mine&&r.status==='published'){
   actions.append(B(t('Редагувати','Edit'),()=>editor(s,r)),B(t('Зняти оголошення','Withdraw'),()=>change(s,r,'withdraw'),'mk-btn danger'));
 }
 if(s.admin&&s.scope==='moderation'){
   if(r.status==='published')actions.append(B(t('Приховати','Hide'),()=>change(s,r,'hide'),'mk-btn danger'));
   if(r.status==='hidden')actions.append(B(t('Відновити','Restore'),()=>change(s,r,'restore')));
 }
 if(actions.children.length)node.append(actions);
 return node;
}
async function change(s,row,action){
 if(s.busy||!s.client)return;
 const prompts={withdraw:t('Зняти ваше оголошення з публікації?','Withdraw your listing?'),hide:t('Приховати це оголошення від усіх відвідувачів?','Hide this listing from all visitors?'),restore:t('Відновити це оголошення?','Restore this listing?')};
 if(!window.confirm(prompts[action]))return;
 s.busy=true;
 try {const {error}=await s.client.rpc('orynin_market_change_status',{p_id:row.id,p_expected:row.version,p_action:action});if(error)throw error;await refresh(s,0,t('Зміни збережено.','Changes saved.'))}
 catch(err){tell(s,errorText(err))}finally{s.busy=false}
}
function editor(s,r){
 if(!s.canPublish||!s.client||s.busy)return;
 s.editor.replaceChildren();
 const form=E('form','mk-form'), h=E('h2','',r?t('Редагування оголошення','Edit listing'):t('Нове оголошення','New listing'));
 const title=input(120,r?.title),cat=select(Object.entries(cats),r?.category||'goods'),price=input(80,r?.price),body=E('textarea'),contact=input(160,r?.contact);
 title.required=true;title.minLength=3;body.required=true;body.minLength=3;body.maxLength=2000;body.rows=5;body.value=r?.body||'';
 title.value=r?.title||'';price.value=r?.price||'';contact.value=r?.contact||'';
 const group=E('fieldset','mk-village-field'),legend=E('legend','',t('Для яких сіл це оголошення?','Which villages does this listing apply to?'));
 const initial=r?.village_ids||[];const all=E('input');all.type='checkbox';all.checked=initial.includes('all');
 const grid=E('div','mk-checkgrid'),checks=[];
 const checkLabel=(el,txt,cls='mk-check')=>{const l=E('label',cls);l.append(el,E('span','',txt));return l};
 group.append(legend,checkLabel(all,t('Уся громада (усі 17 сіл)','Entire community (all 17 villages)'),'mk-check mk-all'),E('p','mk-help',t('Або позначте одне чи декілька сіл.','Or select one or more villages.')));
 for(const v of V){const cb=E('input');cb.type='checkbox';cb.value=v.id;cb.checked=!all.checked&&initial.includes(v.id);checks.push(cb);grid.append(checkLabel(cb,v[lang]));cb.addEventListener('change',()=>{if(cb.checked)all.checked=false;if(checks.every(c=>c.checked)){all.checked=true;checks.forEach(c=>c.checked=false)}})}
 all.addEventListener('change',()=>{if(all.checked)checks.forEach(c=>c.checked=false)});
 group.append(grid);
 const consent=E('input');consent.type='checkbox';consent.checked=false;
 const note=E('p','mk-help',t('Оголошення, ім’я автора і зазначений контакт бачитимуть усі відвідувачі. Пошта з профілю не додається автоматично.','The listing, your display name and any supplied contact are public. Your account email is not added automatically.'));
 const row=E('div','mk-form-row');row.append(field(t('Категорія','Category'),cat),field(t('Ціна або умови (необов’язково)','Price or terms (optional)'),price));
 const formStatus=E('p','mk-alert');formStatus.setAttribute('role','status');
 const buttons=E('div','mk-actions'),submit=E('button','mk-btn primary',r?t('Зберегти зміни','Save changes'):t('Опублікувати','Publish'));submit.type='submit';
 const cancel=B(t('Скасувати','Cancel'),()=>{if(!s.busy)s.editor.replaceChildren()});
 buttons.append(submit,cancel);
 form.append(h,field(t('Назва оголошення','Listing title'),title),row,field(t('Опис','Description'),body),group,field(t('Контакт для зв’язку (необов’язково)','Contact details (optional)'),contact),note,checkLabel(consent,t('Якщо я вказав контакт, погоджуюся на його публічний показ.','If I provide contact details, I agree to make them public.')),formStatus,buttons);
 s.editor.append(form);title.focus();
 const key=crypto.randomUUID();
 form.addEventListener('submit',async ev=>{
   ev.preventDefault();if(s.busy||!s.canPublish||!s.client)return;
   const ids=all.checked?['all']:checks.filter(c=>c.checked).map(c=>c.value);
   if(!ids.length){formStatus.textContent=t('Оберіть хоча б одне село або всю громаду.','Choose at least one village or the entire community.');all.focus();return}
   if(title.value.trim().length<3||body.value.trim().length<3){formStatus.textContent=t('Назва й опис мають містити щонайменше 3 символи.','Title and description must contain at least 3 characters.');return}
   if(contact.value.trim()&&!consent.checked){formStatus.textContent=t('Підтвердьте публічний показ контакту або залиште поле порожнім.','Confirm public contact display or leave the field empty.');consent.focus();return}
   const args={p_category:cat.value,p_title:title.value.trim(),p_price:price.value.trim(),p_body:body.value.trim(),p_contact:contact.value.trim(),p_villages:ids};
   s.busy=true;submit.disabled=true;cancel.disabled=true;formStatus.textContent=t('Збереження…','Saving…');
   try{
     const {error}=await s.client.rpc(r?'orynin_market_edit':'orynin_market_create',r?{...args,p_id:r.id,p_expected:r.version}:{...args,p_client_key:key});
     if(error)throw error;
     if(live(s)){s.editor.replaceChildren();s.scope='mine';s.category.value='all';s.village.value='all';s.query.value='';await refresh(s,0,r?t('Зміни збережено.','Changes saved.'):t('Оголошення опубліковано.','Listing published.'))}
   }catch(err){formStatus.textContent=errorText(err)}
   finally{s.busy=false;submit.disabled=false;cancel.disabled=false}
 });
}
function mount(){
 const root=document.getElementById('shared-market');if(!root||root.dataset.ready)return;
 root.dataset.ready='1';root.replaceChildren();
 const s={root,seq:0,scope:'public',offset:0,busy:false};
 active=s;
 const header=E('div','mk-head');header.append(E('h1','',t('Місцевий ринок','Local marketplace')),E('p','muted',t('Купуйте, продавайте та знаходьте послуги й роботу у 17 селах громади.','Buy, sell and find services and jobs across all 17 villages.')));
 s.account=E('div','mk-account');s.tabs=E('div','mk-tabs');s.editor=E('div','mk-editor');
 const filters=E('form','mk-filters');
 s.category=select([['all',t('Усі категорії','All categories')],...Object.entries(cats)],'all');
 s.village=select([['all',t('Усі села','All villages')],...V.map(v=>[v.id,v[lang]])],'all');
 s.query=input(120);s.query.placeholder=t('Наприклад, мед','For example, honey');
 const search=E('button','mk-btn',t('Знайти','Search'));search.type='submit';
 filters.append(field(t('Село','Village'),s.village),field(t('Категорія','Category'),s.category),field(t('Пошук','Search'),s.query),search);
 filters.addEventListener('submit',e=>{e.preventDefault();refresh(s,0)});s.category.addEventListener('change',()=>refresh(s,0));s.village.addEventListener('change',()=>refresh(s,0));
 s.status=E('p','mk-alert');s.status.setAttribute('role','status');s.list=E('div','mk-list');s.paging=E('div','mk-actions');
 root.append(header,s.account,s.editor,s.tabs,filters,s.status,s.list,s.paging,E('p','mk-help mk-note',t('Домовляйтеся безпосередньо з автором. Сайт не приймає платежів та не гарантує угод. Не публікуйте чужі контактні дані.','Arrange transactions directly with the author. This site does not process payments or guarantee transactions. Do not post other people’s contact data.')));
 refresh(s);
}
window.OryninMarket={mount};mount();
})();