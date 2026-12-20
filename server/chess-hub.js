'use strict';
// ===== 象棋大廳：匹配、房間、對局流程、斷線重連 =====
// 協定（JSON）：客戶端 → 伺服器 {ev, data}；伺服器 → 客戶端 {ev, data}
//   hello{nick,avatar,token?,jwt?}（jwt：Supabase 登入憑證，用來記錄戰績）· queue{mode} · cancel · create{mode} · join{code} · leave
//   move{f,t} · resign · draw · drawReply{accept} · rematch
const crypto = require('crypto');
const R = require('./chess-rules'), S = require('./chess-stats');
const GRACE_MS = 60000, MODES = new Set(['xq','bq']);
const sessions = new Map(), queues = {xq:[], bq:[]}, rooms = new Map();

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const send = (s, ev, data) => { if(s && s.conn && s.conn.alive) s.conn.send({ev, data}); };
const opp = s => s.room ? s.room.players[1-s.idx] : null;

function onlineInfo(){ return {online:[...sessions.values()].filter(s => s.conn && s.conn.alive).length, queue:{xq:queues.xq.length, bq:queues.bq.length}}; }
function pushQueueInfo(){ for(const m of ['xq','bq']) for(const s of queues[m]) send(s, 'queued', {mode:m, waiting:queues[m].length, ...onlineInfo()}); }
function profile(s){ return {nick:s.nick, avatar:s.avatar}; }

function removeFromQueue(s){ for(const m of ['xq','bq']){ const i = queues[m].indexOf(s); if(i >= 0) queues[m].splice(i,1); } s.queueMode = null; }
function newCode(){ for(let i=0;i<200;i++){ const c = String(crypto.randomInt(1000, 10000)); if(!rooms.has(c)) return c; } return null; }

// ---------- 戰績 ----------
function attachIdentity(s, jwt){                                     // 驗證玩家的 Supabase 登入憑證，成功就載入他的戰績（沒有憑證 = 訪客，不計戰績）
  if(!S.enabled() || typeof jwt !== 'string'){ s.ready = s.ready || Promise.resolve(); return; }
  s.ready = (async () => { const id = await S.verify(jwt); if(!id) return; s.uid = id; s.stats = (await S.load([id])).get(id); })().catch(() => {});
}
function pushStats(room){                                            // 開局後把雙方戰績送給雙方（畫面上顯示「對面幾勝幾敗」）
  if(!S.enabled() || !room.seats) return;
  const g = room.game, seats = room.seats.slice(), mode = room.mode;
  Promise.all(seats.map(s => s && s.ready)).then(() => {
    if(room.game !== g) return;
    const rated = !!(seats[0] && seats[1] && seats[0].uid && seats[1].uid && seats[0].uid !== seats[1].uid);
    seats.forEach((s, i) => { const o = seats[1-i]; send(s, 'stats', {mode, rated, you:s && s.uid && s.stats ? s.stats[mode] : null, opp:o && o.uid && o.stats ? o.stats[mode] : null}); });
  });
}
async function settle(room){                                         // 對局結束：把勝負寫進資料庫（每局只會記錄一次）
  const g = room.game; if(!g || !g.over || g.recorded) return; g.recorded = true;
  if(!S.enabled() || !room.seats) return;
  const seats = room.seats.slice(), mode = room.mode; await Promise.all(seats.map(s => s && s.ready));
  const [a, b] = seats;
  if(!(a && b && a.uid && b.uid && a.uid !== b.uid)){ seats.forEach(s => send(s, 'stats', {mode, rated:false, final:true})); return; }   // 有訪客或同一個帳號對打：不計分
  const w = g.over.winner, r = await S.record(mode, a.uid, b.uid, w < 0 ? 'draw' : w === 0 ? 'a' : 'b');
  if(!r){ seats.forEach(s => send(s, 'stats', {mode, rated:true, failed:true, final:true})); return; }
  a.stats ??= S.zero(); b.stats ??= S.zero();
  const pick = x => ({w:x.w, l:x.l, d:x.d, pts:x.pts}); a.stats[mode] = pick(r.a); b.stats[mode] = pick(r.b);
  send(a, 'stats', {mode, rated:true, final:true, delta:r.a.delta, you:a.stats[mode], opp:b.stats[mode]});
  send(b, 'stats', {mode, rated:true, final:true, delta:r.b.delta, you:b.stats[mode], opp:a.stats[mode]});
}

function pushState(room){
  for(const s of room.players) if(s) send(s, 'state', R.view(room.game, s.idx));
  settle(room);
}
function startGame(room, swap){
  if(swap) room.players.reverse();                                  // 再來一局：交換先後手 / 顏色
  else if(crypto.randomInt(2)) room.players.reverse();              // 第一局：隨機決定誰先（xq 的先手是紅方）
  room.players.forEach((s, i) => { s.idx = i; s.room = room; });
  room.game = R.createGame(room.mode); room.draw = -1; room.rematch = [false,false]; room.seats = room.players.slice();
  for(const s of room.players){
    send(s, 'start', {mode:room.mode, you:s.idx, code:room.priv ? room.code : null, opp:profile(room.players[1-s.idx])});
  }
  pushState(room); pushStats(room);
}
function closeRoom(room){ for(const s of room.players) if(s && s.room === room){ s.room = null; s.idx = -1; } rooms.delete(room.code); }

function leave(s, notify = true){
  removeFromQueue(s);
  const room = s.room; if(!room) return;
  const other = opp(s);
  if(room.game && !room.game.over){ R.forfeit(room.game, s.idx, 'resign'); if(other) pushState(room); else settle(room); }          // 對局中離開：算認輸
  if(other && notify) send(other, 'oppLeft', {});
  s.room = null; s.idx = -1;
  if(!other || !other.room || other.room !== room) rooms.delete(room.code);
  else { room.players[room.players.indexOf(s)] = null; room.left = true; }                                       // 對手還在：保留房間讓他看結果
  if(room.players.every(p => !p)) rooms.delete(room.code);
}

function tryMatch(mode){
  const q = queues[mode];
  while(q.length >= 2){
    const a = q.shift(), b = q.shift();
    if(!a.conn || !a.conn.alive){ if(b) q.unshift(b); continue; }
    if(!b.conn || !b.conn.alive){ q.unshift(a); continue; }
    a.queueMode = b.queueMode = null;
    const room = {code:newCode() || 'M'+crypto.randomInt(1e6), mode, players:[a,b], game:null, priv:false, draw:-1, rematch:[false,false]};
    rooms.set(room.code, room); startGame(room, false);
  }
  pushQueueInfo();
}

const handlers = {
  queue(s, d){
    if(!MODES.has(d.mode)) return send(s, 'error', {msg:'不支援的模式'});
    if(s.room && s.room.game && !s.room.game.over) return send(s, 'error', {msg:'你正在對局中'});
    leave(s, true); queues[d.mode].push(s); s.queueMode = d.mode;
    send(s, 'queued', {mode:d.mode, waiting:queues[d.mode].length, ...onlineInfo()}); tryMatch(d.mode);
  },
  cancel(s){ removeFromQueue(s); send(s, 'idle', {}); pushQueueInfo(); },
  create(s, d){
    if(!MODES.has(d.mode)) return send(s, 'error', {msg:'不支援的模式'});
    if(s.room && s.room.game && !s.room.game.over) return send(s, 'error', {msg:'你正在對局中'});
    leave(s, true); const code = newCode(); if(!code) return send(s, 'error', {msg:'房間數量已達上限，請稍後再試'});
    const room = {code, mode:d.mode, players:[s,null], game:null, priv:true, draw:-1, rematch:[false,false]};
    rooms.set(code, room); s.room = room; s.idx = 0; send(s, 'room', {code, mode:d.mode, waiting:true});
  },
  join(s, d){
    const code = clean(d.code, 8), room = rooms.get(code);
    if(s.room && s.room.game && !s.room.game.over) return send(s, 'error', {msg:'你正在對局中'});
    if(!room || !room.priv) return send(s, 'error', {msg:'找不到這個房間號碼'});
    if(room.players[0] === s) return send(s, 'error', {msg:'不能加入自己建立的房間'});
    if(room.players[1] || room.game) return send(s, 'error', {msg:'這個房間已經滿了或已經開始'});
    if(!room.players[0] || !room.players[0].conn || !room.players[0].conn.alive) return send(s, 'error', {msg:'房主已離線'});
    leave(s, true); room.players[1] = s; s.room = room; startGame(room, false);
  },
  leave(s){ leave(s, true); send(s, 'idle', {}); },
  move(s, d){
    const room = s.room; if(!room || !room.game) return;
    const f = Number(d.f), t = Number(d.t); if(!Number.isInteger(f) || !Number.isInteger(t)) return;
    const r = R.play(room.game, s.idx, f, t);
    if(!r.ok) return send(s, 'illegal', {msg:r.error});
    room.draw = -1; pushState(room);
  },
  resign(s){ const room = s.room; if(!room || !room.game || room.game.over) return; R.resign(room.game, s.idx); pushState(room); },
  draw(s){                                                           // 求和
    const room = s.room; if(!room || !room.game || room.game.over || room.draw === s.idx) return;
    const other = opp(s); if(!other) return; room.draw = s.idx; send(other, 'drawOffer', {}); send(s, 'drawSent', {});
  },
  drawReply(s, d){
    const room = s.room; if(!room || !room.game || room.game.over || room.draw < 0 || room.draw === s.idx) return;
    const asker = room.players[room.draw]; room.draw = -1;
    if(d.accept){ R.agreeDraw(room.game); pushState(room); } else send(asker, 'drawDeclined', {});
  },
  rematch(s){
    const room = s.room; if(!room || !room.game || !room.game.over) return;
    const other = opp(s); if(!other){ return send(s, 'error', {msg:'對手已經離開'}); }
    room.rematch[s.idx] = true;
    if(room.rematch[0] && room.rematch[1]) startGame(room, true); else send(other, 'rematchOffer', {});
  }
};

function handle(conn){
  let s = null, tokens = 20, last = Date.now();
  conn.onMessage = text => {
    const now = Date.now(); tokens = Math.min(20, tokens + (now-last)/1000*20); last = now; if(tokens < 1) return; tokens--;
    let m; try{ m = JSON.parse(text); }catch{ return; }
    if(!m || typeof m.ev !== 'string') return; const d = (m.data && typeof m.data === 'object') ? m.data : {};
    if(m.ev === 'hello'){
      if(s) return;
      const old = typeof d.token === 'string' ? sessions.get(d.token) : null;
      if(old){                                                       // 斷線重連：接回原本的對局
        s = old; if(s.conn && s.conn !== conn && s.conn.alive) s.conn.close(); s.conn = conn; clearTimeout(s.dc); s.dc = null; if(!s.uid) attachIdentity(s, d.jwt);
        send(s, 'welcome', {token:s.token, resumed:true, ...onlineInfo()});
        if(s.room && s.room.game){ send(s, 'start', {mode:s.room.mode, you:s.idx, code:s.room.priv ? s.room.code : null, opp:profile(opp(s) || {nick:'（已離開）', avatar:''}), resumed:true}); send(s, 'state', R.view(s.room.game, s.idx)); pushStats(s.room); const o = opp(s); if(o) send(o, 'oppBack', {}); }
        else if(s.room){ send(s, 'room', {code:s.room.code, mode:s.room.mode, waiting:true}); }
        return;
      }
      s = {token:crypto.randomBytes(12).toString('hex'), nick:clean(d.nick, 12) || '玩家', avatar:/^image\/[\w.\-]{1,40}$/.test(String(d.avatar||'')) ? d.avatar : '', conn, room:null, idx:-1, queueMode:null, dc:null};
      attachIdentity(s, d.jwt); sessions.set(s.token, s); send(s, 'welcome', {token:s.token, ...onlineInfo()}); return;
    }
    if(!s) return;
    if(m.ev === 'profile'){ s.nick = clean(d.nick, 12) || s.nick; return; }
    const h = handlers[m.ev]; if(h) h(s, d);
  };
  conn.onClose = () => {
    if(!s || s.conn !== conn) return;
    removeFromQueue(s); pushQueueInfo();
    const room = s.room;
    if(room && room.game && !room.game.over){                        // 對局中斷線：保留 60 秒讓他重連
      const other = opp(s); if(other) send(other, 'oppDisc', {sec:GRACE_MS/1000});
      s.dc = setTimeout(() => { const r = s.room; if(r && r.game && !r.game.over){ R.forfeit(r.game, s.idx, 'disconnect'); pushState(r); } leave(s, true); sessions.delete(s.token); }, GRACE_MS);
    } else { leave(s, true); sessions.delete(s.token); }
  };
}
module.exports = {handle, _state:{sessions, queues, rooms}};
