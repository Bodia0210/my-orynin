'use strict';
const {initial,moves,play,choose}=require('../checkers-engine.js');
const assert=require('node:assert/strict');
function setup(map,side='w'){
  const board=Array.from({length:64},(_,i)=>map[i]||'.').join('');
  return {...initial('hard'),turn:side,board,moves:moves(board,side)};
}
function step(g,src,dst){
 const m=g.moves.find(m=>m[0]===src&&m[1]===dst);
 assert.ok(m,'expected legal move '+src+' to '+dst);
 return play(g,m);
}
assert.equal(initial('easy').moves.length,7);
let g=setup({42:'w',35:'b',21:'b',46:'w'});
assert.deepEqual(g.moves,[[42,28,35]]);
g=step(g,42,28);assert.equal(g.forced,28);assert.equal(g.turn,'w');
g=step(g,28,14);assert.equal(g.state,'won');assert.equal(g.winner,'w');assert(!g.board.includes('x'));
g=setup({17:'w',10:'b',21:'b'});g=step(g,17,3);
assert.equal(g.board[3],'W');assert.equal(g.forced,3);
assert.deepEqual(g.moves,[[3,30,21],[3,39,21]]);
g=step(g,3,39);assert.equal(g.state,'won');
g=setup({35:'w',44:'b'});assert.equal(step(g,35,53).winner,'w');
g=setup({40:'W',7:'B'});g.quiet=79;assert.equal(step(g,40,33).state,'draw');
g=setup({42:'W',35:'b',49:'b'});g=step(g,42,28);assert.equal(g.forced,null); // No reverse jump through a captured man.
for(const level of ['easy','medium','hard']){
 let g=step(initial(level),40,33);
 for(let n=0;n<60&&g.state==='playing';n++){
  const m=g.turn==='b'?choose(g):g.moves[n%g.moves.length];
  assert.ok(g.moves.includes(m));g=play(g,m);
  assert.equal(g.board.length,64);
  if(g.forced!==null)assert.ok(g.moves.every(m=>m[0]===g.forced&&m[2]!==null));
 }
}
console.log('PASS checkers moves, capture chain, king, draw, CPU levels');
