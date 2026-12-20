import './i18n.js';
import {getProfile} from './profile.js';
import {net, wsCandidates} from './net.js';
import {getCtx, playTock} from './audio.js';
import * as cloud from './cloud.js';

// ===== 象棋（整盤象棋 / 半盤暗棋）：匹配、房間、對局 =====
// 所有規則由伺服器判斷（server/chess-rules.js）；這裡只負責畫棋盤、點選與顯示。
const $ = id => document.getElementById(id);
const cv = $('cv'), g = cv.getContext('2d'), stage = $('stage'), overlay = $('overlay'), body = document.body;
const CH = {r:{K:'帥',A:'仕',E:'相',R:'俥',H:'傌',C:'炮',P:'兵'}, b:{K:'將',A:'士',E:'象',R:'車',H:'馬',C:'砲',P:'卒'}};
const SIDE = {r:'紅方', b:'黑方'};
const REASON = {checkmate:['你將死了對手','你被將死了'], stalemate:['對手無子可動','你無子可動'], nomoves:['對手無棋可走','你無棋可走'], allcaptured:['你吃光了對手的棋子','你的棋子被吃光了'],
  resign:['對手認輸','你認輸了'], disconnect:['對手離線','你離線太久'], perpetual:['對手長將犯規，判你獲勝','你長將犯規，判負'],
  repetition:['同一局面出現三次，和局'], noprogress:['長時間沒有吃子，和局'], agreed:['雙方同意和局']};
let mode = localStorage.getItem('mi_chess_mode') === 'bq' ? 'bq' : 'xq';
let st = null, opp = {nick:'', avatar:''}, inGame = false, connected = false, queued = false, sel = -1, anim = null, flipAnim = null, flash = '', flashT = 0, oppGone = false, oppDisc = false;
let rematchSent = false, rematchOffered = false, W = 0, H = 0, G = {cs:40, ox:0, oy:0}, reconnecting = false, qStart = 0, qInfo = null, accent = '#b3a2ff', retries = 0;
let wasOver = false, stat = {rated:null, you:null, opp:null};                // stat：伺服器傳來的戰績（rated = 這局是否計分）

const rateOf = r => { const n = r.w+r.l+r.d; return n ? Math.round(r.w/n*100) : 0; };
const fmtRec = r => r ? `${r.w}勝 ${r.l}敗 ${r.d}平・勝率 ${rateOf(r)}%・${r.pts} 分` : '';
const MODE_NAME = {xq:'整盤象棋', bq:'半盤暗棋'};

const XQ_START = (() => { const b = Array(90).fill(null), back = ['R','H','E','A','K','A','E','H','R']; for(let x=0;x<9;x++){ b[x] = 'b'+back[x]; b[81+x] = 'r'+back[x]; }
  for(const x of [1,7]){ b[18+x] = 'bC'; b[63+x] = 'rC'; } for(const x of [0,2,4,6,8]){ b[27+x] = 'bP'; b[54+x] = 'rP'; } return b; })();

// ---------- 版面與座標 ----------
function sizeCanvas(){
  const r = stage.getBoundingClientRect(); W = r.width; H = r.height;
  const dpr = Math.max(1, Math.min(window.devicePixelRatio||1, 2, Math.sqrt(3.6e6/(W*H)))); cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr); g.setTransform(dpr,0,0,dpr,0,0);
  accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || accent;
  if(inGame){ const th = $('hudTop').offsetHeight; $('status').style.top = (th+8)+'px'; $('drawBar').style.top = (th+44)+'px'; }
  const topH = inGame ? $('hudTop').offsetHeight+46 : 10, botH = inGame ? $('hudBottom').offsetHeight+10 : 10, aw = W-16, ah = H-topH-botH, m = st ? st.mode : mode;
  if(m === 'xq'){ const cs = Math.max(16, Math.min(aw/9.2, ah/10.2, 76)); G = {cs, ox:(W-8*cs)/2, oy:topH+(ah-9*cs)/2}; }
  else { const cs = Math.max(20, Math.min(aw/8.2, ah/4.6, 108)); G = {cs, ox:(W-8*cs)/2, oy:topH+(ah-4*cs)/2}; }
}
const curMode = () => st ? st.mode : mode, curYou = () => st ? st.you : 0;
function cellPos(i){
  if(curMode() === 'xq'){ let c = i%9, r = (i/9)|0; if(curYou() === 1){ c = 8-c; r = 9-r; } return {x:G.ox+c*G.cs, y:G.oy+r*G.cs}; }
  const c = i%8, r = (i/8)|0; return {x:G.ox+(c+.5)*G.cs, y:G.oy+(r+.5)*G.cs};
}
function hit(px, py){
  const n = curMode() === 'xq' ? 90 : 32;
  for(let i=0;i<n;i++){ const p = cellPos(i); if(Math.abs(p.x-px) < G.cs*.5 && Math.abs(p.y-py) < G.cs*.5) return i; } return -1;
}

// ---------- 繪製 ----------
const SERIF = '"Noto Serif TC","Songti TC","PMingLiU","Microsoft JhengHei",serif';
function drawBoard(m){
  const {cs, ox, oy} = G; g.lineJoin = 'round';
  if(m === 'xq'){
    g.fillStyle = '#cdac76'; g.beginPath(); g.roundRect(ox-.62*cs, oy-.62*cs, 8*cs+1.24*cs, 9*cs+1.24*cs, 8); g.fill();
    g.strokeStyle = '#4b3c25'; g.lineWidth = Math.max(1, cs*.035);
    for(let r=0;r<10;r++){ g.beginPath(); g.moveTo(ox, oy+r*cs); g.lineTo(ox+8*cs, oy+r*cs); g.stroke(); }
    for(let c=0;c<9;c++){ g.beginPath(); if(c === 0 || c === 8){ g.moveTo(ox+c*cs, oy); g.lineTo(ox+c*cs, oy+9*cs); } else { g.moveTo(ox+c*cs, oy); g.lineTo(ox+c*cs, oy+4*cs); g.moveTo(ox+c*cs, oy+5*cs); g.lineTo(ox+c*cs, oy+9*cs); } g.stroke(); }
    for(const r0 of [0,7]) for(const [a,b] of [[3,5],[5,3]]){ g.beginPath(); g.moveTo(ox+a*cs, oy+r0*cs); g.lineTo(ox+b*cs, oy+(r0+2)*cs); g.stroke(); }
    g.lineWidth = Math.max(2, cs*.07); g.strokeRect(ox, oy, 8*cs, 9*cs);
    g.fillStyle = 'rgba(75,60,37,.7)'; g.font = `${cs*.5}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('楚　河', ox+2*cs, oy+4.5*cs); g.fillText('漢　界', ox+6*cs, oy+4.5*cs);
  } else {
    g.fillStyle = '#cdac76'; g.beginPath(); g.roundRect(ox-.18*cs, oy-.18*cs, 8*cs+.36*cs, 4*cs+.36*cs, 8); g.fill();
    g.strokeStyle = '#4b3c25'; g.lineWidth = Math.max(1, cs*.03);
    for(let r=0;r<=4;r++){ g.beginPath(); g.moveTo(ox, oy+r*cs); g.lineTo(ox+8*cs, oy+r*cs); g.stroke(); }
    for(let c=0;c<=8;c++){ g.beginPath(); g.moveTo(ox+c*cs, oy); g.lineTo(ox+c*cs, oy+4*cs); g.stroke(); }
    g.lineWidth = Math.max(2, cs*.06); g.strokeRect(ox, oy, 8*cs, 4*cs);
  }
}
function drawPiece(x, y, code, rr, sx = 1){
  g.save(); g.translate(x, y); g.scale(sx, 1);
  g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.arc(0, rr*.08, rr, 0, 6.283); g.fill();
  const down = code === '?', gr = g.createRadialGradient(-rr*.3, -rr*.3, rr*.1, 0, 0, rr);
  if(down){ gr.addColorStop(0, '#7a5d3a'); gr.addColorStop(1, '#503a22'); } else { gr.addColorStop(0, '#f8efd8'); gr.addColorStop(1, '#dac79a'); }
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rr, 0, 6.283); g.fill(); g.strokeStyle = down ? '#2e2113' : '#8a7345'; g.lineWidth = 1.5; g.stroke();
  if(down){ g.strokeStyle = 'rgba(255,230,180,.35)'; g.lineWidth = Math.max(1, rr*.06); g.beginPath(); g.arc(0, 0, rr*.72, 0, 6.283); g.stroke(); g.beginPath(); g.arc(0, 0, rr*.4, 0, 6.283); g.stroke(); }
  else {
    const col = code[0] === 'r' ? '#b3262e' : '#232323'; g.strokeStyle = col; g.lineWidth = Math.max(1.2, rr*.07); g.beginPath(); g.arc(0, 0, rr*.83, 0, 6.283); g.stroke();
    g.fillStyle = col; g.font = `bold ${rr*1.08}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(CH[code[0]][code[1]], 0, rr*.05);
  }
  g.restore();
}
function draw(now){
  requestAnimationFrame(draw);
  g.clearRect(0, 0, W, H);
  const m = curMode(), board = st ? st.board : (m === 'xq' ? XQ_START : Array(32).fill('?')), rr = G.cs*(m === 'xq' ? .43 : .42);
  drawBoard(m);
  if(st && st.lastMove){ g.fillStyle = 'rgba(255,208,80,.38)'; for(const i of [st.lastMove.f, st.lastMove.t]){ if(st.lastMove.flip && i === st.lastMove.f && false) continue; const p = cellPos(i); g.beginPath(); if(m === 'xq') g.arc(p.x, p.y, rr*1.08, 0, 6.283); else g.rect(p.x-G.cs/2+2, p.y-G.cs/2+2, G.cs-4, G.cs-4); g.fill(); if(st.lastMove.f === st.lastMove.t) break; } }
  if(st && st.check && st.mode === 'xq' && !st.over){ const k = board.indexOf(st.colors[st.turn]+'K'); if(k >= 0){ const p = cellPos(k), gr = g.createRadialGradient(p.x, p.y, rr*.3, p.x, p.y, rr*1.8); gr.addColorStop(0, 'rgba(255,60,60,.65)'); gr.addColorStop(1, 'rgba(255,60,60,0)'); g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, rr*1.8, 0, 6.283); g.fill(); } }
  const moving = anim && now-anim.t0 < 190 ? anim : null, flipping = flipAnim && now-flipAnim.t0 < 280 ? flipAnim : null; if(anim && !moving) anim = null; if(flipAnim && !flipping) flipAnim = null;
  for(let i=0;i<board.length;i++){
    const code = board[i]; if(!code) continue; if(moving && i === moving.t) continue;
    const p = cellPos(i);
    if(flipping && i === flipping.i){ const k = (now-flipping.t0)/280; drawPiece(p.x, p.y, k < .5 ? '?' : flipping.code, rr, Math.max(.05, Math.abs(Math.cos(k*Math.PI)))); continue; }
    drawPiece(p.x, p.y, code, rr);
  }
  if(moving){ const a = cellPos(moving.f), b = cellPos(moving.t), k = Math.min(1, (now-moving.t0)/190), e = 1-Math.pow(1-k, 3); drawPiece(a.x+(b.x-a.x)*e, a.y+(b.y-a.y)*e-Math.sin(k*Math.PI)*rr*.25, moving.code, rr*1.04); }
  if(st && !st.over && sel >= 0){                                            // 選取與可走位置
    const p = cellPos(sel); g.strokeStyle = accent; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, rr+3, 0, 6.283); g.stroke();
    for(const mv of st.legal){ if(mv[0] !== sel || mv[1] === sel) continue; const q = cellPos(mv[1]); g.beginPath();
      if(board[mv[1]]){ g.strokeStyle = accent; g.lineWidth = 3; g.arc(q.x, q.y, rr+2, 0, 6.283); g.stroke(); } else { g.fillStyle = accent; g.globalAlpha = .9; g.arc(q.x, q.y, G.cs*.11, 0, 6.283); g.fill(); g.globalAlpha = 1; } }
  }
  if(flash && now-flashT > 2600){ flash = ''; renderStatus(); }
}

// ---------- 介面 ----------
const setConn = (t, retry = false) => { $('connState').textContent = t; $('retryBtn').hidden = !retry; };
function lobbyMsg(t){ $('lobbyMsg').textContent = t || ''; }
function renderLobby(){
  document.querySelectorAll('#modeSel button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  $('modeNote').textContent = mode === 'xq' ? '標準象棋：9×10 棋盤，紅方先走，將死或困斃對手即獲勝。' : '暗棋：32 顆棋子全部蓋著，翻棋決定顏色；可以直接去吃蓋著的棋子（吃不動就失敗），吃子後還能連吃。吃光對手或讓對手無棋可走即獲勝。';
  $('matchBtn').textContent = queued ? '取消匹配' : '開始匹配'; $('matchBtn').classList.toggle('primary', !queued);
  for(const id of ['matchBtn','createBtn','joinBtn']) $(id).disabled = !connected;
  if(!queued) $('matchNote').textContent = '和同樣按下匹配的人隨機配對。';
}
function renderStatus(){
  const el = $('status'); if(!st){ el.textContent = ''; return; }
  let t = flash;
  if(!t){
    if(st.over) t = '';
    else if(oppDisc) t = '對手已離線，等待重新連線…';
    else if(st.turn === st.you) t = st.mode === 'bq' && st.plies === 0 ? '你先翻棋' : st.chain >= 0 ? '連吃中：繼續吃，或按「結束連吃」' : (st.check ? '將軍！輪到你' : '輪到你');
    else t = st.mode === 'bq' && st.plies === 0 ? '等待對手翻棋…' : st.chain >= 0 ? '對手連吃中…' : '等待對手…';
  }
  el.textContent = t; el.hidden = !t;
}
function capsHtml(color){
  if(!st || !color) return ''; return st.captured[color].map(t => `<span class="cp ${color}">${CH[color][t]}</span>`).join('');
}
function renderHud(){
  const me = getProfile() || {nick:'', avatar:''}; if(!st) return;
  $('oppNick').textContent = opp.nick; $('oppImg').src = opp.avatar || ''; $('oppImg').hidden = !opp.avatar; $('meNick').textContent = me.nick; $('meImg').src = me.avatar || ''; $('meImg').hidden = !me.avatar;
  const mc = st.colors[st.you], oc = st.colors[1-st.you], first = st.mode === 'xq' && st.you === 0;
  $('meSide').textContent = mc ? SIDE[mc]+(st.mode === 'xq' && mc === 'r' ? '（先手）' : '') : '顏色未定'; $('oppSide').textContent = oc ? SIDE[oc] : '顏色未定';
  const os = stat.opp ? fmtRec(stat.opp) : stat.rated === false ? '訪客（不計戰績）' : '', ms = stat.you ? fmtRec(stat.you) : '';
  $('oppStat').textContent = os; $('oppStat').hidden = !os; $('meStat').textContent = ms; $('meStat').hidden = !ms;
  $('capMe').innerHTML = capsHtml(oc); $('capOpp').innerHTML = capsHtml(mc);                  // 我吃到的是對手顏色的棋子
  const my = st.turn === st.you && !st.over; $('hudBottom').classList.toggle('turn', my); $('hudTop').classList.toggle('turn', !my && !st.over);
  $('chainBtn').hidden = !(st.mode === 'bq' && st.chain >= 0 && my);
  $('drawBtn').hidden = $('resignBtn').hidden = st.over; $('rematchBtn').hidden = !st.over; $('rematchBtn').disabled = oppGone || rematchSent;
  $('rematchBtn').textContent = rematchSent ? '等待對手…' : rematchOffered ? '對手想再來一局，接受' : '再來一局';
  renderStatus();
}
function ptsText(){                                                           // 結算畫面的積分說明：[積分那行, 戰績那行]
  if(stat.rated === null) return ['', ''];
  if(stat.failed) return ['戰績記錄失敗，這局沒有計分', ''];
  if(!stat.final) return stat.rated ? ['正在記錄戰績…', ''] : ['本局不計戰績', ''];
  if(!stat.rated) return ['本局不計戰績', ''];
  const d = stat.delta || 0; return [`積分 ${d > 0 ? '+' : ''}${d}（目前 ${stat.you ? stat.you.pts : 0} 分）`, fmtRec(stat.you)];
}
function showResult(){
  const o = st.over, draw = o.winner < 0, win = o.winner === st.you, rs = REASON[o.reason] || [''];
  const title = draw ? '和局' : win ? '你贏了' : '你輸了', why = rs.length === 1 ? rs[0] : rs[win ? 0 : 1];
  overlay.hidden = false; overlay.replaceChildren();
  const p = document.createElement('div'); p.className = 'panel';
  p.innerHTML = `<h2></h2><p class="sub"></p><p class="sub" id="rmPts"></p><p class="np" id="rmRec"></p><p class="np" id="rmNote"></p><div class="acts"><button type="button" class="primary" id="rmAgain"></button><button type="button" id="rmView">看棋盤</button><button type="button" id="rmLobby">回大廳</button></div>`;
  p.querySelector('h2').textContent = title; p.querySelector('.sub').textContent = why;
  const again = p.querySelector('#rmAgain'); again.textContent = '再來一局'; again.disabled = oppGone || rematchSent;
  again.onclick = () => { net.emit('rematch', {}); rematchSent = true; again.disabled = true; again.textContent = '等待對手…'; renderHud(); };
  const pt = ptsText(); p.querySelector('#rmPts').textContent = pt[0]; p.querySelector('#rmRec').textContent = pt[1]; p.querySelector('#rmPts').hidden = !pt[0]; p.querySelector('#rmRec').hidden = !pt[1];
  p.querySelector('#rmNote').textContent = oppGone ? '對手已經離開' : rematchOffered ? '對手想再來一局' : '';
  p.querySelector('#rmView').onclick = () => { overlay.hidden = true; };
  p.querySelector('#rmLobby').onclick = leaveToLobby; overlay.append(p);
}
function say(t){ flash = t; flashT = performance.now(); renderStatus(); }

function enterGame(d){
  inGame = true; opp = d.opp || {nick:'', avatar:''}; mode = d.mode; st = null; sel = -1; anim = flipAnim = null; oppGone = oppDisc = rematchSent = rematchOffered = wasOver = false; queued = false; stat = {rated:null, you:null, opp:null};
  body.classList.add('playing'); overlay.hidden = true; $('drawBar').hidden = true; $('roomWait').hidden = true; lobbyMsg(''); renderLobby(); sizeCanvas();
}
function leaveToLobby(){
  if(inGame && st && !st.over && !confirm('離開對局會算認輸，確定要離開嗎？')) return;
  net.emit('leave', {}); backToLobby('');
}
function backToLobby(msg){
  inGame = false; st = null; sel = -1; anim = flipAnim = null; queued = false; body.classList.remove('playing'); overlay.hidden = true; $('drawBar').hidden = true; $('roomWait').hidden = true;
  renderLobby(); lobbyMsg(msg); sizeCanvas(); refreshBoards();
}
function onState(s){
  const prev = st; st = s; sel = (s.mode === 'bq' && s.chain >= 0 && s.turn === s.you && !s.over) ? s.chain : -1;          // 連吃中：自動選取正在連吃的那顆棋
  if(prev && s.plies > prev.plies && s.lastMove){
    const m = s.lastMove, now = performance.now();
    if(m.flip){ flipAnim = {i:m.t, code:s.board[m.t], t0:now}; playTock('flip'); if(m.fail) say('暗吃失敗：吃不動，棋子被翻開了'); }
    else { anim = {f:m.f, t:m.t, code:s.board[m.t], t0:now}; playTock(m.cap ? 'capture' : 'move'); if(m.blind && m.cap) say('暗吃成功！'); }
    if(s.check && s.mode === 'xq') setTimeout(() => playTock('check'), 160);
  }
  $('drawBar').hidden = true;
  if(s.over && !wasOver){ wasOver = true; setTimeout(() => { playTock(s.over.winner < 0 ? 'move' : s.over.winner === s.you ? 'win' : 'lose'); showResult(); }, prev ? 450 : 0); }
  if(!s.over) wasOver = false;
  renderHud();
}

// ---------- 我的戰績與排行榜（直接從 Supabase 讀取，所有人都看得到）----------
let lbMode = mode, lbState = 'loading', boards = {xq:[], bq:[]}, mine = {xq:null, bq:null}, myRank = {xq:0, bq:0}, lbTimer = 0;
const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text !== undefined) e.textContent = text; return e; };
function renderBoard(){
  document.querySelectorAll('#lbSel button').forEach(b => b.classList.toggle('on', b.dataset.lb === lbMode));
  const ms = $('myStat'), box = $('lbList'); ms.replaceChildren(); box.replaceChildren();
  if(lbState !== 'ok'){ const t = lbState === 'loading' ? '讀取中…' : lbState === 'off' ? '需要連上雲端才看得到戰績' : '暫時讀不到戰績，請稍後再試'; ms.append(el('p', 'np', t)); box.append(el('p', 'np', t)); return; }
  for(const m of ['xq','bq']) ms.append(el('p', 'np', mine[m] ? `${MODE_NAME[m]}：${fmtRec(mine[m])}（第 ${myRank[m]} 名）` : `${MODE_NAME[m]}：還沒有對局紀錄`));
  const uid = cloud.myId(), rows = boards[lbMode] || [];
  if(!rows.length) return void box.append(el('p', 'np', '還沒有人上榜，快去對戰吧！'));
  rows.forEach((r, i) => {
    const row = el('div', 'lbrow' + (i === 0 ? ' top' : '') + (r.user_id === uid ? ' me' : '')), im = el('img'); im.alt = ''; im.src = r.profiles && r.profiles.avatar || ''; im.hidden = !im.src;
    const rec = {w:r.wins, l:r.losses, d:r.draws};
    row.append(el('span', 'rk', String(i+1)), im, el('span', 'nm', r.profiles && r.profiles.nick || '?'), el('span', 'lv', `${r.points} 分　${r.wins}勝${r.losses}敗${r.draws}平　${rateOf(rec)}%`)); box.append(row);
  });
}
async function refreshBoards(){
  if(!cloud.cloudEnabled){ lbState = 'off'; return renderBoard(); }
  try{
    if(!(await cloud.ready())){ lbState = 'off'; return renderBoard(); }
    const c = cloud.db(), uid = cloud.myId();
    await Promise.all(['xq','bq'].map(async m => {
      const top = await c.from('chess_stats').select('user_id,wins,losses,draws,points,profiles(nick,avatar)').eq('mode', m).order('points', {ascending:false}).order('wins', {ascending:false}).limit(10);
      if(top.error) throw top.error; boards[m] = top.data;
      const me = await c.from('chess_stats').select('wins,losses,draws,points').eq('mode', m).eq('user_id', uid).maybeSingle();
      if(me.error) throw me.error; mine[m] = me.data ? {w:me.data.wins, l:me.data.losses, d:me.data.draws, pts:me.data.points} : null;
      if(mine[m]){ const rk = await c.from('chess_stats').select('user_id', {count:'exact', head:true}).eq('mode', m).gt('points', mine[m].pts); myRank[m] = (rk.count || 0) + 1; }
    }));
    lbState = 'ok';
  }catch(e){ console.warn('[雲端] 讀取象棋戰績失敗：', e); lbState = 'error'; }
  renderBoard();
}
const refreshSoon = () => { clearTimeout(lbTimer); lbTimer = setTimeout(refreshBoards, 400); };
document.querySelectorAll('#lbSel button').forEach(b => b.addEventListener('click', () => { b.blur(); lbMode = b.dataset.lb; renderBoard(); }));
lbMode = mode; renderBoard(); refreshBoards();
cloud.ready().then(ok => { if(ok){ try{ cloud.db().channel('chess-live').on('postgres_changes', {event:'*', schema:'public', table:'chess_stats'}, refreshSoon).subscribe(); }catch(e){ console.warn('[雲端] 排行榜即時更新未啟用：', e); } } });
setInterval(() => { if(!inGame && !document.hidden) refreshBoards(); }, 30000);                      // 保險：每 30 秒更新一次

// ---------- 連線 ----------
async function hello(){                                                       // 連線自我介紹：附上 Supabase 登入憑證，伺服器驗證後才會幫你記錄戰績
  const me = getProfile(); let jwt;
  try{ if(await Promise.race([cloud.ready(), new Promise(r => setTimeout(() => r(false), 4000))])){ const {data} = await cloud.db().auth.getSession(); jwt = data && data.session ? data.session.access_token : undefined; } }catch{}
  return {nick:me ? me.nick : '玩家', avatar:me ? me.avatar : '', token:sessionStorage.getItem('mi_chess_token') || undefined, jwt};
}
async function connect(){
  const me = getProfile(); if(!me){ setConn('請先建立你的資料'); window.addEventListener('profile:change', () => connect(), {once:true}); return; }
  setConn('連線中…'); const r = await net.connect(wsCandidates('/chess'), await hello());
  if(r === 'ok'){ retries = 0; return; }
  connected = false; renderLobby();
  if(inGame && retries++ < 20){ setConn('連線中斷，重新連線中…'); setTimeout(connect, 2000); return; }
  setConn('連不上伺服器（請先執行 node server.js，或使用部署後的網址）', true);
}
net.on('welcome', d => {
  sessionStorage.setItem('mi_chess_token', d.token); connected = true; retries = 0; setConn(`已連線（線上 ${d.online} 人）`); renderLobby();
  if(!d.resumed && inGame){ backToLobby('連線逾時，這場對局已結束'); }
});
net.on('disconnect', () => { connected = false; renderLobby(); if(inGame){ setConn('連線中斷，重新連線中…'); retries = 0; setTimeout(connect, 1200); } else { queued = false; renderLobby(); setConn('連線中斷', true); } });
net.on('queued', d => { queued = true; qInfo = d; if(!qStart) qStart = Date.now(); renderLobby(); updateQueueNote(); });
net.on('idle', () => { queued = false; qStart = 0; $('roomWait').hidden = true; renderLobby(); });
net.on('room', d => { $('roomWait').hidden = false; $('roomCode').textContent = d.code; lobbyMsg(''); });
net.on('start', d => { qStart = 0; enterGame(d); });
net.on('state', onState);
net.on('stats', d => {                                                          // 戰績：開局時＝雙方目前戰績；結束後（final）＝更新後的戰績與這局的分數變化
  if(!inGame || (st && d.mode !== st.mode)) return;
  const first = stat.rated === null; stat = {...stat, ...d};
  renderHud(); sizeCanvas();
  if(first && d.rated === false && !d.final) say('本局不計戰績（有人還沒建立資料或沒有登入）');
  if(d.final){ if(st && st.over && !overlay.hidden) showResult(); setTimeout(refreshBoards, 600); }
});
net.on('illegal', d => { say(d.msg || '這步棋不合法'); sel = -1; });
net.on('error', d => { if(inGame) say(d.msg); else lobbyMsg(d.msg); });
net.on('drawOffer', () => { if(st && !st.over) $('drawBar').hidden = false; });
net.on('drawSent', () => say('已向對手求和'));
net.on('drawDeclined', () => say('對手拒絕了求和'));
net.on('oppLeft', () => { oppGone = true; renderHud(); if(st && st.over) showResult(); });
net.on('oppDisc', () => { oppDisc = true; renderStatus(); });
net.on('oppBack', () => { oppDisc = false; renderStatus(); });
net.on('rematchOffer', () => { rematchOffered = true; renderHud(); if(st && st.over && !overlay.hidden) showResult(); });
function updateQueueNote(){ if(!queued || !qInfo) return; $('matchNote').textContent = `配對中… 已等待 ${Math.floor((Date.now()-qStart)/1000)} 秒（${qInfo.waiting} 人排隊，${qInfo.online} 人在線）`; }
setInterval(updateQueueNote, 1000);

// ---------- 操作 ----------
document.querySelectorAll('#modeSel button').forEach(b => b.addEventListener('click', () => { b.blur(); if(queued) return; mode = b.dataset.mode; localStorage.setItem('mi_chess_mode', mode); lbMode = mode; renderLobby(); renderBoard(); sizeCanvas(); }));
$('matchBtn').addEventListener('click', e => { e.currentTarget.blur(); getCtx(); lobbyMsg(''); if(queued){ net.emit('cancel', {}); queued = false; qStart = 0; renderLobby(); } else { qStart = Date.now(); qInfo = null; net.emit('queue', {mode}); $('matchNote').textContent = '配對中…'; } });
$('createBtn').addEventListener('click', () => { getCtx(); lobbyMsg(''); net.emit('create', {mode}); });
function join(){ const code = $('roomIn').value.trim(); if(!/^\d{4}$/.test(code)) return lobbyMsg('請輸入 4 位數的房間號'); getCtx(); lobbyMsg(''); net.emit('join', {code}); }
$('joinBtn').addEventListener('click', join);
$('roomIn').addEventListener('keydown', e => { if(e.key === 'Enter') join(); });
$('roomIn').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0,4); });
$('roomCancel').addEventListener('click', () => { net.emit('leave', {}); $('roomWait').hidden = true; });
$('retryBtn').addEventListener('click', () => connect());
$('chainBtn').addEventListener('click', e => { e.currentTarget.blur(); if(st && st.chain >= 0 && st.turn === st.you) net.emit('move', {f:st.chain, t:st.chain}); });
$('drawBtn').addEventListener('click', e => { e.currentTarget.blur(); net.emit('draw', {}); });
$('resignBtn').addEventListener('click', e => { e.currentTarget.blur(); if(confirm('確定要認輸嗎？')) net.emit('resign', {}); });
$('leaveBtn').addEventListener('click', e => { e.currentTarget.blur(); leaveToLobby(); });
$('rematchBtn').addEventListener('click', () => { net.emit('rematch', {}); rematchSent = true; renderHud(); });
$('drawYes').addEventListener('click', () => { net.emit('drawReply', {accept:true}); $('drawBar').hidden = true; });
$('drawNo').addEventListener('click', () => { net.emit('drawReply', {accept:false}); $('drawBar').hidden = true; });
cv.addEventListener('pointerdown', e => {
  getCtx(); if(!st || st.over || st.turn !== st.you) return;
  const r = cv.getBoundingClientRect(), i = hit(e.clientX-r.left, e.clientY-r.top); if(i < 0) return sel = -1;
  const moves = st.legal;
  if(sel >= 0 && moves.some(m => m[0] === sel && m[1] === i && m[0] !== m[1])){ net.emit('move', {f:sel, t:i}); sel = -1; return; }
  if(moves.some(m => m[0] === i && m[1] === i)){ net.emit('move', {f:i, t:i}); sel = -1; return; }          // 暗棋：翻棋
  sel = moves.some(m => m[0] === i && m[1] !== i) ? i : -1;
});
const modal = $('modal');
$('help').addEventListener('click', () => { modal.hidden = false; }); $('modalClose').addEventListener('click', () => { modal.hidden = true; });
modal.addEventListener('pointerdown', e => { if(e.target === modal) modal.hidden = true; });
window.addEventListener('keydown', e => { if(e.key === 'Escape') modal.hidden = true; });
window.addEventListener('resize', sizeCanvas);
window.addEventListener('profile:change', () => { renderHud(); });
document.addEventListener('touchmove', e => { if(!e.target.closest('#side,.pbox,.box,input')) e.preventDefault(); }, {passive:false});
['gesturestart','dblclick'].forEach(ev => document.addEventListener(ev, e => e.preventDefault()));
window.addEventListener('pointerdown', () => getCtx(), {once:true});

if(location.search.includes('debug')) window.__chess = {cellPos, state:() => st};                  // 自動測試用的唯讀工具（網址加 ?debug 才會出現）
renderLobby(); sizeCanvas(); requestAnimationFrame(draw); connect();
