(() => {
  'use strict';
  const lang = window.OryninI18n?.lang === 'en' ? 'en' : 'uk';
  const t = (uk,en) => lang === 'en' ? en : uk;
  const tags = ['Культура','Довкілля','Освіта','Економіка','Спорт','Інше'];
  const tagsEn = ['Culture','Environment','Education','Economy','Sport','Other'];
  const labelTag = tag => lang==='en' ? tagsEn[tags.indexOf(tag)] || tag : tag;
  const statusLabel = status => ({pending:t('Очікує схвалення','Awaiting approval'),published:t('Опубліковано','Published'),archived:t('В архіві','Archived')})[status] || status;
  const e = (tag, cls, value) => {const node=document.createElement(tag);if(cls)node.className=cls;if(value!==undefined)node.textContent=value;return node;};
  const button = (text, cb, cls='btn secondary small') => {const b=e('button',cls,text);b.type='button';b.addEventListener('click',cb);return b;};
  const link = (text,href,cls='btn secondary small')=>{const a=e('a',cls,text);a.href=href;return a};
  const accountURL='chat.html?lang='+lang;
  let root, client, initPromise, currentScope='public', offset=0, epoch=0, data=null, available=false;
  let parts={}, imported=new Set(), expanded=null;
  const PAGE=20;
  // Published starter descriptions remain readable while the backend is being activated;
  // do not show fake vote counts or enable local voting.
  const starter=[
    ['Культура','Оцифрування історії Ориніна','Зібрати старі світлини, мапи та усні спогади, зберегти їх для наступних поколінь.'],
    ['Довкілля','Чистий Жванчик','Організувати спільне прибирання берегів і дослідити можливості відновлення джерел.'],
    ['Освіта','Освітній клуб для дітей та молоді','Об’єднати волонтерів і фахівців для занять з англійської, цифрових навичок та профорієнтації.']
  ];
  function renderFallback(){
    parts.items.replaceChildren(e('p','note',t('Початкові пропозиції сайту (лише читання).','Original site proposals (read only).')));
    for(const [tag,title,body] of starter){const card=e('article','card initiative-card');const tr=value=>window.OryninI18n?.translate(value)||value;card.append(e('span','badge',labelTag(tag)),e('h3','initiative-title',tr(title)),e('p','initiative-body',tr(body)));parts.items.append(card);}
  }
  const hasRoot=()=>root?.isConnected && document.getElementById('shared-initiatives')===root;
  function status(msg='',error=false){if(!hasRoot())return;parts.notice.hidden=!msg;parts.notice.textContent=msg;parts.notice.classList.toggle('error',error);}
  function localDrafts(){
    try{const a=JSON.parse(localStorage.getItem('orynin-v1-ideas')||'[]');return Array.isArray(a)?a.filter(x=>x&&typeof x.title==='string'&&typeof x.body==='string'&&['string','number'].includes(typeof x.id)):[]}catch{return []}
  }
  function makeKey(){return crypto.randomUUID();}
  function draftKey(row){return 'legacy:'+String(row.id).slice(0,90);}
  function date(s){const d=new Date(s);return Number.isNaN(d.getTime())?'':d.toLocaleDateString(lang==='en'?'en-CA':'uk-UA',{year:'numeric',month:'short',day:'numeric'});}
  function rpc(name, args){return client.rpc(name,args).then(r=>{if(r.error)throw Error(r.error.code||r.error.message||'RPC');return r.data;});}
  async function init(){
    if(client)return;
    if(initPromise)return initPromise;
    initPromise=(async()=>{
      if(!window.supabase?.createClient){
        await new Promise((resolve,reject)=>{
          const script=document.createElement('script');
          script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0';
          script.integrity='sha384-xPlYsSCG/gQjLwknZeAPdZpraBh7KIZ+GVbdBo3yzz8sCINvO7Kj215CUGYANena';
          script.crossOrigin='anonymous';script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('SDK'));};document.head.append(script);
        });
      }
      const cfg=window.ORYNIN_CHAT_CONFIG;
      if(!cfg?.url||!cfg.publishableKey?.startsWith('sb_publishable_'))throw Error('config');
      client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{storageKey:'orynin-community-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
      client.auth.onAuthStateChange((event)=>{
        if(['SIGNED_OUT','SIGNED_IN','USER_UPDATED'].includes(event))setTimeout(()=>{if(event==='SIGNED_OUT')imported.clear();if(hasRoot())refresh(currentScope,offset);},0);
      });
      await client.auth.getSession();
    })().catch(err=>{initPromise=null;throw err});
    return initPromise;
  }
  function build(){
    root.replaceChildren();root.setAttribute('data-no-translate','');
    const top=e('div','page-head'), heading=e('div');heading.append(e('h1','',t('Ініціативи громади','Community initiatives')),e('p','',t('Пропонуйте ідеї для всіх 17 сіл, обговорюйте їх та підтримуйте спільні проєкти.','Suggest ideas for all 17 villages, discuss them and support community projects.')));
    parts.action=e('div','initiative-actions');top.append(heading,parts.action);
    parts.notice=e('div','initiative-notice');parts.notice.setAttribute('role','status');parts.notice.hidden=true;
    parts.account=e('div','initiative-account');
    parts.drafts=e('section','initiative-drafts');
    parts.editor=e('section','card initiative-editor');parts.editor.hidden=true;
    parts.tabs=e('div','tabs initiative-tabs');
    parts.items=e('div','initiative-list');
    parts.pager=e('div','initiative-actions initiative-pager');
    const foot=e('p','note',t('Ініціативи та голосування не є офіційними рішеннями громади, збором коштів чи петиціями. Пишіть без приватних адрес, телефонів та інших персональних відомостей.','Initiatives and votes are not official municipal decisions, fundraising or petitions. Do not publish private addresses, phone numbers or other personal information.'));
    root.append(top,parts.notice,parts.account,parts.drafts,parts.editor,parts.tabs,parts.items,parts.pager,foot);
  }
  function accountBar(){
    parts.action.replaceChildren();parts.account.replaceChildren();parts.tabs.replaceChildren();
    parts.action.append(button(t('Оновити','Refresh'),()=>refresh(currentScope,offset)));
    if(available&&data?.can_participate)parts.action.append(button(t('＋ Запропонувати ідею','＋ Suggest an idea'),()=>openEditor(), 'btn'));
    if(!available){parts.account.append(e('p','muted',t('Спільна база даних поки недоступна. Локальні чернетки збережено нижче; запис і голосування вимкнені до відновлення з’єднання.','The shared database is currently unavailable. Local drafts are preserved below; submissions and voting are disabled until the connection is restored.')));return;}
    if(!data.signed_in){
      parts.account.append(e('span','',t('Читання доступне всім. Для пропозицій, голосування й коментарів потрібен обліковий запис спільноти.','Everyone can read. To submit, vote or comment, use your community account.')),link(t('Увійти / зареєструватися','Sign in / register'),accountURL));
    }else if(!data.can_participate){
      parts.account.append(e('span','',t('Для пропозицій і голосування потрібен активний профіль. Завершіть його створення або перевірте статус доступу.','An active profile is required to submit or vote. Complete your profile or check your access status.')),link(t('Перевірити профіль','Check profile'),accountURL));
    }else{
      parts.account.append(e('span','',data.is_admin?t('Режим адміністратора','Administrator mode'):t('Ви увійшли до спільноти','Signed in to the community')),link(t('Мій обліковий запис','My account'),accountURL),button(t('Вийти','Sign out'),async()=>{try{const r=await client.auth.signOut({scope:'local'});if(r.error)throw r.error;imported.clear();parts.editor.hidden=true;await refresh('public',0);}catch{status(t('Не вдалося вийти.','Could not sign out.'),true);}}));
    }
    const scopes=[['public',t('Опубліковані','Published')]];
    if(data.signed_in)scopes.push(['mine',t('Мої ідеї','My ideas')]);
    if(data.is_admin)scopes.push(['moderation',t('Модерація та архів','Moderation & archive')]);
    for(const [key,label] of scopes){const b=button(label,()=>refresh(key,0),'tab'+(key===currentScope?' active':''));b.setAttribute('aria-pressed',String(key===currentScope));parts.tabs.append(b);}
  }
  function renderDrafts(){
    const drafts=localDrafts();parts.drafts.replaceChildren();parts.drafts.hidden=!drafts.length;
    if(!drafts.length)return;
    const head=e('div','initiative-draft-head');head.append(e('h2','',t('Чернетки з цього браузера','Drafts from this browser')),e('p','muted',t('Ці пропозиції залишаються тільки на вашому пристрої. Перенесіть потрібні тексти на сервер; початкові чернетки не видаляються. Старі локальні голоси не переносяться.','These proposals remain on this device. Import any you want to the server; original drafts are not deleted. Old local votes are not carried over.')));
    parts.drafts.append(head);
    const grid=e('div','grid two');
    for(const row of drafts){const card=e('article','card initiative-draft'),h=e('h3','',row.title),body=e('p','initiative-body',row.body);card.append(e('span','badge gold',t('Локальна чернетка','Local draft')),h,body);
      const done=imported.has(draftKey(row));const b=button(done?t('Уже перенесено','Already imported'):t('Перенести на сервер','Import to server'),()=>openEditor(row), 'btn small');b.disabled=done||!available||!data?.can_participate;card.append(b);grid.append(card);
    }parts.drafts.append(grid);
  }
  function inputField(title,type,value,limit){
    const label=e('label','field');label.append(e('span','',title));const input=e(type,'search');input.value=value||'';input.required=true;
    if(limit)input.maxLength=limit;
    label.append(input);return [label,input];
  }
  function openEditor(legacy=null, row=null){
    if(!available||!(row?data?.is_admin:data?.can_participate)){status(t('Спочатку увійдіть і отримайте доступ.','Sign in and obtain access first.'),true);return}
    const existing=legacy||row||{}, key=legacy?draftKey(legacy):makeKey();
    parts.editor.replaceChildren();parts.editor.hidden=false;
    parts.editor.append(e('h2','',row?t('Редагування ініціативи','Edit initiative'):legacy?t('Перенесення чернетки','Import draft'):t('Нова ініціатива','New initiative')));
    const form=e('form','initiative-form');const [titleLabel,title]=inputField(t('Назва','Title'),'input',existing.title,160),[bodyLabel,body]=inputField(t('Опис','Description'),'textarea',existing.body,15000);
    title.minLength=3;body.minLength=10;body.rows=8;
    const catLabel=e('label','field',t('Напрямок','Category')),select=e('select','search');
    for(const tag of tags){const opt=e('option','',labelTag(tag));opt.value=tag;select.append(opt);}select.value=tags.includes(existing.tag)?existing.tag:'Інше';catLabel.append(select);
    form.append(titleLabel,catLabel,bodyLabel);
    let state;
    if(row){const sl=e('label','field',t('Статус','Status'));state=e('select','search');for(const s of ['pending','published','archived']){const opt=e('option','',statusLabel(s));opt.value=s;state.append(opt)}state.value=row.status;sl.append(state);form.append(sl);}
    const hints=e('p','note',row?t('Архів приховує ініціативу з публічного списку, але зберігає дані, голоси й коментарі.','Archiving hides an initiative from the public list while preserving data, votes and comments.'):t('Після надсилання пропозицію схвалює адміністратор. Вона стане публічною після схвалення.','An administrator reviews each submission. It becomes public after approval.'));
    const actions=e('div','initiative-actions');const submit=e('button','btn',row?t('Зберегти зміни','Save changes'):t('Надіслати на розгляд','Submit for review'));submit.type='submit';
    const dismiss=button(t('Скасувати','Cancel'),()=>{parts.editor.hidden=true;parts.editor.replaceChildren();});
    const msg=e('p','initiative-form-status');msg.setAttribute('role','status');
    actions.append(submit,dismiss);form.append(hints,actions,msg);parts.editor.append(form);
    form.onsubmit=async ev=>{ev.preventDefault();if(submit.disabled)return;
      const values={p_title:title.value.trim(),p_body:body.value.trim(),p_tag:select.value};
      if(values.p_title.length<3||values.p_body.length<10){msg.textContent=t('Додайте назву та опис.','Add a title and description.');return;}
      submit.disabled=true;dismiss.disabled=true;
      try{
        if(row)await rpc('orynin_initiative_moderate',{p_id:row.id,...values,p_status:state.value});
        else await rpc('orynin_initiative_submit',{...values,p_client_key:key});
        if(legacy)imported.add(key);
        parts.editor.hidden=true;parts.editor.replaceChildren();
        await refresh(row?(state.value==='published'?'public':'moderation'):'mine',0);
        status(row?t('Зміни збережено.','Changes saved.'):t('Пропозиція збережена на сервері та очікує схвалення.','Your proposal was saved on the server and is awaiting approval.'));
      }catch{msg.textContent=t('Не вдалося зберегти. Ваш текст залишився тут. Спробуйте ще раз.','Could not save. Your text is still here. Try again.');}
      finally{submit.disabled=false;dismiss.disabled=false;}
    };
    parts.editor.scrollIntoView({behavior:'smooth',block:'start'});title.focus({preventScroll:true});
  }
  async function vote(row,b,count){
    b.disabled=true;
    try{
      const support=!row.voted;
      const total=await rpc('orynin_initiative_vote',{p_id:row.id,p_support:support});row.voted=support;row.votes=total;
      count.textContent=t('Голосів: ','Votes: ')+String(total);b.textContent=support?t('✓ Підтримано','✓ Supported'):t('♡ Підтримати','♡ Support');b.setAttribute('aria-pressed',String(support));
    }catch{status(t('Голос не збережено. Перевірте доступ і з’єднання.','Vote not saved. Check your access and connection.'),true);}
    finally{b.disabled=false}
  }
  async function discussion(row,box,offset=0){
    if(!box.isConnected)return;
    const busy=e('p','muted',t('Завантаження…','Loading…'));box.replaceChildren(busy);
    try{
      const rows=await rpc('orynin_initiative_comments',{p_id:row.id,p_offset:offset});if(!box.isConnected)return;
      box.replaceChildren(e('h3','',t('Обговорення','Discussion')));
      if(!rows.length)box.append(e('p','muted',t('Коментарів ще немає.','No comments yet.')));
      for(const c of rows.slice(0,PAGE)){
        const item=e('article','comment initiative-comment');const h=e('div','meta');h.append(e('strong','',c.author||t('Учасник спільноти','Community member')),e('time','',date(c.created_at)));if(c.hidden)h.append(e('span','badge gold',t('Приховано','Hidden')));
        item.append(h,e('p','initiative-body',c.body));
        if(data.is_admin){const b=button(c.hidden?t('Відновити','Restore'):t('Приховати','Hide'),async()=>{b.disabled=true;try{await rpc('orynin_initiative_hide_comment',{p_id:c.id,p_hidden:!c.hidden});await discussion(row,box,offset)}catch{status(t('Не вдалося змінити коментар.','Could not moderate comment.'),true);b.disabled=false}});item.append(b)}
        box.append(item);
      }
      const nav=e('div','initiative-actions');
      if(offset>0)nav.append(button(t('Новіші','Newer'),()=>discussion(row,box,Math.max(0,offset-PAGE))));
      if(rows.length>PAGE)nav.append(button(t('Старіші','Older'),()=>discussion(row,box,offset+PAGE)));
      nav.append(button(t('Оновити коментарі','Refresh comments'),()=>discussion(row,box,offset)));box.append(nav);
      if(row.status==='published'&&data.can_participate){
        const form=e('form','initiative-comment-form');const [label,input]=inputField(t('Ваш коментар','Your comment'),'textarea','',2000);input.rows=3;
        const submit=e('button','btn small',t('Надіслати','Send'));submit.type='submit';const note=e('p','note');note.setAttribute('role','status');form.append(label,submit,note);
        form.onsubmit=async ev=>{ev.preventDefault();const body=input.value.trim();if(!body||submit.disabled)return;submit.disabled=true;
          try{await rpc('orynin_initiative_comment',{p_id:row.id,p_body:body});await discussion(row,box,0)}catch{note.textContent=t('Не надіслано. Текст збережено у полі.','Not sent. Your text remains in the field.');submit.disabled=false}
        };box.append(form);
      }else if(row.status==='published'){box.append(link(t('Увійти для коментування','Sign in to comment'),accountURL))}
    }catch{if(box.isConnected)box.replaceChildren(e('p','muted',t('Не вдалося завантажити коментарі.','Could not load comments.')),button(t('Спробувати ще раз','Try again'),()=>discussion(row,box,offset)))}
  }
  function renderItems(){
    parts.items.replaceChildren();parts.pager.replaceChildren();
    const list=data?.items||[];
    if(!list.length){parts.items.append(e('p','empty',currentScope==='public'?t('Поки немає опублікованих ініціатив.','No published initiatives yet.'):t('Записів поки немає.','No entries yet.')));}
    for(const row of list.slice(0,PAGE)){
      const card=e('article','card initiative-card'),meta=e('div','meta');meta.append(e('span','badge',labelTag(row.tag)),e('time','',date(row.created_at)));if(row.status!=='published'||currentScope!=='public')meta.append(e('span','badge gold',statusLabel(row.status)));
      const original=starter.find(x=>x[1]===row.title&&x[2]===row.body);
      const tr=value=>original?(window.OryninI18n?.translate(value)||value):value;
      const heading=e('h3','initiative-title',tr(row.title)),body=e('p','initiative-body',tr(row.body)),actions=e('div','initiative-actions'),count=e('strong','initiative-count',t('Голосів: ','Votes: ')+String(row.votes));
      card.append(meta,heading,body);
      if(row.status==='published'){
        const b=button(row.voted?t('✓ Підтримано','✓ Supported'):t('♡ Підтримати','♡ Support'),()=>vote(row,b,count),row.voted?'btn secondary small':'btn small');b.disabled=!data.can_participate;b.setAttribute('aria-pressed',String(row.voted));actions.append(b,count);
      }
      if(row.status==='published'||data.is_admin){
        const box=e('div','initiative-discussion');box.hidden=true;
        const b=button(t('Коментарі','Comments')+' · '+row.comments,()=>{box.hidden=!box.hidden;b.setAttribute('aria-expanded',String(!box.hidden));if(!box.hidden){expanded=row.id;discussion(row,box)}else expanded=null});b.setAttribute('aria-expanded','false');actions.append(b);
        card.append(actions,box);
        if(expanded===row.id){box.hidden=false;b.setAttribute('aria-expanded','true');discussion(row,box)}
      }else card.append(actions);
      if(data.is_admin){actions.append(button(t('Редагувати / статус','Edit / status'),()=>openEditor(null,row)));
        if(row.status==='pending')actions.append(button(t('Схвалити','Approve'),async ev=>{const b=ev.currentTarget;b.disabled=true;try{await rpc('orynin_initiative_moderate',{p_id:row.id,p_title:row.title,p_body:row.body,p_tag:row.tag,p_status:'published'});await refresh('public',0);status(t('Ініціатива опублікована.','Initiative published.'));}catch{b.disabled=false;status(t('Схвалення не вдалося.','Approval failed.'),true)}},'btn small'));
      }
      parts.items.append(card);
    }
    if(offset>0)parts.pager.append(button(t('Попередня сторінка','Previous page'),()=>refresh(currentScope,Math.max(0,offset-PAGE))));
    if(list.length>PAGE)parts.pager.append(button(t('Наступна сторінка','Next page'),()=>refresh(currentScope,offset+PAGE)));
  }
  async function refresh(scope=currentScope,start=0){
    if(!hasRoot())return;const token=++epoch;
    currentScope=scope;offset=start;status(t('Завантаження…','Loading…'));
    try{
      await init();const response=await rpc('orynin_initiatives_list',{p_offset:start,p_scope:scope});
      if(!hasRoot()||epoch!==token)return;
      if(!response||!Array.isArray(response.items))throw Error('response');
      data=response;available=true;
      // Keep imported IDs private to the current session; server deduplicates by author + client key.
      if(scope==='mine')for(const row of data.items)if(row.client_key?.startsWith('legacy:'))imported.add(row.client_key);
      accountBar();renderDrafts();renderItems();status();
    }catch{
      if(!hasRoot()||epoch!==token)return;
      if(scope!=='public'){return refresh('public',0)}
      data=null;available=false;accountBar();renderDrafts();renderFallback();parts.pager.replaceChildren();status(t('Немає з’єднання зі спільною базою ініціатив.','Unable to connect to the shared initiatives database.'),true);
    }
  }
  function mount(){
    const next=document.getElementById('shared-initiatives');if(!next||next===root)return;
    root=next;currentScope='public';offset=0;expanded=null;data=null;available=false;build();renderDrafts();refresh('public',0);
  }
  window.OryninInitiatives={mount,getClient:async()=>{await init();return client;}};mount();
})();
