(() => {
'use strict';
const $=id=>document.getElementById(id);
const EN={
rankCategory:'Ranking category',rankAll:'Overall — all levels',rankEasy:'Easy (ages 6+)',rankMedium:'Medium (ages 10+)',rankHard:'Hard (ages 14+)',rankNote:'Both rankings show results for the selected level and period. Overall combines all levels. Ages are guidance, not restrictions.',
playJump:'Play',rankJump:'Rankings',difficulty:'Choose difficulty',easy:'Easy',medium:'Medium',hard:'Hard',easyAge:'Ages 6+ · beginners',mediumAge:'Ages 10+ · some experience',hardAge:'Ages 14+ · experienced',ageNote:'Ages are suggestions only. Choose any level; no date of birth is required.',easyHint:'Look for a constant increase.',mediumHint:'Look for two alternating increases.',hardHint:'Look at how the differences change.',representing:'Representing',sequence:'Number sequence',
brand:'My Orynin',home:'Home',chat:'Chat',title:'Game club',intro:'Play, exercise your mind and represent your village. 17 villages — one community.',account:'Your account',loading:'Loading…',signin:'Sign in with Google or email',retry:'Try again',represent:'My representation',nickname:'Name or nickname for rankings',village:'Village you represent',lock:'Your village is locked after your first awarded point.',consent:'I agree to share my game name, represented village and results with other registered members.',save:'Save participation',withdraw:'Hide participation',daily:'Daily puzzle',dailyIntro:'Find the next number. A correct answer earns 1 point for you and your village. Three attempts per day shared across all levels.',nextNumber:'Next number',answer:'Submit answer',rankings:'Rankings',period:'Period',day:'Today',week:'Week',month:'Month',year:'Year',all:'All time',refresh:'Refresh',players:'Player rankings',name:'Name',villageShort:'Village',points:'Points',games:'Games',empty:'No results yet.',top100:'Up to the top 100 players in the selected period.',villages:'Village rankings',playersShort:'Players',average:'Average',villageRule:'Points are the total of member results; the average helps compare villages of different sizes.',coming:'Coming next',comingList:'Chess · crosswords · puzzles',independent:'Independent community initiative',privacy:'Privacy',terms:'Rules',
signedOut:'Use your existing My Orynin account. No second registration is needed.',pending:'Open the community chat to complete or check your account before joining the club.',unavailable:'The game club is not available yet, or the connection has failed. Your existing account is unchanged.',selectVillage:'Choose a village',loggedIn:'Signed in as',joined:'Participation saved.',withdrawn:'Your name and points are hidden from the rankings, including your village contribution.',joinFirst:'Save your participation before playing.',solved:'You have already earned today’s point. Come back tomorrow!',attempts:'Attempts remaining:',exhausted:'No attempts remaining today. Come back tomorrow!',correct:'Correct! You and your village earned 1 point.',incorrect:'Not quite. Try again if attempts remain.',expired:'A new day has started. Please solve the new puzzle.',failed:'The request failed. Please try again.',rankError:'Rankings could not be refreshed. Please try again.',rankingLoading:'Loading rankings…',myRank:'Your place:',noRank:'No scored result in this period yet.',kyivDay:'Game day (Kyiv time):',confirmWithdraw:'Hide your name, score and contribution to the village ranking? You can join again later.'
};
const UK={playJump:'До гри',rankJump:'Рейтинги',difficulty:'Оберіть складність',easy:'Легкий',medium:'Середній',hard:'Складний',easyHint:'Знайдіть однакову різницю між числами.',mediumHint:'Знайдіть дві різниці, які чергуються.',hardHint:'З’ясуйте, як змінюється різниця між числами.',representing:'Представляєте',sequence:'Послідовність чисел',signedOut:'Використайте наявний обліковий запис «Мій Оринін». Повторна реєстрація не потрібна.',pending:'Відкрийте чат громади, щоб завершити або перевірити свій обліковий запис перед участю в клубі.',unavailable:'Ігровий клуб ще недоступний або немає з’єднання. Ваш обліковий запис не змінено.',selectVillage:'Оберіть село',loggedIn:'Ви увійшли як',joined:'Участь збережено.',withdrawn:'Ваше ім’я, бали та внесок у рейтинг села приховано.',joinFirst:'Спочатку збережіть свою участь у клубі.',solved:'Сьогоднішній бал вже зароблено. Повертайтеся завтра!',attempts:'Залишилося спроб:',exhausted:'Спроби на сьогодні вичерпано. Повертайтеся завтра!',correct:'Правильно! Ви та ваше село отримали 1 бал.',incorrect:'Не зовсім. Спробуйте ще раз, якщо залишилися спроби.',expired:'Почався новий день. Розв’яжіть нову загадку.',failed:'Не вдалося виконати запит. Спробуйте ще раз.',rankError:'Не вдалося оновити рейтинги. Спробуйте ще раз.',rankingLoading:'Завантаження рейтингів…',myRank:'Ваше місце:',noRank:'У цьому періоді ще немає результату.',kyivDay:'Ігровий день (час Києва):',confirmWithdraw:'Приховати ваше ім’я, бали та внесок у рейтинг села? Ви зможете долучитися знову.'};
let savedLang;try{savedLang=localStorage.getItem('orynin-language')}catch{}
const requested=new URL(location.href).searchParams.get('lang');
const lang=(requested==='en'||requested==='uk'?requested:savedLang)==='en'?'en':'uk';
const t=k=>(lang==='en'?EN:UK)[k]||k;
document.documentElement.lang=lang;
if(lang==='en'){document.title='Game club · My Orynin';document.querySelectorAll('[data-t]').forEach(el=>{if(EN[el.dataset.t])el.textContent=EN[el.dataset.t]})}
document.querySelectorAll('[data-lang]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.lang===lang));b.addEventListener('click',()=>{try{localStorage.setItem('orynin-language',b.dataset.lang)}catch{}const u=new URL(location.href);u.searchParams.set('lang',b.dataset.lang);location.href=u})});
document.querySelectorAll('[data-local]').forEach(a=>{const u=new URL(a.getAttribute('href'),location.href);u.searchParams.set('lang',lang);a.href=u});
const directory=window.OryninVillages?.directory?.()||[];
const villageName=id=>directory.find(v=>v.id===id)?.[lang]||id;
const show=(id,visible)=>$(id).hidden=!visible;
function status(id,message,error=false){const el=$(id);el.textContent=message;el.classList.toggle('error',error)}
const option=document.createElement('option');option.value='';option.textContent=t('selectVillage');$('village').append(option);
directory.forEach(v=>{const o=document.createElement('option');o.value=v.id;o.textContent=v[lang];$('village').append(o)});
let client,profile,state,version=0,rankVersion=0,busy=false;
const levels=['easy','medium','hard'];
let level='easy';
try{const saved=localStorage.getItem('orynin-club-difficulty');if(levels.includes(saved))level=saved}catch{}
const levelInputs=[...document.querySelectorAll('input[name=level]')];
levelInputs.forEach(input=>{input.checked=input.value===level;input.addEventListener('change',()=>{
  if(!input.checked||busy||!state||!levels.includes(input.value))return;
  level=input.value;
  try{localStorage.setItem('orynin-club-difficulty',level)}catch{}
  $('answer').value='';renderState(state,false);
})});
$('numbers').setAttribute('aria-label',t('sequence'));

function gate(message,{login=false,retry=false,error=false}={}){
  window.OryninBoard?.reset();window.OryninChessBoard?.reset();$('lg-leaders').replaceChildren();
  show('club-banner',false);show('gate',true);show('club',false);show('login',login);show('retry',retry);status('gate-message',message,error);
  $('player-rows').replaceChildren();$('village-rows').replaceChildren();profile=null;state=null;rankVersion++;
}
async function rpc(name,args){const {data,error}=await client.rpc(name,args);if(error)throw error;return data}
function disableWhileBusy(){const active=!!state?.settings?.visible;const daily=state?.daily;
  $('settings').querySelector('button[type=submit]').disabled=busy;
  $('withdraw').disabled=busy;
  $('nickname').disabled=busy;$('consent').disabled=busy;$('village').disabled=busy||!!state?.settings?.village_locked;
  $('answer').disabled=busy||!active||!daily||daily.solved||daily.attempts>=3;
  $('answer-form').querySelector('button').disabled=$('answer').disabled;
  $('difficulty').disabled=busy||!daily||daily.solved||daily.attempts>=3;
}
function renderState(next,fillSettings=true){
  state=next;const s=state.settings,d=state.daily;
  const updateTotals=async()=>{
    const v=version;
    try{const fresh=await rpc('orynin_club_state');if(v===version&&profile)renderState(fresh,false)}catch{}
    if(v===version)await rankings();
  };
  window.OryninChessBoard?.sync(rpc,profile,s,updateTotals);
  window.OryninBoard?.sync(rpc,profile,s,updateTotals);
  if(fillSettings){
    $('nickname').value=s?.name||profile.display_name||'';$('village').value=s?.village||'';$('consent').checked=!!s?.visible;
    $('representation').open=!s?.visible;
  }
  show('representation-summary',!!s?.visible);
  $('representation-summary').textContent=s?.visible?s.name+' · '+t('representing')+' '+villageName(s.village):'';

  show('withdraw',!!s?.visible);show('lock-message',!!s?.village_locked);
  $('numbers').replaceChildren(...[...d.puzzles[level],'?'].map(n=>{const span=document.createElement('span');span.textContent=n;return span}));
  $('level-description').textContent=t(level+'Hint');
  $('game-day').textContent=t('kyivDay')+' '+d.day;
  status('game-status',!s?.visible?t('joinFirst'):d.solved?t('solved'):d.attempts>=3?t('exhausted'):t('attempts')+' '+(3-d.attempts));
  disableWhileBusy();
}
function tableRow(cells,kind){
  const row=document.createElement('tr');row.setAttribute('role','row');
  const labels=kind==='player'?['','','','points','games']:['','','points','playersShort','average'];
  cells.forEach((c,i)=>{
    const td=document.createElement('td');td.setAttribute('role','cell');
    if(labels[i]){
      const label=document.createElement('span');label.className='mobile-label';
      const uk={points:'Бали',games:'Ігри',playersShort:'Гравці',average:'Середнє'};
      label.textContent=(kind==='player'&&i===3&&window.OryninLeague.params().p_skill?'Glicko':lang==='en'?EN[labels[i]]:uk[labels[i]])+': ';
      label.setAttribute('aria-hidden','true');td.append(label,document.createTextNode(String(c??'—')));
    }else td.textContent=c??'—';
    row.append(td);
  });
  if(cells[0]>=1&&cells[0]<=3){
    row.dataset.pos=cells[0];const badge=document.createElement('span');badge.textContent=cells[0];
    row.firstElementChild.replaceChildren(badge);
  }
  return row
}
const fmt=n=>new Intl.NumberFormat(lang==='en'?'en':'uk',{maximumFractionDigits:2}).format(n);
async function rankings(){
  if(!profile||!state)return;
  const v=version,r=++rankVersion,args=window.OryninLeague.params(),period=args.p_period,difficulty=args.p_difficulty;
  $('lg-leaders').hidden=true;
  status('ranking-status',t('rankingLoading'));
  $('player-rows').replaceChildren();$('village-rows').replaceChildren();show('players-empty',false);$('my-rank').textContent='';
  try{
    let data,legacy=false;
    try{data=await rpc('orynin_standings',args)}
    catch(e){
      if(!['PGRST202','42883'].includes(e.code))throw e;
      if(v!==version||r!==rankVersion)return;
      if(args.p_game!=='all'){
        status('ranking-status',lang==='en'?'Update the test database for per-game standings.':'Для окремих рейтингів потрібно оновити тестову базу. Загальний залік збережено.');return;
      }
      data=await rpc('orynin_club_rankings',{p_period:period,p_difficulty:difficulty});legacy=true;
    }
    if(v!==version||r!==rankVersion)return;
    if(data.period!==period||data.difficulty!==difficulty)throw Error('Ranking filter mismatch');
    $('player-rows').replaceChildren(...data.players.map(p=>tableRow([p.rank,p.name,villageName(p.village),fmt(p.points),p.games],'player')));
    $('village-rows').replaceChildren(...data.villages.map(p=>tableRow([p.rank,villageName(p.village),fmt(p.points),p.players,fmt(p.average)],'village')));
    show('players-empty',data.players.length===0);
    $('my-rank').textContent=data.my_rank==null?t('noRank'):t('myRank')+' '+data.my_rank;
    window.OryninLeague.leaders(data,villageName);
    status('ranking-status',legacy?(lang==='en'?'Overall points are available. Per-game standings need the database update.':'Доступний загальний залік. Для окремих ігор потрібно оновити базу.'):'');
  }catch{if(v===version&&r===rankVersion)status('ranking-status',t('rankError'),true)}
}
$('login').addEventListener('click',()=>{try{sessionStorage.setItem('orynin-return-games',String(Date.now()))}catch{}});
async function load(){
  const v=++version;busy=false;gate(lang==='en'?'Loading…':'Завантаження…');
  try{
    if(!client||directory.length!==17)throw Error('not ready');
    const {data,error}=await client.auth.getSession();if(error)throw error;if(v!==version)return;
    const user=data.session?.user;if(!user){gate(t('signedOut'),{login:true});return}
    const p=await client.from('orynin_profiles').select('id,display_name,membership').eq('id',user.id).maybeSingle();
    if(v!==version)return;if(p.error)throw p.error;
    if(!p.data||p.data.membership!=='approved'){gate(t('pending'),{login:true});return}
    const owner=await rpc('orynin_club_access');if(v!==version)return;
    if(owner!==true){gate(lang==='en'?'This preview is restricted to the site owner.':'Розділ проходить перевірку й доступний лише власнику сайту.');return}
    const next=await rpc('orynin_club_state');if(v!==version)return;
    profile=p.data;
    $('account-name').textContent=t('loggedIn')+': '+profile.display_name;
    status('settings-status','');$('answer').value='';
    renderState(next);show('club-banner',true);show('gate',false);show('club',true);await rankings();
    if(location.hash==='#rankings')requestAnimationFrame(()=>$('rankings').scrollIntoView());
  }catch(e){
    if(v!==version)return;
    if(['PGRST202','42883'].includes(e?.code))gate(lang==='en'?'The game database is not active yet.':'Базу ігор ще не ввімкнено. Після активації натисніть «Спробувати ще раз».',{retry:true});
    else gate(t('unavailable'),{retry:true,error:true});
  }
}
async function action(fn,statusId){
  if(busy||!state)return;
  const v=version;busy=true;disableWhileBusy();
  try{await fn(v)}catch{if(v===version)status(statusId,t('failed'),true)}
  finally{if(v===version){busy=false;disableWhileBusy()}}
}
$('settings').addEventListener('submit',ev=>{ev.preventDefault();if(!$('consent').checked||!$('settings').checkValidity())return;action(async v=>{
  const next=await rpc('orynin_club_join',{p_name:$('nickname').value.trim(),p_village:$('village').value});if(v!==version)return;
  renderState(next);status('settings-status',t('joined'));await rankings();
},'settings-status')});
$('withdraw').addEventListener('click',()=>{if(!window.confirm(t('confirmWithdraw')))return;action(async v=>{
  const next=await rpc('orynin_club_withdraw');if(v!==version)return;renderState(next);status('settings-status',t('withdrawn'));await rankings();
},'settings-status')});
$('answer-form').addEventListener('submit',ev=>{ev.preventDefault();if(!$('answer-form').checkValidity()||$('answer').value==='')return;action(async v=>{
  const result=await rpc('orynin_club_submit_daily',{p_day:state.daily.day,p_difficulty:level,p_answer:Number($('answer').value)});if(v!==version)return;
  renderState(result.state,false);$('answer').value='';
  const key={correct:'correct',incorrect:'incorrect',expired:'expired',already_solved:'solved',no_attempts:'exhausted'}[result.result];
  if(key)status('game-status',t(key)+(result.result==='incorrect'?' '+t('attempts')+' '+(3-result.state.daily.attempts):''));
  if(result.result==='correct')await rankings();
},'game-status')});
window.OryninLeague.init(rankings);
$('period').addEventListener('change',rankings);$('rank-difficulty').addEventListener('change',rankings);$('refresh').addEventListener('click',rankings);$('retry').addEventListener('click',load);
try{const c=window.ORYNIN_CHAT_CONFIG;client=window.supabase.createClient(c.url,c.publishableKey,{auth:{storageKey:'orynin-community-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_IN'&&session?.user?.id===profile?.id)return;if(['SIGNED_OUT','SIGNED_IN','USER_UPDATED'].includes(event))setTimeout(load,0)});
}catch{}
window.addEventListener('pagehide',()=>{version++;gate('')});
window.addEventListener('pageshow',e=>{if(e.persisted)load()});
load();
})();
