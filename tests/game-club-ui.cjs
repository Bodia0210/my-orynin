// Browser smoke test using a mocked Supabase adapter, NOT a live database test.
// Run from the repo root with playwright installed: node tests/game-club-ui.cjs
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.resolve(root,'.'+pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
  res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'})[path.extname(file)]||'text/plain');
  fs.createReadStream(file).pipe(res);
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const errors=[];
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://cdn.jsdelivr.net/**',r=>r.abort());
    await page.addInitScript(()=>{
      const config=JSON.parse(sessionStorage.getItem('mock')||'{"member":"signed-out"}');
      const ids=['orynin','adamivka','dobrovillia','zalissia-pershe','kadyivtsi','kizia','niverka','novovolodymyrivka','paraivka','pidpylippia','podoliany','pryvorottia','ripyntsi','surzha','teklivka','chornokozyntsi','shustivtsi'];
      const daily={day:'2026-12-31',puzzles:{easy:[11,15,19,23],medium:[12,16,29,33],hard:[20,25,33,44]},attempts:0,solved:false};
      let state=JSON.parse(sessionStorage.getItem('mock-state')||'null')||{settings:null,daily};
      const save=()=>sessionStorage.setItem('mock-state',JSON.stringify(state));
      const clone=x=>JSON.parse(JSON.stringify(x));
      window.supabase={createClient:(url,key,opts)=>{
        if(opts.auth.storageKey!=='orynin-community-auth-v1')throw Error('Different auth storage');
        return {auth:{getSession:async()=>({data:{session:config.member==='signed-out'?null:{user:{id:'mock-user'}}}}),onAuthStateChange:()=>{}},
        from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{id:'mock-user',display_name:'Богдан',membership:config.member}})})})}),
        rpc:async(name,args)=>{
          if(config.member!=='approved'||config.fail)return {error:{message:'mock denied'}};
          if(name==='orynin_checkers')return {data:{state:'idle'}};
          if(name==='orynin_club_access')return {data:!config.nonOwner};
          if(name==='orynin_club_state')return {data:clone(state)};
          if(name==='orynin_club_join'){state.settings={name:args.p_name,village:args.p_village,visible:true,village_locked:state.daily.solved};save();return {data:clone(state)}}
          if(name==='orynin_club_withdraw'){state.settings.visible=false;save();return {data:clone(state)}}
          if(name==='orynin_club_submit_daily'){let result='already_solved';if(!state.daily.solved&&state.daily.attempts<3){state.daily.attempts++;result=args.p_answer===({easy:27,medium:46,hard:58})[args.p_difficulty]?'correct':'incorrect';if(result==='correct'){state.daily.solved=true;state.daily.scoredDifficulty=args.p_difficulty;state.settings.village_locked=true}save()}else if(!state.daily.solved)result='no_attempts';return {data:{result,state:clone(state)}}}
          if(name==='orynin_club_rankings'||name==='orynin_standings'){
            const p=(!args.p_game||['all','daily-sequence'].includes(args.p_game))&&state.daily.solved&&state.settings?.visible&&(args.p_difficulty==='all'||args.p_difficulty===state.daily.scoredDifficulty)?1:0;
            return {data:{period:args.p_period,difficulty:args.p_difficulty,my_rank:p?1:null,players:p?[{rank:1,name:state.settings.name,village:state.settings.village,points:1,games:1}]:[],villages:ids.map(id=>{const score=p&&id===state.settings?.village?1:0;return {rank:score?1:null,village:id,points:score,players:score,average:score}})}}
          }
          throw Error(name);
        }};
      }};
    });
    const url='http://127.0.0.1:'+server.address().port+'/games.html';
    await page.goto(url);
    await page.locator('#login').waitFor({state:'visible'});
    assert.equal(await page.locator('#club').isVisible(),false);
    await page.evaluate(()=>sessionStorage.setItem('mock',JSON.stringify({member:'pending'})));
    await page.reload();await page.locator('#login').waitFor({state:'visible'});assert.match(await page.locator('#gate-message').innerText(),/завершити/);
    await page.evaluate(()=>sessionStorage.setItem('mock',JSON.stringify({member:'approved',fail:true})));
    await page.reload();await page.locator('#retry').waitFor({state:'visible'});assert.equal(await page.locator('#club').isVisible(),false);
    await page.evaluate(()=>sessionStorage.setItem('mock',JSON.stringify({member:'approved',nonOwner:true})));
    await page.reload();await page.waitForFunction(()=>document.querySelector('#gate-message').textContent.includes('власнику'));
    assert.equal(await page.locator('#club').isVisible(),false);
    await page.evaluate(()=>sessionStorage.setItem('mock',JSON.stringify({member:'approved'})));
    await page.reload();await page.locator('#club').waitFor({state:'visible'});
    await page.waitForFunction(()=>document.querySelectorAll('#village-rows tr').length===17);
    assert.equal(await page.locator('#nickname').inputValue(),'Богдан');
    assert.equal(await page.locator('#village').inputValue(),'');
    assert.equal(await page.locator('#village option').count(),18);
    assert.equal(await page.locator('#answer').isDisabled(),true);
    await page.locator('#village').selectOption('orynin');
    await page.locator('#consent').check();
    await page.locator('#settings button[type=submit]').click();
    await page.locator('input[name=level][value=medium]').check();
    assert.match(await page.locator('#numbers').innerText(),/29/);
    await page.locator('#answer').fill('26');await page.locator('#answer-form button').click();
    await page.waitForFunction(()=>document.querySelector('#game-status').textContent.includes('Не зовсім'));
    await page.locator('input[name=level][value=hard]').check();
    assert.match(await page.locator('#numbers').innerText(),/44/);
    assert.match(await page.locator('#game-status').innerText(),/2/);
    await page.locator('#answer').fill('58');await page.locator('#answer-form button').click();
    await page.waitForFunction(()=>document.querySelector('#player-rows').textContent.includes('Богдан'));
    assert.equal(await page.locator('#answer').isDisabled(),true);
    assert.equal(await page.locator('#village').isDisabled(),true);
    assert.equal(await page.locator('input[name=level][value=easy]').isDisabled(),true);
    assert.equal(await page.locator('#player-rows tr').count(),1);
    assert.equal(await page.locator('#rank-difficulty').inputValue(),'all');
    // Only the completed hard puzzle appears in that level and in overall.
    // Changing the ranking filter never changes the game or awards any points.
    for(const difficulty of ['easy','medium']){
      await page.locator('#rank-difficulty').selectOption(difficulty);
      await page.waitForFunction(()=>!document.querySelector('#players-empty').hidden&&document.querySelectorAll('#village-rows tr').length===17);
      assert.equal(await page.locator('#player-rows tr').count(),0);
      assert.match(await page.locator('#village-rows tr').first().locator('td:nth-child(3)').innerText(),/0/);
    }
    await page.locator('#rank-difficulty').selectOption('hard');
    await page.waitForFunction(()=>document.querySelector('#player-rows').children.length===1&&document.querySelectorAll('#village-rows tr').length===17);
    assert.match(await page.locator('#village-rows tr').first().locator('td:nth-child(3)').innerText(),/1/);
    await page.locator('#rank-difficulty').selectOption('all');
    await page.waitForFunction(()=>document.querySelector('#player-rows').children.length===1);
    await page.locator('#period').selectOption('month');
    await page.waitForFunction(()=>document.querySelector('#player-rows').children.length===1);
    await page.reload();await page.locator('#club').waitFor({state:'visible'});
    assert.equal(await page.locator('#answer').isDisabled(),true);
    await page.waitForFunction(()=>document.querySelectorAll('#village-rows tr').length===17);
    for(const width of [320,390,640,768,1024,1440]){
      await page.setViewportSize({width,height:840});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'page overflow at '+width);
      assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('.scroll')).every(el=>el.scrollWidth<=el.clientWidth+1)),true,'ranking overflow at '+width);
      assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('.level')).every(el=>el.getBoundingClientRect().height>=48)),true,'small difficulty control at '+width);
    }
    await page.setViewportSize({width:390,height:844});
    if(process.env.CLUB_SCREENSHOT)await page.screenshot({path:process.env.CLUB_SCREENSHOT,fullPage:true});
    await page.goto(url+'?lang=en');await page.locator('#club').waitFor({state:'visible'});
    assert.equal(await page.locator('h1').innerText(),'Game club');
    assert.equal(await page.locator('#answer').isDisabled(),true);
    await page.locator('#representation summary').click();page.once('dialog',d=>d.accept());await page.locator('#withdraw').click();
    await page.waitForFunction(()=>document.querySelector('#players-empty').hidden===false);
    assert.equal(await page.locator('#answer').isDisabled(),true);
    await page.locator('a[href="#checkers"]').click();
    await page.locator('#dr-board').waitFor();
    for (const width of [320,390,640,768,1024,1440]) {
      await page.setViewportSize({width,height:844});
      const board=await page.locator('#dr-board').boundingBox();
      const piece=await page.locator('#dr-board .dr-disc').first().boundingBox();
      assert.equal(await page.locator('#dr-board .dr-disc').count(),24);
      assert.ok(Math.abs(board.width-board.height)<1&&piece.width>board.width*0.08&&piece.width<board.width*0.11);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.locator('#dr-start').click();await page.locator('[data-square="40"]').click();
    assert.equal(await page.locator('.target').count(),1);
    await page.locator('.target').click();
    await page.waitForFunction(()=>document.querySelector('[data-square="33"]').dataset.piece==='w'&&document.querySelector('#dr-status').textContent.includes('Your turn'));
    await page.locator('a[href="#chess"]').click();
    await page.locator('#ch-local').click();
    for(const [from,to] of [[53,45],[12,28],[54,38],[3,39]]){
      await page.locator('[data-ch="'+from+'"]').click();
      await page.locator('.target[data-ch="'+to+'"]').click();
    }
    assert.match(await page.locator('#ch-status').innerText(),/Checkmate/);
    await page.locator('[data-rank-link="chess"]').click();
    await page.locator('#lg-lesson summary').click();
    assert.equal(await page.locator('#period').isVisible(),false);
    assert.match(await page.locator('#lg-sample').innerText(),/1279/);
    assert.equal(await page.locator('#lg-sample strong').last().innerText(),'0');
    await page.locator('#lg-same').uncheck();
    assert.equal(await page.locator('#lg-sample strong').last().innerText(),'+1 / +0');
    await page.locator('#lg-result').selectOption('0.5');
    assert.equal(await page.locator('#lg-sample strong').last().innerText(),'+0.5 / +0.5');
    await page.locator('[data-kind="points"]').click();
    assert.equal(await page.locator('#period').isVisible(),true);
    assert.deepEqual(errors,[]);
    console.log('PASS: shared auth storage, signed-out/pending/unavailable states, explicit village selection, answer flow, two rankings, reload, withdrawal, language, shared attempts across difficulties, filtered and overall leaderboards, and mobile/tablet widths (mock database).');
  }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
