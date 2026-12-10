// ===== 音樂互動站伺服器（零依賴，不需要 npm install）=====
// 啟動：node server.js   → 開啟 http://localhost:3000
// 功能：① 提供專案靜態檔案  ② /ws 多人演奏房間：最多 80 人，同步所有人的「粒子共創」演奏
// 之後若要改用 Socket.io，只需要替換 js/net.js 的連線部分，事件名稱（note:play / presence）可以沿用。
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const PORT = process.env.PORT || 3000, ROOT = __dirname, MAX = 80, INSTS = new Set(['piano','guitar','violin','drums']);
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.mp3':'audio/mpeg','.wav':'audio/wav','.svg':'image/svg+xml','.ico':'image/x-icon'};

const TEXT = new Set(['.html','.js','.css','.json','.svg']), MEDIA = new Set(['.mp3','.wav','.png','.jpg','.jpeg','.webp','.ico']);
const server = http.createServer((req, res) => {
  let p; try{ p = decodeURIComponent(req.url.split('?')[0]); }catch{ res.writeHead(400); return res.end(); }
  if(p === '/health'){ res.writeHead(200, {'Content-Type':'text/plain'}); return res.end('ok'); }              // 給主機平台做健康檢查
  if(p === '/') p = '/index.html';
  const f = path.normalize(path.join(ROOT, p));
  if(!f.startsWith(ROOT) || path.basename(f).startsWith('.') || ['server.js','package.json','package-lock.json','render.yaml','DEPLOY.md'].includes(path.basename(f))){ res.writeHead(404); return res.end('Not found'); }
  fs.stat(f, (e, st) => {
    if(e || !st.isFile()){ res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(f).toLowerCase(), h = {'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': MEDIA.has(ext) ? 'public, max-age=86400' : 'no-cache'};   // 圖片與音樂快取一天，程式碼每次檢查更新
    if(TEXT.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')){ h['Content-Encoding'] = 'gzip'; res.writeHead(200, h); return fs.createReadStream(f).pipe(zlib.createGzip()).pipe(res); }
    h['Content-Length'] = st.size; res.writeHead(200, h); fs.createReadStream(f).pipe(res);
  });
});

// ---------- 最小 WebSocket（RFC 6455）實作 ----------
const clients = new Map(); let nextId = 1;
function frame(opcode, payload){
  const len = payload.length; let head;
  if(len < 126) head = Buffer.from([0x80|opcode, len]);
  else if(len < 65536){ head = Buffer.alloc(4); head[0] = 0x80|opcode; head[1] = 126; head.writeUInt16BE(len,2); }
  else { head = Buffer.alloc(10); head[0] = 0x80|opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(len),2); }
  return Buffer.concat([head, payload]);
}
const sendJSON = (sock, obj) => { if(!sock.destroyed && sock.writable) sock.write(frame(1, Buffer.from(JSON.stringify(obj)))); };
const broadcast = (obj, except) => { for(const s of clients.keys()) if(s !== except) sendJSON(s, obj); };
const presence = () => broadcast({ev:'presence', data:{n:clients.size}});

server.on('upgrade', (req, sock) => {
  if(req.url.split('?')[0] !== '/ws' || !req.headers['sec-websocket-key']){ sock.destroy(); return; }
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
  if(clients.size >= MAX){ sendJSON(sock, {ev:'full', data:{max:MAX}}); sock.end(frame(8, Buffer.alloc(0))); return; }          // 房間已滿
  const id = nextId++, st = {id, tokens:40, last:Date.now(), buf:Buffer.alloc(0), frag:[]}; clients.set(sock, st);
  sendJSON(sock, {ev:'welcome', data:{id, n:clients.size, max:MAX}}); presence();
  const drop = () => { if(clients.delete(sock)) presence(); };
  sock.on('data', chunk => {
    st.buf = Buffer.concat([st.buf, chunk]);
    for(;;){
      const b = st.buf; if(b.length < 2) return;
      const fin = !!(b[0]&0x80), op = b[0]&0x0f, masked = !!(b[1]&0x80); let len = b[1]&0x7f, off = 2;
      if(len === 126){ if(b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if(len === 127){ if(b.length < 10) return; const L = b.readBigUInt64BE(2); if(L > 65536n){ sock.destroy(); return; } len = Number(L); off = 10; }
      if(len > 4096 || !masked){ sock.destroy(); return; }                                   // 只接受客戶端遮罩過的小訊息
      if(b.length < off+4+len) return;
      const mask = b.subarray(off, off+4), data = Buffer.from(b.subarray(off+4, off+4+len)); for(let i=0;i<len;i++) data[i] ^= mask[i&3];
      st.buf = b.subarray(off+4+len);
      if(op === 8){ sock.end(frame(8, Buffer.alloc(0))); return; }
      if(op === 9){ sock.write(frame(10, data)); continue; }
      if(op === 1 || op === 0){ st.frag.push(data); if(!fin) continue; const text = Buffer.concat(st.frag).toString('utf8'); st.frag = []; onMessage(sock, st, text); }
    }
  });
  sock.on('close', drop); sock.on('end', drop); sock.on('error', () => { drop(); sock.destroy(); });
});
function onMessage(sock, st, text){
  const now = Date.now(); st.tokens = Math.min(40, st.tokens+(now-st.last)/1000*40); st.last = now;      // 每人每秒最多 40 個演奏事件（防洗版）
  if(st.tokens < 1) return; st.tokens--;
  let m; try{ m = JSON.parse(text); }catch{ return; }
  if(!m || m.ev !== 'note:play' || !m.data) return;
  const {midi, vel, inst} = m.data;
  if(!Number.isInteger(midi) || midi < 0 || midi > 127 || typeof vel !== 'number' || !(vel >= 0 && vel <= 1) || !INSTS.has(inst)) return;      // 驗證資料
  broadcast({ev:'note:play', data:{midi, vel, inst, id:st.id}}, sock);                        // 轉發給其他所有人（不回傳給自己）
}
setInterval(() => { for(const s of clients.keys()) if(s.writable) s.write(frame(9, Buffer.alloc(0))); }, 30000);   // 定時 ping，清掉斷線的人

server.listen(PORT, () => console.log(`音樂互動站：http://localhost:${PORT}   （多人房間上限 ${MAX} 人）`));
module.exports = server;
