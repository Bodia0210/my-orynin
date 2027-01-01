/* Public directory of the 17 villages; no user data leaves the browser. */
(() => {
  'use strict';
  const villages = [
    ['orynin','Оринін','Orynin','UA68020210010022399'],
    ['adamivka','Адамівка','Adamivka','UA68020210020043243'],
    ['dobrovillia','Добровілля','Dobrovillia','UA68020210030093868'],
    ['zalissia-pershe','Залісся Перше','Zalissia Pershe','UA68020210040091917'],
    ['kadyivtsi','Кадиївці','Kadyivtsi','UA68020210050045457'],
    ['kizia','Кізя','Kizia','UA68020210060031616'],
    ['niverka','Ніверка','Niverka','UA68020210070065718'],
    ['novovolodymyrivka','Нововолодимирівка','Novovolodymyrivka','UA68020210080010782'],
    ['paraivka','Параївка','Paraivka','UA68020210090038086'],
    ['pidpylippia','Підпилип’я','Pidpylippia','UA68020210100084129'],
    ['podoliany','Подоляни','Podoliany','UA68020210110055356'],
    ['pryvorottia','Привороття','Pryvorottia','UA68020210120018537'],
    ['ripyntsi','Ріпинці','Ripyntsi','UA68020210130068803'],
    ['surzha','Суржа','Surzha','UA68020210140072289'],
    ['teklivka','Теклівка','Teklivka','UA68020210150085582'],
    ['chornokozyntsi','Чорнокозинці','Chornokozyntsi','UA68020210160016877'],
    ['shustivtsi','Шустівці','Shustivtsi','UA68020210170094427']
  ].map(([id,uk,en,code])=>({id,uk,en,code}));
  const byId = id => villages.find(v=>v.id===id);
  const lang=()=>document.documentElement.lang==='en'?'en':'uk';
  const t=(uk,en)=>lang()==='en'?en:uk;
  const name=v=>v[lang()];
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const source='https://decentralization.gov.ua/newgromada/4777';
  const source2=source+'?page=2';
  const council='https://orynynska-gromada.gov.ua/';
  const news=council+'news/';
  const contacts=council+'feedback/';
  const elders=council+'starostinski-okrugi-08-57-08-19-01-2021/';
  const preference='orynin-favourite-village';
  const favourite=()=>{try{return byId(localStorage.getItem(preference));}catch{return undefined}};
  const selected=()=>byId(location.hash.slice(1).split('/')[1]);
  const url=v=>'#villages/'+v.id;
  const ext=(href,caption,cls='')=>'<a class="'+cls+'" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(caption)+' <span aria-hidden="true">↗</span></a>';
  const map=v=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent((v.id==='orynin'?'Оринин':v.uk)+', Кам’янець-Подільський район, Хмельницька область, Україна');
  const tile=v=>'<a class="village-tile'+(v.id===favourite()?.id?' is-favourite':'')+'" href="'+url(v)+'" data-village-name="'+esc(v.uk+' '+v.en)+'"><span>'+esc(name(v))+'</span>'+(v.id==='orynin'?'<small>'+t('Центр громади','Community centre')+'</small>':'')+'<span class="village-arrow" aria-hidden="true">›</span></a>';
  const officialLinks=()=>'<div class="daily-links">'+ext(news,t('Офіційні новини','Official news'))+ext(contacts,t('Контакти ради','Council contacts'))+ext(elders,t('Старостинські округи','Village districts'))+'</div>';
  function homePanel(){
    const f=favourite();
    return '<aside class="community-hub home-village-directory" data-no-translate aria-labelledby="community-hub-title"><div class="hub-head"><div><h2 id="community-hub-title">'+t('Наша громада','Our community')+'</h2>'+(f?'<p class="hub-favourite"><a href="'+url(f)+'">'+t('Моє село: ','My village: ')+esc(name(f))+' →</a></p>':'<p>'+t('Знайдіть своє село','Find your village')+'</p>')+'</div><button type="button" class="btn secondary home-village-toggle" aria-expanded="false" aria-controls="home-village-body">'+t('Показати всі 17 сіл','Show all 17 villages')+'</button></div><div class="home-village-body" id="home-village-body">'+
      '<nav class="village-grid compact" aria-label="'+t('Села громади','Community villages')+'">'+villages.map(tile).join('')+'</nav><div class="hub-actions"><a class="btn secondary small" href="#villages">'+t('Усі 17 сіл →','All 17 villages →')+'</a><button type="button" class="btn secondary small" data-village-share="home">'+t('Поділитися','Share')+'</button></div><p class="hub-help" id="village-share-status" role="status"></p></div></aside>';
  }
  function dailyPanel(){
    return '<section class="daily-panel" data-no-translate aria-label="'+t('Щодня корисне','Daily essentials')+'"><div class="daily-main"><h3>'+t('Корисно сьогодні','Useful today')+'</h3>'+officialLinks()+'</div><div class="daily-chat"><a class="btn" href="chat.html?lang='+lang()+'">'+t('Загальний чат громади →','Community chat →')+'</a></div></section>';
  }
  function directory(){
    return '<div class="wrap page" data-no-translate><div class="page-head"><div><h1>'+t('Наша громада','Our community')+'</h1><p>'+t('17 сіл Кам’янець-Подільського району. Знайдіть своє село та поділіться його сторінкою.','17 villages in Kamianets-Podilskyi district. Find your village and share its page.')+'</p></div><button class="btn secondary" data-village-share="directory">'+t('Поділитися громадою','Share the community')+'</button></div><div class="village-search-row"><label for="village-search">'+t('Пошук села','Find a village')+'</label><input class="search" type="search" id="village-search" placeholder="'+t('Назва українською або англійською…','Name in Ukrainian or English…')+'" autocomplete="off"></div><div class="village-grid directory">'+villages.map(tile).join('')+'</div><p id="village-empty" class="empty" hidden>'+t('Село не знайдено.','No villages match.')+'</p><p class="hub-help" id="village-share-status" role="status"></p><div class="community-source">'+t('Склад громади: ','Community directory: ')+ext(source,t('державний портал «Децентралізація»','Decentralization portal'))+' · '+ext(source2,t('решта населених пунктів','remaining villages'))+'</div>'+dailyPanel()+'</div>';
  }
  function villagePage(v){
    const f=favourite()?.id===v.id;
    return '<div class="wrap page" data-no-translate><a class="village-back" href="#villages">'+t('← Усі села громади','← All villages')+'</a><div class="village-heading"><div><h1>'+esc(name(v))+'</h1><p>'+t('Оринінська громада · Кам’янець-Подільський район','Orynin community · Kamianets-Podilskyi district')+'</p>'+(v.id==='orynin'?'<p class="hub-help">'+t('Адміністративний центр. У державному реєстрі — Оринин.','Administrative centre. Official registry spelling: Оринин (Orynyn).')+'</p>':'')+'</div><div class="hub-actions"><button class="btn secondary" data-village-favourite="'+v.id+'" aria-pressed="'+f+'">'+(f?t('✓ Моє село','✓ My village'):t('Зберегти як моє село','Save as my village'))+'</button><button class="btn" data-village-share="'+v.id+'">'+t('Поділитися','Share')+'</button></div></div><p class="hub-help" id="village-share-status" role="status"></p>'+
      '<section class="village-practical"><h2>'+t('Корисні посилання','Useful links')+'</h2><div class="village-link-grid">'+ext(map(v),t('Село на Google Maps','Village on Google Maps'),'village-action')+ext(news,t('Новини громади','Community news'),'village-action')+ext(contacts,t('Контакти сільської ради','Council contacts'),'village-action')+ext(elders,t('Інформація про старост','Village representatives'),'village-action')+'</div></section>'+
      '<section class="village-practical"><h2>'+t('Спільнота та можливості','Community and opportunities')+'</h2><div class="village-link-grid"><a class="village-action" href="chat.html?lang='+lang()+'">'+t('Спільний чат усіх сіл','Shared chat for all villages')+' →</a><a class="village-action" href="#market">'+t('Місцевий ринок','Local marketplace')+' →</a><a class="village-action" href="#rides/village/'+v.id+'">'+t('Попутник — поїздки через село','Ride share — trips through the village')+' →</a><a class="village-action" href="#education">'+t('Навчання та розвиток','Learning and development')+' →</a><a class="village-action" href="#projects">'+t('Громадські ініціативи (демо)','Community initiatives (demo)')+' →</a></div></section>'+
      '<section class="card village-contribute"><h2>'+t('Історія та фотографії села','Village history and photographs')+'</h2>'+(v.id==='orynin'?'<p>'+t('Історична мапа й бібліотека вже доступні.','The historic map and library are available.')+'</p><div class="hub-actions"><a class="btn" href="#history">'+t('Історична мапа','Historic map')+'</a><a class="btn secondary" href="library.html?lang='+lang()+'">'+t('Бібліотека','Library')+'</a></div>':'<p>'+t('Цю сторінку наповнюватимемо разом із мешканцями. Якщо маєте старі фотографії, документи чи місцеві історії, повідомте про це в загальному чаті та вкажіть назву села.','We will build this page with residents. If you have old photographs, documents or local stories, tell us in the shared chat and name your village.')+'</p><a class="btn" href="chat.html?lang='+lang()+'">'+t('Розповісти про своє село','Tell us about your village')+' →</a>')+'</section>'+
      '<div class="community-source">'+t('Код КАТОТТГ: ','Official settlement code: ')+esc(v.code)+' · '+ext(source,t('Джерело','Source'))+' · '+ext(source2,t('Повний перелік (продовження)','Directory (continued)'))+'</div></div>';
  }
  function render(){const v=selected();return v?villagePage(v):directory();}
  let homeOffsetsBound=false;
  function syncHeaderOffset(){
    const header=document.querySelector('.topbar');
    if(!header)return;
    const top=Math.ceil(header.getBoundingClientRect().height+14);
    document.documentElement.style.setProperty('--home-sticky-top',top+'px');
    const layout=document.querySelector('.home-layout');
    if(layout){
      const padding=parseFloat(getComputedStyle(layout).paddingTop)||0;
      const start=Math.max(top,Math.ceil(layout.getBoundingClientRect().top+window.scrollY+padding));
      document.documentElement.style.setProperty('--home-start-top',start+'px');
    }
  }
  function mountHomeDirectory(){
    const directory=document.querySelector('.home-village-directory');
    if(!directory)return;
    const toggle=directory.querySelector('.home-village-toggle');
    toggle.addEventListener('click',()=>{
      const open=directory.classList.toggle('is-expanded');
      toggle.setAttribute('aria-expanded',String(open));
      toggle.textContent=open?t('Згорнути список сіл','Collapse village list'):t('Показати всі 17 сіл','Show all 17 villages');
    });
    syncHeaderOffset();
    if(!homeOffsetsBound){
      homeOffsetsBound=true;
      const header=document.querySelector('.topbar');
      if(header&&'ResizeObserver' in window)new ResizeObserver(syncHeaderOffset).observe(header);
      window.addEventListener('resize',syncHeaderOffset,{passive:true});
    }
  }
  function mount(){
    mountHomeDirectory();
    const input=document.getElementById('village-search');
    if(!input)return;
    const normalize=s=>s.normalize('NFKC').toLocaleLowerCase().replace(/[’'ʼ\-\s]/g,'');
    input.addEventListener('input',()=>{
      const q=normalize(input.value.trim());let count=0;
      document.querySelectorAll('.village-tile').forEach(el=>{
        el.hidden=!normalize(el.dataset.villageName).includes(q);
        if(!el.hidden)count++;
      });
      document.getElementById('village-empty').hidden=count!==0;
    });
  }
  function shareUrl(id){
    const u=new URL('index.html',location.href);u.searchParams.set('lang',lang());
    u.hash=id==='home'?'home':id==='directory'?'villages':'villages/'+id;
    return u.href;
  }
  function status(message){const el=document.getElementById('village-share-status');if(el)el.textContent=message;}
  async function share(id){
    const v=byId(id), link=shareUrl(id), title=v?name(v):t('Мій Оринін — наша громада','My Orynin — Our community');
    if(navigator.share){try{await navigator.share({title,url:link});return;}catch(err){if(err?.name==='AbortError')return;}}
    try{await navigator.clipboard.writeText(link);status(t('Посилання скопійовано!','Link copied!'));}
    catch{const el=document.getElementById('village-share-status');if(el){el.textContent=t('Скопіюйте посилання: ','Copy the link: ');const input=document.createElement('input');input.className='search';input.readOnly=true;input.value=link;input.setAttribute('aria-label',t('Посилання','Link'));el.append(input);input.focus();input.select();}}
  }
  document.addEventListener('click',ev=>{
    const shareButton=ev.target.closest('[data-village-share]');
    if(shareButton){const id=shareButton.dataset.villageShare;if(id==='home'||id==='directory'||byId(id))share(id);return;}
    const button=ev.target.closest('[data-village-favourite]');
    if(!button)return;
    const id=button.dataset.villageFavourite;if(!byId(id))return;
    try {const was=favourite()?.id===id;if(was)localStorage.removeItem(preference);else localStorage.setItem(preference,id);
      button.setAttribute('aria-pressed',String(!was));button.textContent=was?t('Зберегти як моє село','Save as my village'):t('✓ Моє село','✓ My village');
      status(was?t('Вибір скинуто.','Preference cleared.'):t('Збережено лише в цьому браузері.','Saved only in this browser.'));
    }catch{status(t('Не вдалося зберегти вибір у браузері.','Could not save your preference in this browser.'));}
  });
  window.OryninVillages={homePanel,dailyPanel,render,mount,directory:()=>villages.map(({id,uk,en})=>({id,uk,en}))};
})();
