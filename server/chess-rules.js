'use strict';
// ===== 象棋規則引擎（伺服器端，單一事實來源）=====
// 整盤象棋（mode 'xq'）：9×10 標準象棋。含將軍、飛將、困斃判負、長將判負、三次重複和局、自然限著。
// 半盤暗棋（mode 'bq'）：4×8、32 子蓋著，翻棋定顏色；大吃小、兵吃將、炮隔一子吃、同級互吃。
//   特別規則：① 暗吃：可以直接去吃蓋著的棋子，照大小規則判斷；吃得動就吃掉，吃不動（或對方其實是自己的棋）就失敗：那顆棋被翻開、自己的棋留在原地、回合結束
//             ② 連吃：吃子後若同一顆棋還能再吃，可以繼續吃，也可以選擇結束。
// 棋盤用一維陣列：xq 的格子 = y*9+x（y=0 為黑方底線），bq 的格子 = y*8+x。棋子寫成「顏色+種類」，例如 'rK'、'bC'。
const crypto = require('crypto');
const XW = 9, XH = 10, BW = 8, BH = 4;
const ORTH = [[1,0],[-1,0],[0,1],[0,-1]], DIAG = [[1,1],[1,-1],[-1,1],[-1,-1]];
const other = c => c === 'r' ? 'b' : 'r';

// ---------- 整盤象棋 ----------
function xqInitial(){
  const b = Array(XW*XH).fill(null), back = ['R','H','E','A','K','A','E','H','R'];
  for(let x=0;x<XW;x++){ b[x] = 'b'+back[x]; b[9*XW+x] = 'r'+back[x]; }
  for(const x of [1,7]){ b[2*XW+x] = 'bC'; b[7*XW+x] = 'rC'; }
  for(const x of [0,2,4,6,8]){ b[3*XW+x] = 'bP'; b[6*XW+x] = 'rP'; }
  return b;
}
function xqPseudo(b, color){                                       // 偽合法步：還沒檢查「走完自己的帥／將會不會被吃」
  const out = [];
  for(let i=0;i<XW*XH;i++){
    const p = b[i]; if(!p || p[0] !== color) continue;
    const t = p[1], x = i%XW, y = (i/XW)|0;
    const add = (nx, ny) => { if(nx < 0 || nx >= XW || ny < 0 || ny >= XH) return false; const q = b[ny*XW+nx]; if(q && q[0] === color) return false; out.push([i, ny*XW+nx]); return !q; };
    const palace = (nx, ny) => nx >= 3 && nx <= 5 && (color === 'r' ? ny >= 7 : ny <= 2);
    if(t === 'K'){ for(const [dx,dy] of ORTH) if(palace(x+dx,y+dy)) add(x+dx,y+dy); }
    else if(t === 'A'){ for(const [dx,dy] of DIAG) if(palace(x+dx,y+dy)) add(x+dx,y+dy); }
    else if(t === 'E'){ for(const [dx,dy] of DIAG){ const nx = x+2*dx, ny = y+2*dy; if(nx < 0 || nx >= XW || ny < 0 || ny >= XH) continue;
      if(color === 'r' ? ny < 5 : ny > 4) continue; if(b[(y+dy)*XW+(x+dx)]) continue; add(nx,ny); } }   // 不能過河、塞象眼
    else if(t === 'H'){ for(const [dx,dy] of ORTH){ const lx = x+dx, ly = y+dy; if(lx < 0 || lx >= XW || ly < 0 || ly >= XH || b[ly*XW+lx]) continue;   // 蹩馬腳
      if(dx){ add(x+2*dx,y+1); add(x+2*dx,y-1); } else { add(x+1,y+2*dy); add(x-1,y+2*dy); } } }
    else if(t === 'R'){ for(const [dx,dy] of ORTH){ let nx = x+dx, ny = y+dy; while(add(nx,ny)){ nx += dx; ny += dy; } } }
    else if(t === 'C'){ for(const [dx,dy] of ORTH){ let nx = x+dx, ny = y+dy;
      while(nx >= 0 && nx < XW && ny >= 0 && ny < XH && !b[ny*XW+nx]){ out.push([i, ny*XW+nx]); nx += dx; ny += dy; }          // 不吃子：像車一樣滑動
      nx += dx; ny += dy;                                                                                                       // 越過第一個子（炮架）
      while(nx >= 0 && nx < XW && ny >= 0 && ny < XH){ const q = b[ny*XW+nx]; if(q){ if(q[0] !== color) out.push([i, ny*XW+nx]); break; } nx += dx; ny += dy; } } }
    else if(t === 'P'){ const dy = color === 'r' ? -1 : 1, crossed = color === 'r' ? y <= 4 : y >= 5; add(x,y+dy); if(crossed){ add(x-1,y); add(x+1,y); } }
  }
  return out;
}
function kingsFacing(b){                                           // 飛將：兩個將帥在同一直線上且中間沒有棋子
  let r = -1, k = -1; for(let i=0;i<XW*XH;i++){ if(b[i] === 'rK') r = i; else if(b[i] === 'bK') k = i; }
  if(r < 0 || k < 0 || r%XW !== k%XW) return false;
  for(let i=k+XW;i<r;i+=XW) if(b[i]) return false; return true;
}
function xqInCheck(b, color){
  const k = b.indexOf(color+'K'); if(k < 0) return true;
  for(const [, t] of xqPseudo(b, other(color))) if(t === k) return true; return false;
}
function xqLegal(b, color){
  const out = [];
  for(const m of xqPseudo(b, color)){
    const cap = b[m[1]]; b[m[1]] = b[m[0]]; b[m[0]] = null;
    const ok = !xqInCheck(b, color) && !kingsFacing(b);
    b[m[0]] = b[m[1]]; b[m[1]] = cap; if(ok) out.push(m);
  }
  return out;
}
function xqPerft(b, color, depth){                                 // 測試用：走法數量檢驗（標準開局：44 / 1920 / 79666）
  if(depth === 0) return 1; let n = 0;
  for(const m of xqLegal(b, color)){ const cap = b[m[1]]; b[m[1]] = b[m[0]]; b[m[0]] = null; n += xqPerft(b, other(color), depth-1); b[m[0]] = b[m[1]]; b[m[1]] = cap; }
  return n;
}

// ---------- 半盤暗棋 ----------
const RANK = {K:7, A:6, E:5, R:4, H:3, C:2, P:1};
function bqCanCapture(a, t){                                       // 非炮的吃子規則：大吃小、同級互吃、兵吃將、將不能吃兵
  if(a.t === 'C') return false;
  if(a.t === 'P') return t.t === 'K' || t.t === 'P';
  if(a.t === 'K') return t.t !== 'P';
  return RANK[a.t] >= RANK[t.t];
}
function bqInitial(){
  const set = []; const cnt = {K:1, A:2, E:2, R:2, H:2, C:2, P:5};
  for(const c of ['r','b']) for(const t in cnt) for(let i=0;i<cnt[t];i++) set.push({c, t});
  for(let i=set.length-1;i>0;i--){ const j = crypto.randomInt(i+1); [set[i], set[j]] = [set[j], set[i]]; }      // 洗牌：用密碼學亂數
  return set;
}
// 某一顆明棋 i 的所有走法；capOnly = true 時只列出「吃子」（連吃中使用）
function bqFrom(g, i, color, capOnly){
  const out = [], b = g.board, up = g.up, p = b[i], x = i%BW, y = (i/BW)|0;
  for(const [dx,dy] of ORTH){
    const nx = x+dx, ny = y+dy; if(nx < 0 || nx >= BW || ny < 0 || ny >= BH) continue;
    const j = ny*BW+nx, q = b[j];
    if(!q){ if(!capOnly) out.push([i,j]); }
    else if(!up[j]){ if(p.t !== 'C') out.push([i,j]); }                                                   // 暗吃：可以直接去吃蓋著的棋子（成不成功要等翻開才知道；炮要隔子才能吃）
    else if(q.c !== color && bqCanCapture(p, q)) out.push([i,j]);
  }
  if(p.t === 'C'){                                                                                        // 炮：隔一子吃（炮架可以是暗子；目標若是暗子也能試著吃）
    for(const [dx,dy] of ORTH){
      let nx = x+dx, ny = y+dy;
      while(nx >= 0 && nx < BW && ny >= 0 && ny < BH && !b[ny*BW+nx]){ nx += dx; ny += dy; }
      nx += dx; ny += dy;
      while(nx >= 0 && nx < BW && ny >= 0 && ny < BH){ const j = ny*BW+nx, q = b[j]; if(q){ if(!up[j] || q.c !== color) out.push([i,j]); break; } nx += dx; ny += dy; }
    }
  }
  return out;
}
function bqLegal(g, color){
  if(g.chain >= 0) return bqFrom(g, g.chain, color, true);                                               // 連吃中：只能用同一顆棋繼續吃（結束連吃由 play 特別處理）
  const out = [], b = g.board, up = g.up;
  if(!color){ for(let i=0;i<BW*BH;i++) if(b[i] && !up[i]) out.push([i,i]); return out; }                 // 還沒有人翻過棋：任何一格都只能翻
  for(let i=0;i<BW*BH;i++){
    const p = b[i]; if(!p) continue;
    if(!up[i]){ out.push([i,i]); continue; }                                                              // 翻棋：[i,i]
    if(p.c !== color) continue;
    for(const m of bqFrom(g, i, color, false)) out.push(m);
  }
  return out;
}

// ---------- 對局物件 ----------
function createGame(mode){
  if(mode === 'xq') return {mode, board:xqInitial(), up:null, turn:0, colors:['r','b'], plies:0, noProgress:0, lastMove:null, captured:{r:[], b:[]}, history:[], over:null, check:false};
  return {mode:'bq', board:bqInitial(), up:Array(BW*BH).fill(false), chain:-1, turn:0, colors:[null,null], plies:0, noProgress:0, lastMove:null, captured:{r:[], b:[]}, history:[], over:null, check:false};
}
const colorToMove = g => g.colors[g.turn];
function legal(g){
  if(g.over) return [];
  return g.mode === 'xq' ? xqLegal(g.board, g.colors[g.turn]) : bqLegal(g, g.colors[g.turn]);
}
const posKey = g => g.board.map(p => p ? (typeof p === 'string' ? p : p.c+p.t+(0)) : '..').join('')+g.turn;
function finish(g, winner, reason){ g.over = {winner, reason}; }

function play(g, player, f, t){                                    // 回傳 {ok:true} 或 {ok:false, error}
  if(g.over) return {ok:false, error:'對局已結束'};
  if(player !== g.turn) return {ok:false, error:'還沒輪到你'};
  if(g.mode === 'bq' && g.chain >= 0 && f === t){                                                           // 結束連吃：f === t === 正在連吃的那顆棋
    if(f !== g.chain) return {ok:false, error:'連吃中只能用同一顆棋繼續吃'};
    g.chain = -1; g.turn = 1-player; return bqSettle(g, player);
  }
  const moves = legal(g); if(!moves.some(m => m[0] === f && m[1] === t)) return {ok:false, error:g.chain >= 0 ? '連吃中只能用同一顆棋繼續吃，或結束連吃' : '這步棋不合法'};
  const me = g.colors[player];
  if(g.mode === 'xq'){
    const cap = g.board[t]; g.board[t] = g.board[f]; g.board[f] = null;
    if(cap) g.captured[cap[0]].push(cap[1]);
    g.lastMove = {f, t, cap:cap || null}; g.plies++; g.noProgress = cap ? 0 : g.noProgress+1; g.turn = 1-player;
    const opp = other(me), oppMoves = xqLegal(g.board, opp); g.check = xqInCheck(g.board, opp);
    g.history.push({key:posKey(g), by:me, check:g.check});
    if(!oppMoves.length) finish(g, player, g.check ? 'checkmate' : 'stalemate');                           // 將死或困斃：對手輸
    else {
      const key = g.history[g.history.length-1].key, hits = []; g.history.forEach((h, i) => { if(h.key === key) hits.push(i); });
      if(hits.length >= 3){                                                                                  // 三次重複：長將的一方判負，否則和局
        const cyc = g.history.slice(hits[0]+1), mine = cyc.filter(h => h.by === me), theirs = cyc.filter(h => h.by !== me);
        const meAll = mine.length && mine.every(h => h.check), opAll = theirs.length && theirs.every(h => h.check);
        if(meAll && !opAll) finish(g, 1-player, 'perpetual'); else if(opAll && !meAll) finish(g, player, 'perpetual'); else finish(g, -1, 'repetition');
      } else if(g.noProgress >= 120) finish(g, -1, 'noprogress');                                            // 自然限著：連續 60 回合（120 手）沒有吃子
    }
    return {ok:true};
  }
  // 暗棋
  let flip = false, cap = null, blind = false;
  if(f === t){                                                                                               // 翻棋
    flip = true; g.up[f] = true;
    if(!me){ const c = g.board[f].c; g.colors[player] = c; g.colors[1-player] = other(c); }                  // 第一個翻棋的人，取得翻出來的顏色
  } else {
    const tgt = g.board[t], mover = g.board[f];
    if(tgt && !g.up[t]){                                                                                     // 暗吃：照大小規則判斷
      blind = true;
      const ok = tgt.c !== me && (mover.t === 'C' || bqCanCapture(mover, tgt));                              // 不能吃自己的棋；炮什麼都吃得動，其他棋照大小
      if(!ok){                                                                                               // 失敗：目標被翻開，自己的棋留在原地，回合結束
        g.up[t] = true; g.chain = -1;
        g.lastMove = {f, t, cap:null, flip:true, blind:true, fail:true}; g.plies++; g.noProgress = 0; g.turn = 1-player;
        return bqSettle(g, player);
      }
    }
    cap = tgt || null;
    g.board[t] = mover; g.up[t] = true; g.board[f] = null; g.up[f] = false;
    if(cap) g.captured[cap.c].push(cap.t);
  }
  g.lastMove = {f, t, cap:cap ? cap.c+cap.t : null, flip, blind}; g.plies++; g.noProgress = (cap || flip) ? 0 : g.noProgress+1;
  if(cap){                                                                                                   // 連吃：吃完後同一顆棋還有子可以吃，就讓他繼續（輪次不換）
    const oc = g.colors[1-player];
    if(g.board.some(p => p && p.c === oc) && bqFrom(g, t, me, true).length){ g.chain = t; return {ok:true}; }
  }
  g.chain = -1; g.turn = 1-player; return bqSettle(g, player);
}
function bqSettle(g, player){                                                                                // 一個回合結束後：檢查勝負與和局
  const oc = g.colors[1-player], left = g.board.filter(p => p && p.c === oc).length;
  if(!left) finish(g, player, 'allcaptured');
  else if(!bqLegal(g, oc).length) finish(g, player, 'nomoves');                                              // 對手沒有任何可走的步：輸
  else if(g.noProgress >= 80) finish(g, -1, 'noprogress');
  return {ok:true};
}
function resign(g, player){ if(!g.over) finish(g, 1-player, 'resign'); }
function agreeDraw(g){ if(!g.over) finish(g, -1, 'agreed'); }
function forfeit(g, player, reason){ if(!g.over) finish(g, 1-player, reason || 'disconnect'); }

// 給玩家 p 看的盤面（暗棋的蓋著的棋子不會洩漏身分）
function view(g, p){
  const board = g.mode === 'xq' ? g.board.slice() : g.board.map((q, i) => !q ? null : g.up[i] ? q.c+q.t : '?');
  const mine = g.turn === p && !g.over;
  return {mode:g.mode, board, turn:g.turn, you:p, colors:g.colors.slice(), plies:g.plies, lastMove:g.lastMove, captured:g.captured, check:g.check, chain:g.chain ?? -1,
    legal:mine ? legal(g) : [], over:g.over};
}
module.exports = {createGame, legal, play, resign, agreeDraw, forfeit, view, xqInitial, xqLegal, xqPerft, bqLegal, bqCanCapture, colorToMove, W:{xq:XW, bq:BW}, H:{xq:XH, bq:BH}};
