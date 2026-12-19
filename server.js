// ===== 音樂互動站伺服器（零依賴，不需要 npm install）=====
// 啟動：node server.js   → 開啟 http://localhost:3000
// 功能：① 提供專案靜態檔案  ② /ws 多人演奏房間（最多 80 人）  ③ /chess 象棋大廳（匹配、房間、對局）
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const ws = require('./server/ws'), chessHub = require('./server/chess-hub');
const PORT = process.env.PORT || 3000, ROOT = __dirname, MAX = 80, INSTS = new Set(['piano','guitar','violin','drums']);
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.mp3':'audio/mpeg','.wav':'audio/wav','.svg':'image/svg+xml','.ico':'image/x-icon'};
const TEXT = new Set(['.html','.js','.css','.json','.svg']), MEDIA = new Set(['.mp3','.wav','.png','.jpg','.jpeg','.webp','.ico']);
const PRIVATE = ['server.js','package.json','package-lock.json','render.yaml','DEPLOY.md'];                 // 這些檔案與資料夾不提供下載
const PRIVATE_DIRS = ['/server/','/supabase/'];

const server = http.createServer((req, res) => {
  let p; try{ p = decodeURIComponent(req.url.split('?')[0]); }catch{ res.writeHead(400); return res.end(); }
  if(p === '/health'){ res.writeHead(200, {'Content-Type':'text/plain'}); return res.end('ok'); }              // 給主機平台做健康檢查
  if(p === '/') p = '/index.html';
  const f = path.normalize(path.join(ROOT, p));
  if(!f.startsWith(ROOT) || path.basename(f).startsWith('.') || PRIVATE.includes(path.basename(f)) || PRIVATE_DIRS.some(d => (p+'/').startsWith(d))){ res.writeHead(404); return res.end('Not found'); }
  fs.stat(f, (e, st) => {
    if(e || !st.isFile()){ res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(f).toLowerCase(), h = {'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': MEDIA.has(ext) ? 'public, max-age=86400' : 'no-cache'};   // 圖片與音樂快取一天，程式碼每次檢查更新
    if(TEXT.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')){ h['Content-Encoding'] = 'gzip'; res.writeHead(200, h); return fs.createReadStream(f).pipe(zlib.createGzip()).pipe(res); }
    h['Content-Length'] = st.size; res.writeHead(200, h); fs.createReadStream(f).pipe(res);
  });
});

// ---------- /ws：粒子共創多人演奏 ----------
const clients = new Map(); let nextId = 1;
const broadcast = (obj, except) => { for(const c of clients.keys()) if(c !== except) c.send(obj); };
const presence = () => broadcast({ev:'presence', data:{n:clients.size}});
function jamConnect(conn){
  if(clients.size >= MAX){ conn.send({ev:'full', data:{max:MAX}}); conn.close(); return; }                       // 房間已滿
  const id = nextId++, st = {id, tokens:40, last:Date.now()}; clients.set(conn, st);
  conn.send({ev:'welcome', data:{id, n:clients.size, max:MAX}}); presence();
  conn.onClose = () => { if(clients.delete(conn)) presence(); };
  conn.onMessage = text => {
    const now = Date.now(); st.tokens = Math.min(40, st.tokens+(now-st.last)/1000*40); st.last = now;      // 每人每秒最多 40 個演奏事件（防洗版）
    if(st.tokens < 1) return; st.tokens--;
    let m; try{ m = JSON.parse(text); }catch{ return; }
    if(!m || m.ev !== 'note:play' || !m.data) return;
    const {midi, vel, inst} = m.data;
    if(!Number.isInteger(midi) || midi < 0 || midi > 127 || typeof vel !== 'number' || !(vel >= 0 && vel <= 1) || !INSTS.has(inst)) return;
    broadcast({ev:'note:play', data:{midi, vel, inst, id:st.id}}, conn);                                  // 轉發給其他所有人（不回傳給自己）
  };
}

server.on('upgrade', (req, sock) => {
  const url = req.url.split('?')[0];
  if(!req.headers['sec-websocket-key'] || (url !== '/ws' && url !== '/chess')){ sock.destroy(); return; }
  const conn = ws.accept(req, sock);
  if(url === '/ws') jamConnect(conn); else chessHub.handle(conn);
  conn.sock.on('close', () => {});
});
setInterval(() => { for(const c of clients.keys()) c.ping(); }, 30000);                                   // 定時 ping，清掉斷線的人

server.listen(PORT, () => console.log(`音樂互動站：http://localhost:${PORT}   （多人房間上限 ${MAX} 人）`));
module.exports = server;
