(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const root=$('checkers'),engine=window.OryninDraughts;
  if(!root||!engine)return;
  const el=id=>$('dr-'+id);
  const onlineAllowed=root.hasAttribute('data-duels');
  const localOnly=document.body.classList.contains('demonstration');
  const queryLang=new URLSearchParams(location.search).get('lang');
  let pref;try{pref=localStorage.getItem('orynin-language')}catch{}
  const en=(['uk','en'].includes(queryLang)?queryLang:pref)==='en',t=(uk,eng)=>en?eng:uk;
  if(en)document.querySelectorAll('[data-en]').forEach(n=>n.textContent=n.dataset.en);
  const skills=Array.from(root.querySelectorAll('[data-skill]'));
  let level='easy',game=null,selected=null,pending=false,api=null,viewer=null,refreshTotals=null;
  let epoch=0,timer,bot,loaded=false,service='unknown',lastUser=null;
  const opposite=s=>s==='w'?'b':'w';
  const board=el('board'),mode=el('mode');
  if(!onlineAllowed)mode.querySelector('[value=online]').remove();
  board.setAttribute('aria-label',t('Шашкова дошка','Checkers board'));
  el('levels').setAttribute('aria-label',t('Складність','Difficulty'));
  const visible=(id,v)=>{el(id).hidden=!v};
  const set=(id,msg)=>el(id).textContent=msg;
  const alert=msg=>{set('error',msg||'');visible('error',!!msg)};
  const coord=i=>'abcdefgh'[i%8]+(8-(i>>3));
  const canPlay=()=>game?.state==='playing'&&game.turn===game.side&&!pending;
  const inPlay=()=>['waiting','playing'].includes(game?.state);
  const titleFor=l=>skills.find(b=>b.dataset.skill===l).firstElementChild.textContent;
  const nameFor=s=>s==='w'?t('Білі','White'):t('Чорні','Black');
  const labels={w:t('біла','white'),b:t('чорна','black'),W:t('біла дамка','white king'),B:t('чорна дамка','black king'),x:t('побита','captured'),'.':t('порожньо','empty')};
  function setLevel(l){
    level=l;
    skills.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.skill===l)));
  }
  const squares=Array.from({length:64},(_,n)=>{
    const cell=document.createElement('button');
    cell.type='button';
    cell.addEventListener('click',()=>tap(Number(cell.dataset.square)));
    cell.addEventListener('keydown',e=>{
      const k=e.key;
      if(k==='Escape'){selected=game?.forced??null;paint();return}
      const delta={ArrowUp:-8,ArrowDown:8,ArrowLeft:-1,ArrowRight:1}[k];
      if(!delta)return;
      e.preventDefault();
      if((delta===-1&&n%8===0)||(delta===1&&n%8===7))return;
      const next=squares[n+delta];
      if(next){cell.tabIndex=-1;next.tabIndex=0;next.focus()}
    });
    cell.addEventListener('focus',()=>squares.forEach(b=>b.tabIndex=b===cell?0:-1));
    cell.tabIndex=n===40?0:-1;
    board.append(cell);return cell;
  });
  function paint(){
    const g=game||engine.initial(level),active=canPlay(),side=g.side;
    const mine=g.board.split('').filter(p=>p.toLowerCase()===side).length;
    const theirs=g.board.split('').filter(p=>p.toLowerCase()===opposite(side)).length;
    const other=(game?.kind||mode.value)==='online'?(g.opponent||t('Суперник','Opponent')):t('Комп’ютер','Computer');
    set('other',other);set('me',viewer?.name||t('Ви','You'));
    for(const [id,c,total] of [['other',opposite(side),theirs],['my',side,mine]]){
      el(id+'-disc').className='dr-disc '+(c==='w'?'white':'black');
      set('count-'+(id==='my'?'me':id),nameFor(c)+' · '+total);
    }
    for(let n=0;n<64;n++){
      const i=side==='w'?n:63-n,cell=squares[n],p=g.board[i];
      const target=active&&g.moves.some(m=>m[0]===selected&&m[1]===i);
      const source=active&&g.moves.some(m=>m[0]===i);
      const must=source&&g.moves[0][2]!=null;
      cell.dataset.square=i;
      cell.className=[((i>>3)+i)%2?'dark':'',i===selected?'picked':'',target?'target':'',must?'must':'',
        g.last?.includes(i)?'last':'',target||source?'enabled':''].join(' ');
      cell.setAttribute('aria-label',coord(i)+' · '+labels[p]+(target?t(' · можна ходити',' · destination'):must?t(' · обов’язкове взяття',' · must capture'):''));
      cell.setAttribute('aria-disabled',String(!target&&!source));
      cell.setAttribute('aria-pressed',String(selected===i));
      if(cell.dataset.piece===p)continue;
      cell.dataset.piece=p;cell.replaceChildren();
      if(p!=='.'){
        const piece=document.createElement('span');
        piece.className='dr-disc '+(p==='x'?'taken':p.toLowerCase()==='w'?'white':'black');
        if(p==='W'||p==='B'){
          piece.classList.add('king');
          piece.innerHTML='<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 10l7 5 5-9 5 9 7-5-3 12H7zm3 14h18v3H7z"/><circle cx="4" cy="9" r="2"/><circle cx="16" cy="5" r="2"/><circle cx="28" cy="9" r="2"/></svg>';
        }
        cell.append(piece);
      }
    }
  }
  function render(){
    const active=inPlay(),practice=game?.kind==='practice',isOnline=mode.value==='online';
    visible('options',!active);visible('wait',game?.state==='waiting');
    visible('join',isOnline);visible('close',active);
    visible('sync',!localOnly&&!!viewer?.visible&&((active&&!practice)||service==='failed'||service==='missing'));
    for(const b of root.querySelectorAll('input,select,button:not([data-square])'))b.disabled=pending;
    for(const opt of mode.options)opt.disabled=opt.value!=='practice'&&service!=='ok';
    if(service!=='ok')mode.value='practice';
    visible('join',mode.value==='online');
    visible('levels',mode.value!=='online');
    set('close',game?.state==='waiting'?t('Скасувати запрошення','Cancel invitation'):t('Завершити партію','End game'));
    set('start',mode.value==='online'?t('Створити партію','Create game'):game?t('Ще одна партія','Play again'):t('Почати гру','Start game'));
    let status=t('Партія з комп’ютером','Play the computer');
    let tip=t('Виберіть рівень і натисніть «Почати гру».','Choose a level and select Start game.');
    let extra='';
    if(!localOnly&&!viewer?.visible)extra=t('Для гри на бали збережіть ім’я та село вище.','Save your name and village above to play for points.');
    else if(service==='missing')extra=t('Зараз доступне тренування. Для рейтингових партій потрібно ввімкнути шашки в тестовій базі.','Practice is available. Enable checkers in the test database for ranked games.');
    else if(service==='failed')extra=t('Немає зв’язку з грою. Спробуйте «Оновити».','Game connection failed. Select Refresh.');
    else if(service==='ok'&&!onlineAllowed)extra=t('Приватний перегляд для власника. Гра онлайн із другом доступна в тестовому клубі.','Owner preview. Play a friend in the test club.');
    if(!active){
      const isPractice=mode.value==='practice';
      status=mode.value==='online'?t('Гра з другом','Play a friend'):status;
      tip=isPractice?t('Ви граєте білими. Тренування не впливає на рейтинг.','You play white. Practice does not affect rankings.'):
        mode.value==='online'?t('Для матчів із людьми діє єдиний рейтинг майстерності. Гра односельців не додає балів селу.','Human opponents share one skill pool. Games within a village earn no village points.'):
        t('За перемогу ви та ваше село отримаєте 1 бал.','Win to earn 1 point for you and your village.');
      if(game?.state==='won'){
        const win=game.winner===game.side;
        status=win?t('Ви виграли!','You won!'):t('Суперник виграв','Opponent won');
        tip=practice?t('Тренування завершено. Бали не нараховуються.','Practice complete. No points awarded.'):
          win?t('Вам і вашому селу зараховано 1 бал.','You and your village earned 1 point.'):t('Партію завершено. Ваші бали не змінилися.','Game over. Your score is unchanged.');
      }else if(game?.state==='draw')status=t('Нічия · без балів','Draw · no points');
      else if(game?.state==='closed')status=t('Партію завершено без балів','Game closed without points');
    }else if(game.state==='waiting'){
      status=t('Очікуємо друга','Waiting for a friend');el('invite').value=game.id;
      tip=titleFor(game.level)+' · '+t('Друг має обрати «Онлайн з другом» і вставити код.','Your friend should choose Play online with a friend and enter the code.');
    }else{
      status=game.turn===game.side?
        game.forced!=null?t('Продовжуйте взяття','Continue capturing'):
        game.moves[0]?.[2]!=null?t('Ваш хід · потрібно бити','Your turn · must capture'):
        selected!=null?t('Виберіть підсвічену клітинку','Choose a marked square'):t('Ваш хід · оберіть шашку','Your turn · choose a piece'):
        game.kind==='online'?t('Хід суперника','Opponent’s turn'):t('Комп’ютер обирає хід…','Computer thinking…');
      tip=titleFor(game.level)+' · '+(practice?t('Тренування без балів','Practice · no points'):t('За перемогу 1 бал','1 point per win'));
    }
    if(game?.report){
      if(game.state==='draw')status=t('Нічия','Draw');
      tip=window.OryninLeague.report(game);
    }else if(game?.kind==='online'&&active){
      if(game.state==='waiting')tip=t('Друг має обрати «Онлайн з другом» і вставити код.','Choose Play online with a friend and enter this code.');
      else tip=game.team===false?t('Одне село · лише особистий залік','Same village · personal result only'):
        t('Перемога +1 · Нічия +½','Win +1 · Draw +½');
      if(game.state==='playing'&&game.rev>=3)set('close',t('Здатися','Resign'));
    }
    set('service',extra);visible('service',!!extra);set('status',status);set('tip',tip);
    paint();
  }
  function schedule(){
    clearTimeout(timer);
    if(game?.kind!=='online'||!inPlay()||root.hidden||document.hidden||$('club').hidden)return;
    timer=setTimeout(()=>request('get',{},true),game.turn===game.side&&game.state!=='waiting'?6500:2300);
  }
  async function request(action,args={},poll=false){
    if(!api||pending||!viewer?.visible||localOnly)return;
    const stamp=epoch,previous=game;
    const input={p_action:action,...args};
    if(['move','get','close'].includes(action)){
      if(!game?.id)return;
      input.p_id=game.id;
      if(action!=='get')input.p_rev=game.rev;
    }
    if(!poll){pending=true;render();alert()}
    try{
      const g=await api('orynin_checkers',input);
      if(stamp!==epoch||(poll&&(pending||game!==previous)))return;
      service='ok';
      if(poll&&previous?.rev===g.rev&&previous?.opponent===g.opponent){alert();return}
      if(g.state==='idle'){game=null;selected=null}
      else{
        game=g;selected=g.forced;setLevel(g.level);mode.value=g.kind;
        if(['won','draw'].includes(g.state)&&g.state!==previous?.state)refreshTotals?.();
      }
      if(action==='join')el('code').value='';
      if(action==='online')set('copy',t('Скопіювати код','Copy code'));
      if(poll)alert();
    }catch(e){
      if(stamp!==epoch||(poll&&(pending||game!==previous)))return;
      const msg=e?.message;
      if(e.code==='PGRST202'||e.code==='42883')service='missing';
      else if(e.code==='42501'){
        reset();root.hidden=true;$('club').hidden=true;$('gate').hidden=false;
        $('gate-message').textContent=t('Оновіть сторінку, щоб перевірити доступ.','Refresh the page to check your access.');
        $('retry').hidden=false;return;
      }
      else if(msg==='refresh_match'||msg==='active_match'||msg==='wrong_turn'){
        if(!poll)pending=false;
        setTimeout(()=>{if(stamp===epoch)request(msg==='active_match'?'resume':'get')},0);return;
      }else if(msg==='room_unavailable')alert(t('Перевірте код. Можливо, партія вже почалася або її скасували.','Check the code. The room may already be full or closed.'));
      else if(msg==='player_unavailable')alert(t('Другий гравець недоступний. Завершіть партію без балів.','The other player is unavailable. End the game without points.'));
      else{if(action==='resume')service='failed';alert(t('Не вдалося оновити партію. Натисніть «Оновити».','Could not update the game. Select Refresh.'))}
    }finally{
      if(stamp===epoch){if(!poll)pending=false;render();schedule()}
    }
  }
  function practiceMove(m){
    game=engine.play(game,m);selected=game.forced;render();
    if(game.turn==='b'&&inPlay()){
      const stamp=epoch;
      bot=setTimeout(()=>{
        if(stamp!==epoch||game?.kind!=='practice'||!inPlay())return;
        const reply=engine.choose(game);if(reply)practiceMove(reply);
      },380);
    }
  }
  function tap(i){
    if(!canPlay())return;
    const move=game.moves.find(m=>m[0]===selected&&m[1]===i);
    if(move){
      if(game.kind==='practice')practiceMove(move);
      else request('move',{p_src:selected,p_dst:i});
    }else{
      selected=game.forced??(selected!==i&&game.moves.some(m=>m[0]===i)?i:null);
      render();
    }
  }
  function showGame(selectedHash){
    const on=selectedHash==='#checkers',chess=selectedHash==='#chess';
    root.hidden=!on;$('daily-game').hidden=on||chess;
    window.OryninChessBoard?.show(chess);
    for(const a of document.querySelectorAll('.club-links a')){
      if(a.hash===(on?'#checkers':chess?'#chess':'#daily-game'))a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    if(on&&api){
      if(!loaded&&viewer?.visible&&!localOnly){
        loaded=true;request('resume');
      }else if(game?.kind==='online'&&inPlay())request('get',{},true);
      render();
    }
    schedule();
  }
  function reset(){
    ++epoch;clearTimeout(bot);clearTimeout(timer);api=null;viewer=null;lastUser=null;refreshTotals=null;
    loaded=false;service='unknown';pending=false;game=null;selected=null;mode.value='practice';
    el('code').value='';el('invite').value='';alert();setLevel('easy');render();
  }
  function sync(rpc,profile,settings,refresh){
    const change=profile.id!==lastUser||!!settings?.visible!==!!viewer?.visible;
    if(change)reset();
    lastUser=profile.id;api=rpc;viewer=settings||{};refreshTotals=refresh;
    if(change){
      const start=location.hash||'#'+(new URLSearchParams(location.search).get('game')||'daily-game');
      showGame(start);
      if(['#checkers','#chess'].includes(start))requestAnimationFrame(()=>{
        const panel=$(start.slice(1));if(!panel.hidden)panel.scrollIntoView({block:'start'});
      });
    }else render();
  }
  skills.forEach(b=>b.addEventListener('click',()=>setLevel(b.dataset.skill)));
  mode.addEventListener('change',()=>{if(!inPlay()){game=null;alert();render()}});
  el('start').onclick=()=>{
    if(inPlay()||pending)return;
    alert();selected=null;
    if(mode.value==='practice'){game=engine.initial(level);render()}
    else request(mode.value,{p_level:level});
    if(matchMedia('(max-width:790px)').matches)root.scrollIntoView({block:'start'});
  };
  el('close').onclick=()=>{
    if(!inPlay()||pending)return;
    if(game.state!=='waiting'&&!confirm(game.kind==='online'&&game.rev>=3?
      t('Здатися? Супернику буде зараховано перемогу.','Resign? Your opponent wins.'):
      t('Завершити цю партію без балів?','End this game without points?')))return;
    if(game.kind==='practice'){clearTimeout(bot);game=null;selected=null;render()}
    else request('close');
  };
  el('join').onsubmit=e=>{
    e.preventDefault();const id=el('code').value.trim();
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)){
      alert(t('Вставте повний код партії.','Enter the full game code.'));return;
    }
    request('join',{p_id:id});
  };
  el('copy').onclick=async()=>{
    const stamp=epoch;
    try{await navigator.clipboard.writeText(game.id);if(stamp===epoch)set('copy',t('Код скопійовано','Code copied'))}
    catch{el('invite').select();alert(t('Скопіюйте виділений код.','Copy the selected code.'))}
  };
  el('sync').onclick=()=>request(inPlay()?'get':'resume');
  document.querySelectorAll('.club-links a').forEach(a=>a.addEventListener('click',()=>{
    if(a.hash!=='#rankings')showGame(a.hash);
  }));
  window.addEventListener('hashchange',()=>{
    if(location.hash!=='#rankings')showGame(location.hash);
  });
  document.addEventListener('visibilitychange',schedule);
  new MutationObserver(schedule).observe($('club'),{attributes:true,attributeFilter:['hidden']});
  window.OryninBoard={sync,reset};
  reset();showGame(false);
})();
