(() => {
  'use strict';
  const root=document.getElementById('chess');
  if(!root || !window.OryninChess)return;
  const {Chess}=window.OryninChess;
  const el=id=>document.getElementById('ch-'+id);
  const t=(ua,en)=>document.documentElement.lang==='en'?en:ua;
  const visible=(id,on)=>el(id).hidden=!on;
  const set=(id,text)=>el(id).textContent=text;
  const demo=document.body.classList.contains('demonstration');
  const duels=!demo&&document.getElementById('checkers').hasAttribute('data-duels');
  const coord=i=>'abcdefgh'[i%8]+(8-(i>>3));
  const sideName=c=>c==='w'?t('Білі','White'):t('Чорні','Black');
  const board=el('board');
  let js=new Chess(),game=null,selected=null,choice=null,flip=false,pending=false,epoch=0;
  let api=null,refresh=null,uid=null,service='idle',timer;
  // The six silhouettes share the same outline on both colours of square.
  const artwork={
    p:'<path d="M12 35Q13 31 17 30L19 22A8 8 0 1 1 29 22L31 30Q35 31 36 35Z"/>',
    r:'<path d="M11 8H17V13H21V8H27V13H31V8H37V18L33 21V30L36 35H12L15 30V21L11 18Z"/><path d="M15 21H33M15 30H33"/>',
    b:'<circle cx="24" cy="7" r="3"/><path d="M15 30Q6 20 24 10Q42 20 33 30L36 35H12Z"/><path d="M29 14L22 22M15 30H33"/>',
    n:'<path d="M13 35L16 30Q24 28 25 21L17 24L13 28L7 25L11 18L18 12L16 6L23 10Q38 10 37 35Z"/><path d="M25 12Q34 17 33 28"/><circle cx="18" cy="17" r="1" fill="var(--outline)"/>',
    k:'<path d="M24 4V14M19 8H29" stroke-width="3"/><path d="M24 14Q27 14 29 18C40 12 45 25 34 30L36 35H12L14 30C3 25 8 12 19 18Q21 14 24 14Z"/><path d="M14 30H34M19 18L24 30L29 18"/>',
    q:'<path d="M8 15L17 23L16 11L24 21L32 11L31 23L40 15L33 30L36 35H12L15 30Z"/><path d="M15 30H33"/><circle cx="8" cy="14" r="2.5"/><circle cx="16" cy="10" r="2.5"/><circle cx="32" cy="10" r="2.5"/><circle cx="40" cy="14" r="2.5"/>'
  };
  const active=()=>['playing','waiting'].includes(game?.state);
  const online=()=>game?.kind==='online';
  const playing=()=>game?.state==='playing'&&!pending&&(!online()||game.turn===game.side);
  const resign=()=>online()&&game.state==='playing'&&game.rev>=3;
  const cells=Array.from({length:64},()=>{
    const btn=document.createElement('button');btn.type='button';
    btn.addEventListener('click',()=>tap(Number(btn.dataset.ch)));board.append(btn);return btn;
  });
  function fen(g){
    const layout=g.board.match(/.{8}/g).map(row=>row.replace(/\.+/g,s=>s.length)).join('/');
    return [layout,g.turn,g.rights||'-',g.ep==null?'-':coord(g.ep),g.quiet||0,Math.max(1,Math.floor((g.rev+1)/2))].join(' ');
  }
  function draw(){
    const letters=t({p:'пішак',b:'слон',n:'кінь',r:'тура',k:'король',q:'ферзь'},
                    {p:'pawn',b:'bishop',n:'knight',r:'rook',k:'king',q:'queen'});
    const legal=playing()&&!choice?js.moves({verbose:true}):[],inCheck=js.isCheck();
    for(const [n,btn] of cells.entries()){
      const i=flip?63-n:n,algebraic=coord(i),p=js.get(algebraic);
      const from=legal.some(m=>m.from===algebraic);
      const to=selected!==null&&legal.some(m=>m.from===coord(selected)&&m.to===algebraic);
      const checked=inCheck&&p?.type==='k'&&p.color===js.turn();
      btn.dataset.ch=i;
      btn.className=[(i+(i>>3))%2?'dark':'',game?.last?.includes(i)?'recent':'',checked?'in-check':'',
        selected===i?'picked':'',to?'target':'',from||to?'enabled':''].join(' ');
      btn.setAttribute('aria-label',algebraic+' '+(p?sideName(p.color)+' '+letters[p.type]:'')+(to?t(' · хід',' · move'):''));
      btn.setAttribute('aria-disabled',String(!from&&!to));btn.setAttribute('aria-pressed',String(i===selected));
      const code=p?p.type+p.color:'.';
      if(btn.dataset.man===code)continue;
      btn.dataset.man=code;
      btn.innerHTML=p?'<svg class="fig-'+p.color+'" viewBox="0 0 48 48" aria-hidden="true">'+artwork[p.type]+'<path d="M11 35H37L39 41H9Z"/></svg>':'';
    }
  }
  function render(){
    const activeNow=active(),me=game?.side,turn=js.turn();
    board.setAttribute('aria-label',t('Шахівниця','Chessboard'));
    const last=game?.last;
    set('last',last?coord(last[0])+' → '+coord(last[1]):'');
    set('label',online()?'Glicko':t('Тренування','Practice'));
    for(const [row,c] of [['top',flip?'w':'b'],['bottom',flip?'b':'w']]){
      el(row+'-disc').className='dr-disc '+(c==='w'?'white':'black');
      set(row,sideName(c)+(online()?' · '+(me===c?t('Ви','You'):game.opponent||'…'):''));
    }
    let msg=t('Хід за білими','White moves first'),tip=t('Для тренування передавайте пристрій одне одному. Бали не нараховуються.','Pass the device between turns. Practice is unranked.');
    if(game?.state==='playing'){
      msg=online()?(game.side===turn?t('Ваш хід','Your move'):t('Хід суперника','Opponent’s move')):
        (turn==='w'?t('Хід білих','White to move'):t('Хід чорних','Black to move'));
      if(js.isCheck())msg+=t(' · Шах!',' · Check!');
      tip=online()?(game.team?t('Різні села · гра на бали й рейтинг','Different villages · points and rating'):t('Одне село · лише особистий залік','Same village · personal result only')):
        t('Торкніться фігури, потім клітинки для ходу.','Tap a piece, then its destination.');
      if(choice)msg=t('Оберіть фігуру замість пішака','Choose a promotion piece');
    }else if(game?.state==='waiting'){
      msg=t('Чекаємо на суперника','Waiting for your opponent');el('invite').value=game.id;
      tip=t('Гравець із кодом грає чорними.','The player who joins plays Black.');
    }else if(game?.state==='won'||game?.state==='draw'){
      msg=game.state==='draw'?t('Нічия','Draw'):(js.isCheckmate()?t('Мат · ','Checkmate · '):'')+
        (game.winner==='w'?t('Виграли білі','White wins'):t('Виграли чорні','Black wins'));
      tip=game.report?window.OryninLeague.report(game):t('Тренування завершено.','Practice complete.');
    }else if(game?.state==='closed')msg=t('Партію скасовано','Game cancelled');
    set('status',msg);set('tip',tip);
    visible('setup',!activeNow);visible('online',service==='ok'&&duels);
    visible('wait',game?.state==='waiting');visible('leave',activeNow);
    visible('rotate',activeNow&&!online());visible('promote',!!choice);
    visible('refresh',duels&&!!uid&&((activeNow&&online())||(!activeNow&&service!=='ok')));
    set('leave',resign()?t('Здатися','Resign'):t('Завершити без балів','End without points'));
    set('note',activeNow?'':demo?t('Онлайн-партії доступні через тестовий вхід після підключення шахів.','Sign in to the test club for online play once chess is enabled.'):
      !duels?t('У закритому перегляді доступне тренування.','Private preview offers practice.'):
      !uid?t('Для онлайн-партії збережіть ім’я й село.','Save your name and village to play online.'):
      service==='missing'?t('Для онлайн-партій потрібне оновлення тестової бази.','Update the test database for online play.'):
      service==='ok'?t('Для гри онлайн потрібні два різні облікові записи.','Online play requires two accounts.'):'');
    for(const btn of root.querySelectorAll('button:not([data-ch])'))btn.disabled=pending;
    draw();
  }
  function schedule(){
    clearTimeout(timer);
    if(!online()||!active()||root.hidden||document.hidden||document.getElementById('club').hidden)return;
    timer=setTimeout(()=>request('get',{},true),game.turn===game.side&&game.state!=='waiting'?6500:2200);
  }
  async function request(action,args={},poll=false){
    if(!duels||!api||!uid||pending)return;
    const id=epoch,prior=game,input={p_action:action,...args};
    if(['get','move','close'].includes(action)){
      if(!online())return;
      input.p_id=game.id;if(action!=='get')input.p_rev=game.rev;
    }
    if(!poll){pending=true;set('error','');render()}
    try{
      const result=await api('orynin_chess',input);
      if(epoch!==id||poll&&(prior!==game||pending))return;
      service='ok';set('error','');
      if(poll&&prior?.rev===result.rev&&prior.opponent===result.opponent)return;
      if(result.state==='idle'){game=null;js=new Chess();flip=false}
      else{js=new Chess(fen(result));game=result;flip=result.side==='b'}
      selected=choice=null;
      if(action==='join')el('code').value='';
      if(action==='online')set('copy',t('Скопіювати код','Copy code'));
      if(result.report&&!prior?.report)refresh?.();
    }catch(e){
      if(id!==epoch||poll&&(prior!==game||pending))return;
      if(['PGRST202','42883'].includes(e.code)){service='missing';return}
      if(['active_match','refresh_match','wrong_turn'].includes(e.message)){
        setTimeout(()=>{if(epoch===id)request(e.message==='active_match'?'resume':'get')},0);return;
      }
      if(action==='resume')service='failed';
      set('error',e.message==='room_unavailable'?t('Перевірте код. Партія може бути зайнята.','Check the code. The room may be full.'):
        e.message==='player_unavailable'?t('Суперник недоступний. Партію можна закрити.','Opponent unavailable. You may close the game.'):
        t('Не вдалося оновити гру. Перевірте з’єднання або оновіть сторінку.','Could not sync. Check your connection or reload the page.'));
    }finally{if(epoch===id){if(!poll)pending=false;render();schedule()}}
  }
  function play(from,to,promotion){
    selected=choice=null;
    if(online()){request('move',{p_src:from,p_dst:to,p_promotion:promotion||null});return}
    js.move({from:coord(from),to:coord(to),promotion});
    game.last=[from,to];game.turn=js.turn();
    if(js.isCheckmate()){game.state='won';game.winner=game.turn==='w'?'b':'w'}
    else if(js.isDraw())game.state='draw';
    render();
  }
  function tap(i){
    if(!playing())return;
    if(choice){choice=null;selected=null;render();return}
    if(selected!==null){
      const move=js.moves({square:coord(selected),verbose:true}).find(m=>m.to===coord(i));
      if(move){
        if(move.promotion){choice=[selected,i];render();el('promote').querySelector('button').focus();return}
        play(selected,i);return;
      }
    }
    selected=selected!==i&&js.get(coord(i))?.color===js.turn()?i:null;
    render();
  }
  el('local').onclick=()=>{
    if(active()||pending)return;
    selected=choice=null;js=new Chess();game={state:'playing',kind:'practice',turn:'w'};flip=false;
    set('error','');render();root.scrollIntoView({block:'start'});
  };
  root.querySelectorAll('[data-promo]').forEach(btn=>btn.onclick=()=>{if(choice)play(...choice,btn.dataset.promo)});
  el('rotate').onclick=()=>{flip=!flip;render()};
  el('create').onclick=()=>request('online');
  el('refresh').onclick=()=>request(online()&&active()?'get':'resume');
  el('join').onsubmit=e=>{
    e.preventDefault();const code=el('code').value.trim();
    if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(code)){set('error',t('Вставте повний код партії.','Paste the full invitation code.'));return}
    request('join',{p_id:code});
  };
  el('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(game.id);set('copy',t('Код скопійовано','Code copied'))}
    catch{el('invite').select();set('error',t('Скопіюйте виділений код.','Copy the selected code.'))}
  };
  el('leave').onclick=()=>{
    if(!active()||pending)return;
    if(!confirm(resign()?t('Здатися? Супернику буде зараховано перемогу.','Resign? Your opponent wins.'):t('Завершити без балів?','End without points?')))return;
    if(online())request('close');
    else{game=null;js=new Chess();flip=false;selected=choice=null;render()}
  };
  function reset(){
    epoch++;clearTimeout(timer);uid=api=game=refresh=selected=choice=null;pending=flip=false;
    el('code').value=el('invite').value='';service='idle';js=new Chess();set('error','');render();
  }
  function show(on){
    root.hidden=!on;
    if(on){
      if(duels&&uid&&service==='idle'&&!active())request('resume');
      else if(online()&&active())request('get',{},true);
      render();
    }
    schedule();
  }
  function sync(rpc,profile,settings,done){
    const next=settings?.visible?profile.id:null;
    if(next!==uid)reset();
    api=rpc;uid=next;refresh=done;
    if(!root.hidden)show(true);
  }
  window.OryninChessBoard={sync,reset,show};
  document.addEventListener('visibilitychange',schedule);
  new MutationObserver(schedule).observe(document.getElementById('club'),{attributes:true,attributeFilter:['hidden']});
  render();
})();
