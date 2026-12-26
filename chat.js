(() => {
  'use strict';
  const EN = {
    brand:'My Orynin',region:'PODILLIA · UKRAINE',back:'← Community',villages:'Our villages',history:'History',pilot:'Pilot launch',
    heading:'Community chat',intro:'Connect with residents of all 17 villages, wherever you are. Messages are stored on our shared server.',
    loading:'Connecting to the server…',login:'Sign in',signup:'Register',loginHeading:'Sign in to the community',signupHeading:'Create an account',
    authDescription:'This is a separate website account, not your GitHub or Supabase password.',email:'Email',password:'Password',
    signupHint:'At least 12 characters. Confirm your email address, then create your profile.',
    pilotAuth:'Email registration is limited during this pilot. If you do not receive a message, ask the site administrator for an invitation.',
    profileHeading:'Create your profile',profileDescription:'Your display name is visible to approved members. Your email address is not shown in the chat.',
    displayName:'Display name',requestAccess:'Request access',logout:'Sign out',pendingHeading:'Request received',
    pendingDesc:'Once an administrator approves your request, you can read and send messages.',check:'Check status',suspendedHeading:'Access suspended',
    suspendedDesc:'Please contact the site administrator.',sharedRoom:'General room',yourMessage:'Your message',messagePlaceholder:'Write a message…',
    refresh:'Refresh',send:'Send',unavailableHeading:'Connection unavailable',unavailableDesc:'Could not connect to the server. Please reload the page.',
    retry:'Try again',rulesHeading:'Community guidelines',rule1:'Treat others with respect.',
    rule2:'Do not share passwords, addresses, phone numbers or other private information.',
    rule3:'The administrator may hide messages and suspend access.',
    scope:'Pilot chat: messages are shared by approved members. This is not private messaging. The latest 100 messages are displayed.',
    discussions:'← Topic discussions',foot:'Independent community project · not an official municipal website',
    authFailed:'Unable to sign in. Check your email and password, confirm your email address, or ask the site administrator.',
    signupFailed:'Registration could not be completed. The pilot email service is restricted. Please contact the site administrator.',
    confirmEmail:'If the address is eligible, check your email for the confirmation link, then sign in.',
    passwordLength:'Choose a password of at least 12 characters.',profileFailed:'Profile could not be saved. Please try again.',
    profileLoadFailed:'Could not check your membership. Try again.',accessLost:'Your access may have changed. Checking membership…',
    emptyMessages:'No messages yet. Start the conversation!',member:'Member',me:'You',unknownAuthor:'Community member',
    lastUpdated:'Updated at',refreshFailed:'Could not refresh messages. Try Refresh again.',sending:'Sending…',
    sendFailed:'Could not send the message. Your text is still here. Check your connection and membership, then try again.',
    signoutFailed:'Could not sign out completely. Try again.',invalidName:'Enter a display name between 2 and 80 characters.',
    accountAs:'Signed in as',emailConfirmed:'Email confirmed. You may sign in.',authExpired:'The email confirmation link may be invalid or expired. Sign in or contact the administrator.',
    selectError:'Unable to connect to the account service.'
  };
  const UK = {
    signupHeading:'Створіть обліковий запис',messagePlaceholder:'Напишіть повідомлення…',
    authFailed:'Не вдалося увійти. Перевірте пошту, пароль і підтвердження пошти або зверніться до адміністратора.',
    signupFailed:'Не вдалося завершити реєстрацію. Поштова служба пілотного проєкту має обмеження. Зверніться до адміністратора.',
    confirmEmail:'Якщо реєстрація дозволена для вашої адреси, перевірте лист із підтвердженням, а потім увійдіть.',
    passwordLength:'Виберіть пароль щонайменше з 12 символів.',profileFailed:'Не вдалося зберегти профіль. Спробуйте ще раз.',
    profileLoadFailed:'Не вдалося перевірити статус учасника. Спробуйте ще раз.',accessLost:'Можливо, ваш доступ змінився. Перевіряємо статус…',
    emptyMessages:'Повідомлень ще немає. Почніть розмову!',member:'Учасник',me:'Ви',unknownAuthor:'Учасник спільноти',
    lastUpdated:'Оновлено о',refreshFailed:'Не вдалося оновити повідомлення. Спробуйте натиснути «Оновити».',sending:'Надсилаємо…',
    sendFailed:'Не вдалося надіслати повідомлення. Текст залишився у полі вводу. Перевірте з’єднання та статус учасника.',
    signoutFailed:'Не вдалося повністю вийти. Спробуйте ще раз.',invalidName:'Ім’я має містити від 2 до 80 символів.',
    accountAs:'Ви увійшли як',emailConfirmed:'Пошту підтверджено. Можна увійти.',authExpired:'Посилання підтвердження могло застаріти. Увійдіть або зверніться до адміністратора.',
    selectError:'Не вдалося підключитися до сервісу облікових записів.'
  };
  const $ = id => document.getElementById(id);
  document.querySelectorAll('[data-t]').forEach(el => {
    if (!Object.hasOwn(UK, el.dataset.t)) UK[el.dataset.t] = el.textContent;
  });
  let stored = '';
  try { stored = localStorage.getItem('orynin-language') || ''; } catch {}
  const req = new URLSearchParams(location.search).get('lang');
  const lang = ['uk','en'].includes(req) ? req : stored === 'en' ? 'en' : 'uk';
  const t = k => (lang === 'en' ? EN[k] : UK[k]) || UK[k] || EN[k] || k;
  const localize = () => {
    document.documentElement.lang = lang;
    try { localStorage.setItem('orynin-language', lang); } catch {}
    document.title = t('heading')+' — '+t('brand');
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent=t(el.dataset.t); });
    document.querySelectorAll('[data-placeholder]').forEach(el => { el.placeholder=t(el.dataset.placeholder); });
    document.querySelectorAll('[data-local]').forEach(el => {
      const url=new URL(el.getAttribute('href'),location.href);
      url.searchParams.set('lang',lang);
      el.href=url.href;
    });
    document.querySelectorAll('[data-lang]').forEach(el => {
      el.setAttribute('aria-pressed',String(el.dataset.lang===lang));
      el.addEventListener('click',()=>{
        if(el.dataset.lang===lang)return;
        try { localStorage.setItem('orynin-language',el.dataset.lang); } catch {}
        const url=new URL(location.href);
        url.searchParams.set('lang',el.dataset.lang);
        location.assign(url.href);
      });
    });
  };
  localize();
  const panels=['loading','auth','profile','pending','suspended','chat','unavailable'];
  let currentPanel='loading', mode='login', client, account=null, profile=null, version=0, refreshBusy=false, lastRender='', pollTimer=null;
  const show = panel => { currentPanel=panel; panels.forEach(p=>{$(p).hidden=p!==panel;}); };
  const notice = (key='',error=false) => { $('notice').textContent=key?t(key):'';$('notice').classList.toggle('error',error); };
  const busy = (button,value) => { button.disabled=value; button.setAttribute('aria-busy',String(value)); };
  const authErrorFromUrl=new URLSearchParams(location.hash.slice(1)).has('error')||new URLSearchParams(location.search).has('error');
  function setMode(next){
    mode=next;const signup=next==='signup';
    $('mode-login').classList.toggle('active',!signup);$('mode-signup').classList.toggle('active',signup);
    $('mode-login').setAttribute('aria-pressed',String(!signup));$('mode-signup').setAttribute('aria-pressed',String(signup));
    $('auth-heading').textContent=t(signup?'signupHeading':'loginHeading');
    $('auth-submit').textContent=t(signup?'signup':'login');
    $('password').autocomplete=signup?'new-password':'current-password';
    $('password').minLength=signup?12:1;
    $('signup-hint').hidden=!signup;
    notice();
  }
  $('mode-login').onclick=()=>setMode('login');
  $('mode-signup').onclick=()=>setMode('signup');
  $('retry').onclick=()=>location.reload();
  function clearChat(){
    profile=null;lastRender='';$('messages').replaceChildren();$('message-status').textContent='';
    $('message').value='';$('count').textContent='0 / 2000';
    if(pollTimer){clearInterval(pollTimer);pollTimer=null;}
  }
  function startPoll(){
    if(pollTimer)return;
    pollTimer=setInterval(()=>{if(!document.hidden && currentPanel==='chat')refresh(true);},10000);
  }
  async function syncSession(session,force=false){
    const next=session?.user||null;
    if(!force && next?.id===account?.id && currentPanel!=='loading' && currentPanel!=='unavailable')return;
    const v=++version;account=next;clearChat();notice();
    if(!next){show('auth');return;}
    show('loading');
    await checkProfile(v);
  }
  async function checkProfile(v=version){
    if(!account)return;
    let result;
    try{
      result=await client.from('orynin_profiles').select('id,display_name,membership').eq('id',account.id).maybeSingle();
    }catch{result={error:true};}
    if(v!==version)return;
    if(result.error){clearChat();show('unavailable');notice('profileLoadFailed',true);return;}
    profile=result.data;
    if(!profile){show('profile');return;}
    if(profile.membership==='pending'){clearChat();profile=result.data;show('pending');return;}
    if(profile.membership!=='approved'){clearChat();profile=result.data;show('suspended');return;}
    $('signed-in').textContent=t('accountAs')+' '+profile.display_name;
    const wasChat=currentPanel==='chat';show('chat');startPoll();
    if(!wasChat)await refresh(false);
  }
  function renderMessages(rows){
    const sig=JSON.stringify(rows.map(r=>[r.id,r.author?.display_name,r.body,r.created_at]));
    if(sig===lastRender)return;lastRender=sig;
    const target=$('messages');
    const near=target.scrollHeight-target.scrollTop-target.clientHeight<80;
    const top=target.scrollTop;
    const fragment=document.createDocumentFragment();
    if(!rows.length){
      const p=document.createElement('p');p.className='empty';p.textContent=t('emptyMessages');fragment.append(p);
    }
    for(const r of [...rows].reverse()){
      const own=r.author_id===account?.id;
      const item=document.createElement('article');item.className='message'+(own?' mine':'');
      const header=document.createElement('div');header.className='msg-head';
      const author=document.createElement('strong');author.textContent=own?t('me'):(r.author?.display_name||t('unknownAuthor'));
      const time=document.createElement('time');time.dateTime=r.created_at;
      const date=new Date(r.created_at);time.textContent=Number.isNaN(date.getTime())?'':date.toLocaleString(lang==='uk'?'uk-UA':'en-CA',{dateStyle:'short',timeStyle:'short'});
      header.append(author,time);
      const body=document.createElement('p');body.className='msg-body';body.textContent=r.body;
      item.append(header,body);fragment.append(item);
    }
    target.replaceChildren(fragment);target.scrollTop=near?target.scrollHeight:top;
  }
  async function refresh(checkMembership=true){
    if(refreshBusy || !account || currentPanel!=='chat')return;
    refreshBusy=true;const v=version;busy($('refresh-messages'),true);
    try{
      if(checkMembership){
        const membership=await client.from('orynin_profiles').select('id,display_name,membership').eq('id',account.id).maybeSingle();
        if(v!==version)return;
        if(membership.error)throw Error('profile');
        if(membership.data?.membership!=='approved'){clearChat();show(membership.data?.membership==='pending'?'pending':membership.data?'suspended':'profile');return;}
        profile=membership.data;$('signed-in').textContent=t('accountAs')+' '+profile.display_name;
      }
      const r=await client.from('orynin_messages').select('id,author_id,body,created_at,author:orynin_profiles(display_name)').order('created_at',{ascending:false}).order('id',{ascending:false}).limit(100);
      if(v!==version || currentPanel!=='chat')return;
      if(r.error)throw Error('messages');
      renderMessages(r.data||[]);
      $('message-status').textContent=t('lastUpdated')+' '+new Date().toLocaleTimeString(lang==='uk'?'uk-UA':'en-CA',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    }catch{if(v===version && currentPanel==='chat')$('message-status').textContent=t('refreshFailed');}
    finally{refreshBusy=false;busy($('refresh-messages'),false);}
  }
  $('auth-form').addEventListener('submit',async ev=>{
    ev.preventDefault();if(!client)return;
    const email=$('email').value.trim(), password=$('password').value, signup=mode==='signup';
    if(signup && password.length<12){notice('passwordLength',true);return;}
    busy($('auth-submit'),true);busy($('mode-login'),true);busy($('mode-signup'),true);notice();
    try{
      const redirect=new URL('chat.html',location.href);redirect.search='';redirect.hash='';
      const r=signup?await client.auth.signUp({email,password,options:{emailRedirectTo:redirect.href}}):await client.auth.signInWithPassword({email,password});
      $('password').value='';
      if(r.error){notice(signup?'signupFailed':'authFailed',true);return;}
      if(r.data?.session){await syncSession(r.data.session);}
      else if(signup){setMode('login');notice('confirmEmail');}
      else notice('authFailed',true);
    }catch{notice(signup?'signupFailed':'selectError',true);}
    finally{$('password').value='';busy($('auth-submit'),false);busy($('mode-login'),false);busy($('mode-signup'),false);}
  });
  $('profile-form').addEventListener('submit',async ev=>{
    ev.preventDefault();const name=$('display-name').value.trim();
    if(name.length<2||name.length>80){notice('invalidName',true);return;}
    if(!account)return;const v=version;busy($('profile-submit'),true);notice();
    try{
      const r=await client.from('orynin_profiles').insert({id:account.id,display_name:name});
      if(v!==version)return;
      if(r.error && r.error.code!=='23505'){notice('profileFailed',true);return;}
      await checkProfile(v);
    }catch{if(v===version)notice('profileFailed',true);}
    finally{busy($('profile-submit'),false);}
  });
  async function verifyMembership(button){
    if(!account)return;busy(button,true);notice();await checkProfile(version);busy(button,false);
  }
  $('check-membership').onclick=()=>verifyMembership($('check-membership'));
  $('check-suspended').onclick=()=>verifyMembership($('check-suspended'));
  document.querySelectorAll('.logout').forEach(button=>{button.onclick=async()=>{
    busy(button,true);notice();
    try{
      const r=await client.auth.signOut({scope:'local'});
      if(r.error){notice('signoutFailed',true);return;}
      await syncSession(null);
    }catch{notice('signoutFailed',true);}
    finally{busy(button,false);}
  };});
  $('message').addEventListener('input',()=>{$('count').textContent=$('message').value.length+' / 2000';});
  $('refresh-messages').onclick=()=>refresh(true);
  $('message-form').addEventListener('submit',async ev=>{
    ev.preventDefault();
    const value=$('message').value.trim();
    if(!value||value.length>2000||!account||currentPanel!=='chat')return;
    const v=version;busy($('send'),true);$('send').textContent=t('sending');notice();
    try{
      const r=await client.from('orynin_messages').insert({author_id:account.id,body:value});
      if(v!==version)return;
      if(r.error){notice('sendFailed',true);return;}
      $('message').value='';$('count').textContent='0 / 2000';
      await refresh(true);$('messages').scrollTop=$('messages').scrollHeight;
    }catch{if(v===version)notice('sendFailed',true);}
    finally{busy($('send'),false);$('send').textContent=t('send');}
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && currentPanel==='chat')refresh(true);});
  async function initialize(){
    try{
      const c=window.ORYNIN_CHAT_CONFIG;
      if(!window.supabase?.createClient||!c||!c.publishableKey.startsWith('sb_publishable_'))throw Error('configuration');
      client=window.supabase.createClient(c.url,c.publishableKey,{auth:{storageKey:'orynin-community-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
      const r=await client.auth.getSession();
      if(r.error && !authErrorFromUrl)throw Error('session');
      await syncSession(r.data?.session||null,true);
      if(authErrorFromUrl && !account)notice('authExpired',true);
      client.auth.onAuthStateChange((event,session)=>{
        if(event==='TOKEN_REFRESHED'||event==='INITIAL_SESSION')return;
        setTimeout(()=>syncSession(session),0);
      });
    }catch{show('unavailable');notice('selectError',true);}
  }
  initialize();
})();
