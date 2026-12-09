// ===== 通訊模組：本地事件匯流排 + 原生 WebSocket 連線（多人模式用）=====
// 訊息格式（JSON）：{ev:'事件名', data:{…}}
//   'note:play'  {midi, vel, inst}      粒子共創的一次演奏（伺服器會附上 id 後轉發給其他人）
//   'welcome'    {id, n, max}           連線成功        'presence' {n}   目前在線人數
//   'full'       {max}                  房間已滿（80 人）
// 伺服器請用專案根目錄的 server.js（node server.js）。沒有伺服器時，connect() 會回傳 'fail'，畫面改用模擬玩家。
const h = {};
let ws = null;
export const net = {
  connected: false,
  on(ev, fn){ (h[ev] ??= []).push(fn); },
  emit(ev, data){
    if(ws && ws.readyState === 1) ws.send(JSON.stringify({ev, data}));
    else console.debug('[net.emit: 未連線，僅本地]', ev, data);
  },
  _dispatch(ev, data){ (h[ev] || []).forEach(f => f(data)); },
  // 依序嘗試多個網址，回傳 'ok' | 'full' | 'fail'
  connect(urls){
    return new Promise(resolve => {
      let i = 0;
      const tryNext = () => {
        if(i >= urls.length) return resolve('fail');
        const url = urls[i++]; let done = false, sock;
        const next = () => { if(done) return; done = true; clearTimeout(timer); try{ sock && sock.close(); }catch{} tryNext(); };
        const timer = setTimeout(next, 1500);
        try{ sock = new WebSocket(url); }catch{ clearTimeout(timer); return tryNext(); }
        sock.onmessage = m => {
          let msg; try{ msg = JSON.parse(m.data); }catch{ return; }
          if(!done && msg.ev === 'welcome'){ done = true; clearTimeout(timer); ws = sock; net.connected = true; resolve('ok'); }
          else if(!done && msg.ev === 'full'){ done = true; clearTimeout(timer); resolve('full'); return; }
          if(ws === sock) net._dispatch(msg.ev, msg.data);
        };
        sock.onerror = next;
        sock.onclose = () => { if(ws === sock){ ws = null; net.connected = false; net._dispatch('disconnect', {}); } else next(); };
      };
      tryNext();
    });
  },
  disconnect(){ if(ws){ const s = ws; ws = null; net.connected = false; try{ s.close(); }catch{} } }
};

// ===== 資料庫接口：第二階段改接 Firebase / Supabase =====
export const db = {
  async submitScore(rec){ /* TODO(PHASE2): supabase.from('scores').insert(rec) */ return rec; },
  async getLeaderboard(title){ /* TODO(PHASE2): select top 10 by song */ return null; },
  async saveProfile(p){ /* TODO(PHASE2): upsert profile */ }
};
