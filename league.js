/* Glicko example and ranking presentation. Only the database computes real ratings. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const t=(uk,en)=>document.documentElement.lang==='en'?en:uk;
  const fmt=n=>String(n).replace('.',t(',','.'));
  const change=(a,b)=>a+' → '+b+' ('+(b>a?'+':'')+(b-a)+')';
  function rate(r,rd,other,ord,score){
    const q=Math.log(10)/400,g=1/Math.sqrt(1+3*(q*ord/Math.PI)**2);
    const expected=1/(1+10**(-g*(r-other)/400));
    const v=1/(1/rd**2+q**2*g**2*expected*(1-expected));
    return [r+v*q*g*(score-expected),Math.max(30,Math.sqrt(v))];
  }
  function sample(){
    const a=$('lg-a'),b=$('lg-b'),s=Number($('lg-result').value),same=$('lg-same').checked;
    const output=$('lg-sample');output.replaceChildren();
    if([a,b].some(e=>!e.validity.valid||e.value==='')){
      output.textContent=t('Введіть два цілі числа від 0 до 4000.','Enter two integers from 0 to 4000.');return;
    }
    const A=Number(a.value),B=Number(b.value);
    for(const [title,value] of [
      [t('Ви','You'),change(A,Math.round(rate(A,200,B,200,s)[0]))],
      [t('Суперник','Opponent'),change(B,Math.round(rate(B,200,A,200,1-s)[0]))],
      [t('Ваші бали','Your points'),'+'+fmt(s)],
      [same?t('Спільне село','Shared village'):t('Ваше село / село суперника','Your village / theirs'),same?'0':'+'+fmt(s)+' / +'+fmt(1-s)]
    ]){
      const box=document.createElement('span'),strong=document.createElement('strong');
      strong.textContent=value;box.append(title,strong);output.append(box);
    }
  }
  function report(g){
    const a=g.report[g.side];
    return 'Glicko '+change(a.before,a.after)+' · '+t('Вам +','You +')+fmt(a.points)+' · '+
      (g.report.team?t('Селу +','Village +')+fmt(a.points):t('Одне село, 0 балів у залік села','Same village, 0 village points'));
  }
  const tabs=[...document.querySelectorAll('[data-league]')];
  const kinds=[...document.querySelectorAll('[data-kind]')];
  const qp=new URLSearchParams(location.search);
  let game='all',skill=false,update;
  function refresh(){
    const duel=['chess','checkers'].includes(game);
    $('lg-kind').hidden=!duel;$('lg-lesson').hidden=!duel;
    $('period').parentElement.hidden=skill;
    $('rank-difficulty').parentElement.hidden=skill||game==='chess';
    const titleGame=tabs.find(x=>x.dataset.league===game).textContent;
    document.querySelector('[data-t="players"]').textContent=skill?
      titleGame+' · Glicko':t('Рейтинг гравців','Players');
    document.querySelector('[data-t="villages"]').textContent=t('Рейтинг сіл','Villages');
    document.querySelector('.ranking [data-t="points"]').textContent=skill?t('Рейтинг','Rating'):t('Бали','Points');
    document.querySelector('[data-t="rankCategory"]').textContent=t('Складність','Difficulty');
    document.querySelector('[data-t="rankAll"]').textContent=t('Усі рівні','All levels');
    document.querySelector('[data-t="villageRule"]').textContent=t('Рахуємо учасників, які принесли селу бали. Середнє — бали села на одного такого гравця.','Average is the village total divided by the number of contributing scorers.');
    $('lg-note').textContent=skill?
      t('Гравці змагаються за рейтингом в онлайн-партіях за весь час. Села змагаються за балами. Партії односельців впливають тільки на гравців.','All-time online ratings for players. Villages compete on points. Games within one village count for players only.'):
      game==='daily-sequence'?t('Одна розгадана загадка дає 1 бал гравцю й селу за день.','One solved puzzle earns one daily point for the player and the village.'):
      t('Перемога дає 1 бал, нічия онлайн — по ½. Гра односельців додає бали тільки гравцям.','A win earns 1 point. An online draw earns ½ each. Same-village games count only for players.')+
      (game==='chess'?'':t(' Вибір складності залишає тільки одиночні ігри.',' A specific difficulty includes solo games only.'));
    for(const el of tabs)el.setAttribute('aria-pressed',String(el.dataset.league===game));
    for(const el of kinds)el.setAttribute('aria-pressed',String(el.dataset.kind===(skill?'skill':'points')));
    document.querySelector('.ranking-filters').dataset.size=skill?'none':game==='chess'?'one':'two';
    $('lg-leaders').hidden=true;
  }
  function select(key,mode){
    game=tabs.some(x=>x.dataset.league===key)?key:'all';
    skill=['chess','checkers'].includes(game)&&mode!=='points';
    refresh();update?.();
  }
  function init(handler){
    $('league-tabs').setAttribute('aria-label',t('Оберіть гру','Choose a game'));
    $('lg-lesson').addEventListener('input',sample);
    for(const el of tabs)el.onclick=()=>select(el.dataset.league);
    for(const el of kinds)el.onclick=()=>select(game,el.dataset.kind);
    document.querySelectorAll('[data-rank-link]').forEach(el=>el.addEventListener('click',()=>select(el.dataset.rankLink)));
    select(qp.get('rank')||((location.hash==='#rankings')?qp.get('game'):null),qp.get('view'));
    if(qp.get('example')==='1')$('lg-lesson').open=true;
    sample();update=handler;
  }
  function leaders(data,villageName){
    const root=$('lg-leaders');root.replaceChildren();root.hidden=!data.players.length;
    for(const [list,title,personal] of [[data.players,t('Лідери серед гравців','Leading players'),true],[data.villages,t('Лідери серед сіл','Leading villages'),false]]){
      const lead=list.filter(x=>x.rank===1&&(!personal||skill||x.points>0));
      const box=document.createElement('div'),label=document.createElement('span'),name=document.createElement('strong'),score=document.createElement('b');
      label.textContent=title;
      name.textContent=lead.length?lead.slice(0,2).map(x=>personal?x.name:villageName(x.village)).join(' · ')+(lead.length>2?' +'+(lead.length-2):''):t('Ще немає балів','No points yet');
      score.textContent=lead.length?fmt(lead[0].points)+(skill&&personal?' Glicko':t(' б.',' pts')):'—';
      box.append(label,name,score);root.append(box);
    }
  }
  function params(){
    return {p_game:game,p_period:skill?'all':$('period').value,
      p_difficulty:skill||game==='chess'?'all':$('rank-difficulty').value,p_skill:skill};
  }
  window.OryninLeague={init,params,rate,leaders,report};
})();
