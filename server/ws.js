'use strict';
// ===== 最小 WebSocket（RFC 6455）實作：握手、解析客戶端訊框、送出文字訊框 =====
const crypto = require('crypto');
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
function frame(opcode, payload){
  const len = payload.length; let head;
  if(len < 126) head = Buffer.from([0x80|opcode, len]);
  else if(len < 65536){ head = Buffer.alloc(4); head[0] = 0x80|opcode; head[1] = 126; head.writeUInt16BE(len,2); }
  else { head = Buffer.alloc(10); head[0] = 0x80|opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(len),2); }
  return Buffer.concat([head, payload]);
}
// 回傳 conn：{send(obj), close(), ping(), onMessage(text), onClose()}；呼叫端在同一個 tick 內指定 onMessage / onClose
function accept(req, sock, maxLen = 4096){
  const key = req.headers['sec-websocket-key'];
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+crypto.createHash('sha1').update(key+GUID).digest('base64')+'\r\n\r\n');
  const conn = {
    sock, alive:true, onMessage(){}, onClose(){},
    send(obj){ if(conn.alive && !sock.destroyed && sock.writable) sock.write(frame(1, Buffer.from(JSON.stringify(obj)))); },
    ping(){ if(conn.alive && sock.writable) sock.write(frame(9, Buffer.alloc(0))); },
    close(){ if(conn.alive){ conn.alive = false; try{ sock.end(frame(8, Buffer.alloc(0))); }catch{} } }
  };
  let buf = Buffer.alloc(0), frag = [];
  let notified = false;
  const done = () => { if(!notified){ notified = true; conn.alive = false; conn.onClose(); } };      // 不論是誰先關閉，onClose 只通知一次
  sock.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    for(;;){
      if(buf.length < 2) return;
      const fin = !!(buf[0]&0x80), op = buf[0]&0x0f, masked = !!(buf[1]&0x80); let len = buf[1]&0x7f, off = 2;
      if(len === 126){ if(buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if(len === 127){ if(buf.length < 10) return; const L = buf.readBigUInt64BE(2); if(L > 65536n){ sock.destroy(); return; } len = Number(L); off = 10; }
      if(len > maxLen || !masked){ sock.destroy(); return; }                                    // 只接受客戶端遮罩過的小訊息
      if(buf.length < off+4+len) return;
      const mask = buf.subarray(off, off+4), data = Buffer.from(buf.subarray(off+4, off+4+len)); for(let i=0;i<len;i++) data[i] ^= mask[i&3];
      buf = buf.subarray(off+4+len);
      if(op === 8){ conn.close(); return; }
      if(op === 9){ sock.write(frame(10, data)); continue; }
      if(op === 1 || op === 0){ frag.push(data); if(!fin) continue; const text = Buffer.concat(frag).toString('utf8'); frag = []; conn.onMessage(text); }
    }
  });
  sock.on('close', done); sock.on('end', done); sock.on('error', () => { done(); sock.destroy(); });
  return conn;
}
module.exports = {accept, frame};
