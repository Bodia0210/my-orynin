// A 64-cell board, row 0 at the top. Captured men block the rest of that jump sequence.
// Local practice only. The server has its own move validator, opponent and scoring.
(function(root){
  'use strict';
  const start='.'+'b.b.b.b'+'b.b.b.b.'+'.b.b.b.b'+'.'.repeat(16)+'w.w.w.w.'+'.w.w.w.w'+'w.w.w.w.';
  const enemy=c=>c==='w'?'b':'w';
  function moves(board,side,forced=null){
    const captures=[],steps=[];
    for(let i=0;i<64;i++){
      if((forced!=null&&forced!==i)||board[i].toLowerCase()!==side)continue;
      const king=board[i]!==side;
      for(let dr of [-1,1])for(let dc of [-1,1]){
        let victim=null;
        for(let n=1;n<=(king?7:2);n++){
          const r=(i>>3)+n*dr,c=(i%8)+n*dc;
          if(r<0||r>7||c<0||c>7)break;
          const j=r*8+c,p=board[j];
          if(p==='.'){
            if(victim!==null)captures.push([i,j,victim]);
            else if(forced==null&&(king||dr===(side==='w'?-1:1)))steps.push([i,j,null]);
            if(!king)break;
          }else if(victim===null&&p.toLowerCase()===enemy(side))victim=j;
          else break;
        }
      }
    }
    return captures.length?captures:steps;
  }
  function initial(level){
    return {kind:'practice',level,board:start,side:'w',turn:'w',state:'playing',forced:null,quiet:0,history:[],moves:moves(start,'w'),last:null};
  }
  function play(g,[src,dst,cap]){
    const a=g.board.split(''),side=g.turn,man=a[src]===side;
    a[dst]=(side==='w'?dst<8:dst>=56)?side.toUpperCase():a[src];
    a[src]='.';
    if(cap!==null)a[cap]='x';
    let board=a.join(''),again=cap==null?[]:moves(board,side,dst);
    const next={...g,board,last:[src,dst],quiet:cap!=null||man?0:g.quiet+1,history:cap!=null||man?[]:g.history};
    if(again.length)return {...next,moves:again,forced:dst};
    board=board.replaceAll('x','.');
    const turn=enemy(side),legal=moves(board,turn),key=board+turn;
    const draw=next.quiet>=80||next.history.filter(x=>x===key).length>=2;
    return {...next,board,turn,forced:null,moves:legal,history:[...next.history,key],
      state:!legal.length?'won':draw?'draw':'playing',winner:!legal.length?side:null};
  }
  function evaluate(g){
    if(g.state==='won')return g.winner==='b'?10000:-10000;
    if(g.state==='draw')return 0;
    let value=0;
    for(let i=0;i<64;i++){
      const p=g.board[i],side=p.toLowerCase();
      if(side!=='w'&&side!=='b')continue;
      const row=i>>3,col=i%8,dir=side==='b'?1:-1;
      value+=dir*((side===p?100+(dir===1?row:7-row)*4:305)+(col>=2&&col<=5?3:0));
    }
    return value;
  }
  function choose(g){
    if(!g.moves.length||g.state!=='playing')return null;
    if(g.level==='easy')return g.moves[Math.floor(Math.random()*g.moves.length)];
    let visits=0;
    function search(p,depth,alpha,beta){
      if(p.state!=='playing'||(depth<=0&&p.forced===null)||++visits>2800)return evaluate(p);
      const max=p.turn==='b';let score=max?-Infinity:Infinity;
      for(const m of p.moves){
        const next=play(p,m),s=search(next,depth-Number(p.turn!==next.turn),alpha,beta);
        score=max?Math.max(score,s):Math.min(score,s);
        if(max)alpha=Math.max(alpha,score);else beta=Math.min(beta,score);
        if(alpha>=beta||visits>2800)break;
      }
      return score;
    }
    let best=-Infinity,result=g.moves[0];
    for(const m of g.moves){
      const p=play(g,m),score=search(p,(g.level==='hard'?4:2)-Number(p.turn!==g.turn),best,Infinity);
      if(score>best){best=score;result=m}
    }
    return result;
  }
  const engine={initial,moves,play,choose};
  if(typeof module!=='undefined')module.exports=engine;else root.OryninDraughts=engine;
})(typeof window!=='undefined'?window:null);
