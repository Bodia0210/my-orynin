(() => {
'use strict';
const en=window.OryninI18n?.lang==='en', t=(a,b)=>en?b:a, lang=en?'en':'uk';
const V=[{"id":"orynin","uk":"Оринін","en":"Orynin"},{"id":"adamivka","uk":"Адамівка","en":"Adamivka"},{"id":"dobrovillia","uk":"Добровілля","en":"Dobrovillia"},{"id":"zalissia-pershe","uk":"Залісся Перше","en":"Zalissia Pershe"},{"id":"kadyivtsi","uk":"Кадиївці","en":"Kadyivtsi"},{"id":"kizia","uk":"Кізя","en":"Kizia"},{"id":"niverka","uk":"Ніверка","en":"Niverka"},{"id":"novovolodymyrivka","uk":"Нововолодимирівка","en":"Novovolodymyrivka"},{"id":"paraivka","uk":"Параївка","en":"Paraivka"},{"id":"pidpylippia","uk":"Підпилип’я","en":"Pidpylippia"},{"id":"podoliany","uk":"Подоляни","en":"Podoliany"},{"id":"pryvorottia","uk":"Привороття","en":"Pryvorottia"},{"id":"ripyntsi","uk":"Ріпинці","en":"Ripyntsi"},{"id":"surzha","uk":"Суржа","en":"Surzha"},{"id":"teklivka","uk":"Теклівка","en":"Teklivka"},{"id":"chornokozyntsi","uk":"Чорнокозинці","en":"Chornokozyntsi"},{"id":"shustivtsi","uk":"Шустівці","en":"Shustivtsi"}];
const cats={goods:t('Товари','Goods'),food:t('Продукти','Food'),services:t('Послуги','Services'),jobs:t('Робота','Jobs'),housing:t('Житло','Housing'),other:t('Інше','Other')};
const E=(tag,cls='',txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
const B=(txt,fn,cls='mk-btn')=>{const b=E('button',cls,txt);b.type='button';b.addEventListener('click',fn);return b};
const A=(txt,url,cls='mk-btn')=>{const a=E('a',cls,txt);a.href=url;return a};
const field=(txt,el)=>window.OryninDateTime.field(txt,el,'mk-label');
const select=(pairs,val)=>{const el=E('select');for(const [k,v] of pairs){const o=E('option','',v);o.value=k;el.append(o)}el.value=val;return el};
const input=(max,val='',type='text')=>{const el=E('input');el.type=type;el.maxLength=max;el.value=val;return el};
const villageName=id=>V.find(x=>x.id===id)?.[lang]||id;
const area=ids=>ids.includes('all')?t('Уся громада · 17 сіл','Entire community · 17 villages'):ids.map(villageName).join(', ');
const MAX_PHOTOS=3,MAX_ENCODED=204800;
const kyivToday=()=>{const f=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const p=k=>f.find(x=>x.type===k).value;return p('year')+'-'+p('month')+'-'+p('day')};
const dayFormat=d=>new Intl.DateTimeFormat(en?'en-CA':'uk-UA',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
const displayRange=r=>r.valid_from===r.valid_until?dayFormat(r.valid_from):dayFormat(r.valid_from)+' – '+dayFormat(r.valid_until);
const safePhoto=p=>typeof p==='string'&&p.length<=MAX_ENCODED&&/^[A-Za-z0-9+/]+={0,2}$/.test(p);
const srcPhoto=p=>'data:image/jpeg;base64,'+p;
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
async function photoList(s,id){
 let data;
 if(s.client){
   const result=await s.client.rpc('orynin_market_photos',{p_id:id});if(result.error)throw result.error;data=result.data;
 }else{
   const cfg=window.ORYNIN_CHAT_CONFIG;
   if(!cfg?.url||!cfg.publishableKey)throw Error('config');
   const res=await fetch(cfg.url+'/rest/v1/rpc/orynin_market_photos',{method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({p_id:id})});
   if(!res.ok)throw Error('photos');data=await res.json();
 }
 if(!Array.isArray(data)||data.length>MAX_PHOTOS||!data.every(safePhoto))throw Error('photos');
 return data;
}
function showPhoto(p,title,num){
 const dialog=E('dialog','mk-photo-dialog'), image=E('img'), x=B(t('Закрити','Close'),()=>dialog.close(),'mk-btn');
 dialog.setAttribute('aria-label',title+' · '+t('Фото','Photo')+' '+num);
 image.src=srcPhoto(p);image.alt=title+' · '+t('Фото','Photo')+' '+num;
 dialog.append(x,image);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 dialog.addEventListener('click',ev=>{if(ev.target===dialog)dialog.close()});dialog.showModal();x.focus();
}
function gallery(s,r){
 const box=E('div','mk-gallery');box.append(E('p','mk-help',t('Завантаження фото…','Loading photos…')));
 const fetchPhotos=async()=>{
   if(!box.isConnected||!live(s))return;
   try{
     const pics=await photoList(s,r.id);if(!box.isConnected||!live(s))return;
     box.replaceChildren();box.dataset.count=String(pics.length);
     pics.forEach((p,i)=>{const b=B('',()=>showPhoto(p,r.title,i+1),'mk-photo-open'),im=E('img');im.src=srcPhoto(p);im.alt=r.title+' · '+t('Фото','Photo')+' '+(i+1);im.loading='lazy';b.setAttribute('aria-label',t('Збільшити фото','Enlarge photo')+' '+(i+1));b.append(im);box.append(b)});
   }catch(err){if(box.isConnected)box.replaceChildren(B(t('Завантажити фото ще раз','Retry photos'),fetchPhotos,'mk-btn'))}
 };
 // Start only when the card is in/near the viewport, and never for off-page results.
 if('IntersectionObserver' in window){
  const obs=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){obs.disconnect();fetchPhotos()}},{rootMargin:'180px'});obs.observe(box);s.photoObservers.push(obs);
 }else setTimeout(fetchPhotos,0);
 return box;
}
async function compressPhoto(file){
 if(file.size>15*1024*1024||file.size===0)throw Error(t('Фото має бути не більше 15 МБ.','Each original photo must be 15 MB or smaller.'));
 if(!/^image\/(jpeg|png|webp|avif|heic|heif)$/i.test(file.type)&&!(file.type===''&&/\.(jpe?g|png|webp|avif|heic|heif)$/i.test(file.name)))
   throw Error(t('Оберіть JPEG, PNG або WebP (HEIC — якщо підтримується пристроєм).','Choose JPEG, PNG or WebP (HEIC if supported by your device).'));
 let im,url;
 try{
   if(typeof createImageBitmap==='function')try{im=await createImageBitmap(file)}catch(e){}
   if(!im){url=URL.createObjectURL(file);im=await new Promise((resolve,reject)=>{const x=new Image();x.onload=()=>resolve(x);x.onerror=()=>reject(Error(t('Не вдалося відкрити фото. Спробуйте JPG або PNG.','Unable to open the photo. Try JPG or PNG.')));x.src=url})}
   const sw=im.width||im.naturalWidth,sh=im.height||im.naturalHeight;if(!sw||!sh||sw*sh>80000000)throw Error(t('Фото завелике або пошкоджене.','Photo is too large or damaged.'));
   const c=E('canvas'),ctx=c.getContext('2d',{alpha:false});
   for(const max of [1280,1080,900,720,560,420]){
     const factor=Math.min(1,max/Math.max(sw,sh));c.width=Math.max(1,Math.round(sw*factor));c.height=Math.max(1,Math.round(sh*factor));
     ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);
     for(const q of [.85,.72,.60,.48]){
       const p=c.toDataURL('image/jpeg',q).split(',')[1];if(safePhoto(p))return p;
     }
   }
   throw Error(t('Не вдалося достатньо стиснути фото. Оберіть менше зображення.','Could not compress this photo enough. Choose a smaller image.'));
 }finally{if(im?.close)im.close();if(url)URL.revokeObjectURL(url)}
}
function photoEditor(s,r){
 const section=E('fieldset','mk-village-field mk-photo-field'),legend=E('legend','',t('Фотографії (необов’язково)','Photos (optional)'));
 const chooser=E('input');chooser.type='file';chooser.accept='image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.heic,.heif';chooser.multiple=true;
 const chooseLabel=field(t('Додати фото','Add photos'),chooser),preview=E('div','mk-photo-previews'),status=E('p','mk-help');status.setAttribute('role','status');
 const retry=B(t('Завантажити наявні фото','Load existing photos'),loadExisting);retry.hidden=true;
 let photos=[],dirty=!r,ready=!(r?.photo_count>0),busy=false;
 const setCount=()=>{status.textContent=t('Додано: ','Added: ')+photos.length+' / 3';};
 const sync=()=>{chooser.disabled=!ready||busy||photos.length>=MAX_PHOTOS;preview.replaceChildren();photos.forEach((p,i)=>{const tile=E('div','mk-photo-preview'),im=E('img');im.src=srcPhoto(p);im.alt=t('Попередній перегляд фото','Photo preview')+' '+(i+1);const remove=B(t('Видалити','Remove'),()=>{if(busy||s.busy)return;photos.splice(i,1);dirty=true;sync();setCount()});tile.append(im,remove);preview.append(tile)});};
 async function loadExisting(){
   retry.hidden=true;ready=false;chooser.disabled=true;status.textContent=t('Завантаження наявних фото…','Loading existing photos…');
   try{const result=await photoList(s,r.id);if(!section.isConnected)return;photos=result;ready=true;dirty=false;sync();setCount()}
   catch(err){if(section.isConnected){status.textContent=t('Не вдалося завантажити фото. Можна зберегти інші зміни без зміни фотографій.','Could not load photos. You may save other changes without changing the pictures.');retry.hidden=false}}
 }
 section.append(legend,E('p','mk-help',t('До трьох фотографій. Вони будуть публічними; сайт автоматично стисне їх. Не завантажуйте чужі приватні фото або документи.','Up to three photos. They are public and will be compressed automatically. Do not upload private images of others or documents.')),chooseLabel,preview,status,retry);
 chooser.addEventListener('change',async()=>{
   const files=Array.from(chooser.files||[]);chooser.value='';if(!files.length||busy||s.busy||!ready)return;
   if(files.length+photos.length>MAX_PHOTOS){status.textContent=t('Можна додати не більше трьох фото.','You may add at most three photos.');return}
   busy=true;sync();status.textContent=t('Обробка фото…','Preparing photos…');
   try{const prepared=[];for(const file of files)prepared.push(await compressPhoto(file));photos.push(...prepared);dirty=true;setCount()}
   catch(err){status.textContent=err.message||t('Помилка обробки фото.','Photo processing error.')}
   finally{busy=false;sync()}
 });
 sync();if(ready)setCount();else setTimeout(loadExisting,0);
 return {section,get busy(){return busy},get value(){return dirty?[...photos]:null}};
}
function account(s,data){
 s.account.replaceChildren();s.tabs.replaceChildren();
 s.canPublish=!!data.can_publish&&!!s.client;s.admin=!!data.is_admin&&!!s.client;s.readyV2=data.market_version===2;s.today=data.today||kyivToday();
 if(s.canPublish&&!s.readyV2)s.account.append(E('p','mk-help',t('Оновлення ринку: публікація з датами та фото стане доступною після оновлення бази.','Marketplace upgrade: posting with dates and photos will be available after the database update.')));
 else if(s.canPublish)s.account.append(B(t('＋ Додати оголошення','＋ Post a listing'),()=>editor(s),'mk-btn primary'));
 else if(data.signed_in)s.account.append(E('p','mk-help',t('Для публікації потрібен активний профіль із підтвердженою поштою.','Posting requires an active profile with verified email.')),A(t('Мій профіль','My profile'),'chat.html?lang='+lang));
 else s.account.append(E('p','mk-help',t('Перегляд доступний усім. Для публікації увійдіть або зареєструйтеся.','Everyone can browse. Sign in or register to post.')),A(t('Увійти / зареєструватися','Sign in / register'),'chat.html?lang='+lang,'mk-btn primary'));
 const opts=[['public',t('Усі оголошення','All listings')]];
 if(data.signed_in&&s.client){opts.push(['mine',t('Мої оголошення','My listings')]);if(s.readyV2)opts.push(['archive',t('Архів','Archive')]);}
 if(s.admin)opts.push(['moderation',t('Модерація','Moderation')]);
 for(const [id,txt] of opts){const b=B(txt,()=>{s.scope=id;s.editor.replaceChildren();refresh(s,0)},'mk-btn mk-tab'+(s.scope===id?' active':''));b.setAttribute('aria-pressed',String(s.scope===id));s.tabs.append(b)}
 if(s.admin&&s.scope==='moderation')s.account.append(A(t('Керування учасниками','Manage members'),'admin.html?lang='+lang));
}
async function refresh(s,offset=0,notice=''){
 if(!live(s))return;
 const seq=++s.seq;s.offset=offset;s.photoObservers.forEach(o=>o.disconnect());s.photoObservers=[];s.list.replaceChildren();s.paging.replaceChildren();s.account.replaceChildren();s.tabs.replaceChildren();tell(s,t('Завантаження оголошень…','Loading listings…'));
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
const statuses={expired:t('Термін минув','Expired'),published:t('Опубліковано','Published'),withdrawn:t('Знято автором','Withdrawn'),hidden:t('Приховано модератором','Hidden by moderator')};
function card(s,r){
 const node=E('article','mk-card'),head=E('div','mk-card-meta');
 head.append(E('span','mk-category',cats[r.category]||cats.other));
 if(r.status==='published'&&r.valid_from>s.today)head.append(E('span','mk-status mk-planned',t('Заплановано','Scheduled')));
 else if(s.scope!=='public')head.append(E('span','mk-status',statuses[r.status]||r.status));
 node.append(head,E('h3','',r.title),E('div','mk-price',r.price||t('Ціна за домовленістю','Price negotiable')));
 if(r.valid_from&&r.valid_until)node.append(E('p','mk-valid',t('Дійсне: ','Valid: ')+displayRange(r)));
 else if(s.readyV2)node.append(E('p','mk-help',t('Термін дії не вказано','Validity dates not specified')));
 if(r.photo_count>0)node.append(gallery(s,r));
 node.append(E('p','mk-area',t('Для сіл: ','Villages: ')+area(r.village_ids||[])),E('p','mk-body',r.body));
 if(r.contact)node.append(E('p','mk-contact',t('Контакт: ','Contact: ')+r.contact));
 const date=new Date(r.created_at);
 node.append(E('p','mk-help',t('Автор: ','By: ')+(r.author_name||t('Учасник','Member'))+' · '+(Number.isNaN(+date)?'':date.toLocaleDateString(en?'en-CA':'uk-UA',{timeZone:'Europe/Kyiv'}))));
 if(s.scope==='moderation'&&r.author_active===false)node.append(E('p','mk-help',t('Доступ автора призупинено; оголошення не видно публічно.','Author suspended; listing is not publicly visible.')));
 const actions=E('div','mk-actions');
 if(s.canPublish&&r.is_mine&&(r.status==='published'||r.status==='expired')){
   if(s.readyV2)actions.append(B(r.status==='expired'?t('Продовжити / оновити','Renew / edit'):t('Редагувати','Edit'),()=>editor(s,r)));
   if(r.status==='published')actions.append(B(t('Зняти оголошення','Withdraw'),()=>change(s,r,'withdraw'),'mk-btn danger'));
 }
 if(s.admin&&s.scope==='moderation'){
   if(r.status==='published'||r.status==='expired')actions.append(B(t('Приховати','Hide'),()=>change(s,r,'hide'),'mk-btn danger'));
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
 if(!s.canPublish||!s.readyV2||!s.client||s.busy)return;
 s.editor.replaceChildren();
 const form=E('form','mk-form'), h=E('h2','',r?t('Редагування оголошення','Edit listing'):t('Нове оголошення','New listing'));
 const title=input(120,r?.title),cat=select(Object.entries(cats),r?.category||'goods'),price=input(80,r?.price),body=E('textarea'),contact=input(160,r?.contact);
 title.required=true;title.minLength=3;body.required=true;body.minLength=3;body.maxLength=2000;body.rows=5;body.value=r?.body||'';
 title.value=r?.title||'';price.value=r?.price||'';contact.value=r?.contact||'';
 const from=window.OryninDateTime.date({required:true}),until=window.OryninDateTime.date({required:true});
 const today=s.today||kyivToday();from.value=r?.status==='expired'?today:(r?.valid_from||today);until.value=r?.status==='expired'?'':(r?.valid_until||'');
 const syncDates=()=>{until.min=from.value>today?from.value:today;};from.addEventListener('change',syncDates);syncDates();
 const dates=E('fieldset','mk-village-field'),dateRow=E('div','mk-form-row');
 dateRow.append(field(t('Дійсне з','Valid from'),from),field(t('Дійсне по (включно)','Valid through (inclusive)'),until));
 dates.append(E('legend','',t('Термін дії оголошення','Listing validity')),dateRow,E('p','mk-help',t('Майбутнє оголошення буде видно заздалегідь. Після кінцевої дати (за київським часом) воно автоматично переходить до архіву.','Future listings are visible in advance. After the end date (Kyiv time) the listing moves automatically to the archive.')));
 const photos=photoEditor(s,r);
 const group=E('fieldset','mk-village-field'),legend=E('legend','',t('Для яких сіл це оголошення?','Which villages does this listing apply to?'));
 const initial=r?.village_ids||[];const all=E('input');all.type='checkbox';all.checked=initial.includes('all');
 const grid=E('div','mk-checkgrid'),checks=[];
 const checkLabel=(el,txt,cls='mk-check')=>{const l=E('label',cls);l.append(el,E('span','',txt));return l};
 group.append(legend,checkLabel(all,t('Уся громада (усі 17 сіл)','Entire community (all 17 villages)'),'mk-check mk-all'),E('p','mk-help',t('Або позначте одне чи декілька сіл.','Or select one or more villages.')));
 for(const v of V){const cb=E('input');cb.type='checkbox';cb.value=v.id;cb.checked=!all.checked&&initial.includes(v.id);checks.push(cb);grid.append(checkLabel(cb,v[lang]));cb.addEventListener('change',()=>{if(cb.checked)all.checked=false;if(checks.every(c=>c.checked)){all.checked=true;checks.forEach(c=>c.checked=false)}})}
 all.addEventListener('change',()=>{if(all.checked)checks.forEach(c=>c.checked=false)});
 group.append(grid);
 const consent=E('input');consent.type='checkbox';consent.checked=false;
 const note=E('p','mk-help',t('Оголошення, ім’я автора і зазначений контакт бачитимуть усі відвідувачі. Контакт також показуватиметься у стрічці оголошень. Пошта з профілю не додається автоматично.','The listing, your display name and any supplied contact are public. The contact will also appear in the announcement ticker. Your account email is not added automatically.'));
 const row=E('div','mk-form-row');row.append(field(t('Категорія','Category'),cat),field(t('Ціна або умови (необов’язково)','Price or terms (optional)'),price));
 const formStatus=E('p','mk-alert');formStatus.setAttribute('role','status');
 const buttons=E('div','mk-actions'),submit=E('button','mk-btn primary',r?t('Зберегти зміни','Save changes'):t('Опублікувати','Publish'));submit.type='submit';
 const cancel=B(t('Скасувати','Cancel'),()=>{if(!s.busy)s.editor.replaceChildren()});
 buttons.append(submit,cancel);
 form.append(h,field(t('Назва оголошення','Listing title'),title),row,field(t('Опис','Description'),body),dates,photos.section,group,field(t('Контакт для зв’язку (необов’язково)','Contact details (optional)'),contact),note,checkLabel(consent,t('Якщо я вказав контакт, погоджуюся на його публічний показ.','If I provide contact details, I agree to make them public.')),formStatus,buttons);
 s.editor.append(form);title.focus();
 const key=crypto.randomUUID();
 form.addEventListener('submit',async ev=>{
   ev.preventDefault();if(s.busy||!s.canPublish||!s.readyV2||!s.client)return;
   if(photos.busy){formStatus.textContent=t('Дочекайтеся обробки фото.','Please wait for photos to finish processing.');return}
   if(!from.value||!until.value||from.value>until.value||until.value<kyivToday()){formStatus.textContent=t('Вкажіть правильний період дії. Кінцева дата не може бути в минулому або раніше початкової.','Enter valid dates. The end date cannot be in the past or before the start date.');until.focus();return}
   const ids=all.checked?['all']:checks.filter(c=>c.checked).map(c=>c.value);
   if(!ids.length){formStatus.textContent=t('Оберіть хоча б одне село або всю громаду.','Choose at least one village or the entire community.');all.focus();return}
   if(title.value.trim().length<3||body.value.trim().length<3){formStatus.textContent=t('Назва й опис мають містити щонайменше 3 символи.','Title and description must contain at least 3 characters.');return}
   if(contact.value.trim()&&!consent.checked){formStatus.textContent=t('Підтвердьте публічний показ контакту або залиште поле порожнім.','Confirm public contact display or leave the field empty.');consent.focus();return}
   const args={p_category:cat.value,p_title:title.value.trim(),p_price:price.value.trim(),p_body:body.value.trim(),p_contact:contact.value.trim(),p_villages:ids,p_valid_from:from.value,p_valid_until:until.value,p_photos:photos.value};
   s.busy=true;form.inert=true;submit.disabled=true;cancel.disabled=true;formStatus.textContent=t('Збереження…','Saving…');
   try{
     const {error}=await s.client.rpc(r?'orynin_market_edit_v2':'orynin_market_create_v2',r?{...args,p_id:r.id,p_expected:r.version}:{...args,p_client_key:key});
     if(error)throw error;window.OryninAnnouncements?.refresh();
     if(live(s)){s.editor.replaceChildren();s.scope='mine';s.category.value='all';s.village.value='all';s.query.value='';await refresh(s,0,r?t('Зміни збережено.','Changes saved.'):t('Оголошення опубліковано.','Listing published.'))}
   }catch(err){formStatus.textContent=errorText(err)}
   finally{s.busy=false;form.inert=false;submit.disabled=false;cancel.disabled=false}
 });
}
function mount(){
 const root=document.getElementById('shared-market');if(!root||root.dataset.ready)return;
 root.dataset.ready='1';root.replaceChildren();
 const s={root,seq:0,scope:'public',offset:0,busy:false,photoObservers:[]};
 if(active)active.photoObservers?.forEach(o=>o.disconnect());active=s;
 const header=E('div','mk-head');header.append(E('h1','',t('Місцевий ринок','Local marketplace')),E('p','muted',t('Купуйте, продавайте та знаходьте послуги й роботу у 17 селах громади.','Buy, sell and find services and jobs across all 17 villages.')));
 s.account=E('div','mk-account');s.tabs=E('div','mk-tabs');s.editor=E('div','mk-editor');
 const filters=E('form','mk-filters');
 s.category=select([['all',t('Усі категорії','All categories')],...Object.entries(cats)],'all');
 s.village=select([['all',t('Усі села','All villages')],...V.map(v=>[v.id,v[lang]])],'all');
 s.query=input(120);if(location.hash.startsWith('#market/search/')){try{s.query.value=decodeURIComponent(location.hash.slice(15)).slice(0,120)}catch{}}s.query.placeholder=t('Наприклад, мед','For example, honey');
 const search=E('button','mk-btn',t('Знайти','Search'));search.type='submit';
 filters.append(field(t('Село','Village'),s.village),field(t('Категорія','Category'),s.category),field(t('Пошук','Search'),s.query),search);
 filters.addEventListener('submit',e=>{e.preventDefault();refresh(s,0)});s.category.addEventListener('change',()=>refresh(s,0));s.village.addEventListener('change',()=>refresh(s,0));
 s.status=E('p','mk-alert');s.status.setAttribute('role','status');s.list=E('div','mk-list');s.paging=E('div','mk-actions');
 root.append(header,s.account,s.editor,s.tabs,filters,s.status,s.list,s.paging,E('p','mk-help mk-note',t('Домовляйтеся безпосередньо з автором. Сайт не приймає платежів та не гарантує угод. Не публікуйте чужі контактні дані.','Arrange transactions directly with the author. This site does not process payments or guarantee transactions. Do not post other people’s contact data.')));
 refresh(s);
}
function checkDay(){const s=active;if(s&&live(s)&&s.readyV2&&!s.busy&&s.today!==kyivToday())refresh(s,0);}
setInterval(checkDay,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay()});
window.OryninMarket={mount};mount();
})();