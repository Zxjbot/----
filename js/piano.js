import {playInstrument, INSTRUMENTS} from './audio.js';
import {net} from './net.js';

// ===== 粒子共創（80 人共創）：沒有琴鍵，敲鍵盤或點擊／觸碰畫面就會彈出鋼琴聲 =====
// 中央是一顆由數千個粒子組成的 3D 球體；每次敲擊會從「落點」產生一圈沿球面擴散的波動，
// 短時間內敲得越多（heat 累積），波動越大、球體越亮越快。
const sec = document.getElementById('piano'), cv = sec.querySelector('canvas'), g = cv.getContext('2d', {alpha:false});
const onlineEl = document.getElementById('online'), hint = document.getElementById('pianoHint');
const modeEl = document.getElementById('jamMode'), instEl = document.getElementById('jamInst'), statusEl = document.getElementById('jamStatus');

// ---------- 音階與按鍵對應（C 大調，C3～C6）----------
const MAJOR = [0,2,4,5,7,9,11], NOTES = []; for(let m=48;m<=84;m++) if(MAJOR.includes((m-48)%12)) NOTES.push(m);
const ROWS = ['1234567890','qwertyuiop','asdfghjkl;','zxcvbnm,./'], ROW_BASE = [12,8,4,0];      // 下排最低、上排最高，由左到右音越高
const keyNote = {}; ROWS.forEach((row,ri) => [...row].forEach((ch,i) => { keyNote[ch] = NOTES[Math.min(NOTES.length-1, ROW_BASE[ri]+i)]; }));
const IGNORE = new Set(['Escape','Tab','Shift','Control','Alt','Meta','CapsLock','ContextMenu','NumLock','ScrollLock','Pause','PrintScreen','Dead','Process','Unidentified']);
const noteOfKey = k => {                                         // 任何按鍵都會發聲：英數鍵有固定音高，其他鍵依按鍵名稱對應到音階
  if(keyNote[k.toLowerCase()] !== undefined) return keyNote[k.toLowerCase()];
  let h = 0; for(const c of k) h = (h*31+c.charCodeAt(0)) >>> 0; return NOTES[h % NOTES.length];
};

// ---------- 狀態 ----------
let W = 0, H = 0, cx = 0, cy = 0, R = 200, raf = 0, active = false, sim = 0, lastT = 0, ang = 0, hue = 200, targetHue = 200, heat = 0, q = 1, dtEma = 16, used = false;
let P = [], waves = [], rings = [], sparks = [];
const pointers = new Map(), HUES = Array.from({length:36}, (_,i) => `hsl(${i*10},90%,66%)`);
const glow = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64,64,0,64,64,64);
  gr.addColorStop(0,'rgba(255,255,255,.9)'); gr.addColorStop(.4,'rgba(255,255,255,.25)'); gr.addColorStop(1,'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0,0,128,128); return c; })();

function sizeCanvas(){
  const r = cv.parentElement.getBoundingClientRect(); W = r.width; H = r.height;
  const dpr = Math.max(1, Math.min(window.devicePixelRatio||1, 2, Math.sqrt(3.6e6/(W*H))));
  cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr); g.setTransform(dpr,0,0,dpr,0,0);
  cx = W/2; cy = H/2; R = Math.min(W,H)*.27;
  const n = Math.min(2600, Math.max(1000, Math.round(W*H/600)));  // 粒子數量：隨畫面大小增加（約 1000～2600 顆）
  if(P.length !== n) P = Array.from({length:n}, () => { const u = Math.random()*2-1, th = Math.random()*6.2832, s = Math.sqrt(1-u*u);
    return {ux:s*Math.cos(th), uy:u, uz:s*Math.sin(th), r:Math.random() < .78 ? .96+Math.random()*.08 : .5+Math.random()*.42, off:Math.random()*70-35, s:1.2+Math.random()*1.8}; });
}

// ---------- 敲擊事件（本地與遠端共用；預留 Socket.io 的接口）----------
const posOfMidi = midi => { const i = NOTES.indexOf(midi), k = i < 0 ? NOTES.length/2 : i+.5; return {sx:k/NOTES.length*W, sy:H*(.3+Math.random()*.4)}; };   // 鍵盤／遠端事件：依音高決定落點（越高越靠右）
function screenDir(sx, sy){                                       // 螢幕座標 → 球體本身座標（考慮球目前的旋轉角度）
  let dx = (sx-cx)/R, dy = (sy-cy)/R, dz; const d2 = dx*dx+dy*dy;
  if(d2 < 1) dz = Math.sqrt(1-d2); else { const l = Math.sqrt(d2); dx /= l; dy /= l; dz = 0; }
  const c = Math.cos(ang), s = Math.sin(ang); return [dx*c-dz*s, dy, dx*s+dz*c];
}
// ----- 樂器與模式（單人／多人）-----
let inst = INSTRUMENTS.includes(localStorage.getItem('mi_jam_inst')) ? localStorage.getItem('mi_jam_inst') : 'piano';
let mode = localStorage.getItem('mi_jam_mode') === 'multi' ? 'multi' : 'solo', simN = 38, connToken = 0;
const INST_FX = {piano:{sp:1, wd:1, sk:1}, guitar:{sp:1.15, wd:.85, sk:1.1}, violin:{sp:.65, wd:1.5, sk:.8}, drums:{sp:1.6, wd:.7, sk:1.5}};   // 不同樂器的波動性格：鼓又快又尖、小提琴又慢又寬

export function triggerNoteEvent(midi, isRemote=false, vel=.8, pos=null, ins=inst){
  const ni = NOTES.indexOf(midi), fx = INST_FX[ins] || INST_FX.piano;
  playInstrument(ins, midi, vel, isRemote ? .35 : 1, ni < 0 ? 0 : ni);
  const now = performance.now()/1000, p = pos || posOfMidi(midi), k = isRemote ? .3 : 1;
  heat = Math.min(3.2, heat + .38*vel*k);                         // 短時間連續敲擊 → heat 累積 → 波動越來越大
  targetHue = ((midi-48)*17) % 360;
  const [bx,by,bz] = screenDir(p.sx,p.sy), amp = Math.min(.95, (.13+.1*vel)*(1+heat*1.5)*(isRemote ? .6 : 1));
  waves.push({t0:now, bx, by, bz, amp, sp:(2.3+heat*.35)*fx.sp, wd:(.3+heat*.06)*fx.wd});
  if(heat > 1.1 && !isRemote) waves.push({t0:now+.12, bx:-bx, by:-by, bz:-bz, amp:amp*.6, sp:2.1*fx.sp, wd:.34*fx.wd});    // 連擊很多時，會從球的另一側回彈一圈
  if(waves.length > 12) waves.splice(0, waves.length-12);
  rings.push({x:p.sx, y:p.sy, t:now, hue:targetHue, a:isRemote ? .3 : .85, r:R*(.45+heat*.12)});
  const n = Math.round(((isRemote ? 3 : 8)+heat*6*k)*fx.sk); for(let i=0;i<n;i++){ const a = Math.random()*6.283, s = 1+Math.random()*(3+heat*1.5);
    sparks.push({x:p.sx, y:p.sy, vx:Math.cos(a)*s, vy:Math.sin(a)*s, life:1, hue:targetHue+Math.random()*40-20, s:1.5+Math.random()*2}); }
  if(sparks.length > 500) sparks.splice(0, sparks.length-500);
  if(!used && !isRemote){ used = true; hint.classList.add('gone'); }
}
function localHit(midi, vel, pos){ triggerNoteEvent(midi,false,vel,pos); net.emit('note:play',{midi, vel:+vel.toFixed(3), inst}); }     // 多人模式時，伺服器會轉發給房內其他人
net.on('note:play', d => { if(mode === 'multi' && d) triggerNoteEvent(d.midi, true, d.vel ?? .6, null, INSTRUMENTS.includes(d.inst) ? d.inst : 'piano'); });

// ---------- 輸入：鍵盤（任何鍵）、滑鼠／觸控（多點、可滑動連彈）----------
window.addEventListener('keydown', e => {
  if(!active || e.repeat || e.ctrlKey || e.metaKey || e.altKey || IGNORE.has(e.key)) return;
  if(e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  e.preventDefault();
  if(e.key === ' ' || e.key === 'Enter'){ [NOTES[0], NOTES[4], NOTES[9]].forEach((m,i) => setTimeout(() => localHit(m, .8, null), i*35)); return; }     // 空白鍵／Enter：彈一串和弦
  localHit(noteOfKey(e.key), .7+Math.random()*.2, null);
});
const idxAt = sx => Math.min(NOTES.length-1, Math.max(0, Math.floor(sx/W*NOTES.length)));
function hitAt(e){ const r = cv.getBoundingClientRect(), sx = e.clientX-r.left, sy = e.clientY-r.top, i = idxAt(sx);
  localHit(NOTES[i], .45+.5*Math.min(1,Math.max(0,sy/H)), {sx,sy}); return i; }     // 越靠右音越高、越靠下力道越重
cv.addEventListener('pointerdown', e => { if(!active) return; pointers.set(e.pointerId, hitAt(e)); try{ cv.setPointerCapture(e.pointerId); }catch{} });
cv.addEventListener('pointermove', e => { if(!pointers.has(e.pointerId)) return; const r = cv.getBoundingClientRect(), i = idxAt(e.clientX-r.left); if(i !== pointers.get(e.pointerId)) pointers.set(e.pointerId, hitAt(e)); });   // 手指滑過畫面連續彈奏
const up = e => pointers.delete(e.pointerId); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

// ---------- 繪製 ----------
function draw(now){
  if(!active) return;
  raf = requestAnimationFrame(draw);
  const dt = Math.min(.05,(now-lastT)/1000 || .016); lastT = now; const t = now/1000;
  dtEma += (dt*1000-dtEma)*.05; q = dtEma > 26 ? Math.max(.4,q-.01) : dtEma < 19 ? Math.min(1,q+.004) : q;     // 掉幀時自動減少粒子數量
  heat *= Math.exp(-dt*.95); if(heat < .005) heat = 0;
  ang += dt*(.14+heat*.55); hue += ((((targetHue-hue)+540)%360)-180)*Math.min(1,dt*4);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = 'rgba(6,9,22,.3)'; g.fillRect(0,0,W,H);
  g.globalCompositeOperation = 'lighter';
  const gl = R*(2.6+heat*.5); g.globalAlpha = .1+Math.min(.35,heat*.16); g.drawImage(glow, cx-gl, cy-gl, gl*2, gl*2);          // 球體外圍光暈
  const c = Math.cos(ang), s = Math.sin(ang), breathe = .03*Math.sin(t*1.3)+heat*.045, ws = [];
  waves = waves.filter(w => { const age = t-w.t0; if(age < 0){ ws.push({bx:w.bx,by:w.by,bz:w.bz,front:0,a:0,iw:1/(w.wd*w.wd),pending:true}); return true; }
    const a = w.amp*Math.exp(-age*1.15); if(a < .004) return false; ws.push({bx:w.bx,by:w.by,bz:w.bz,front:w.sp*age,a,iw:1/(w.wd*w.wd)}); return true; });
  const live = ws.filter(w => !w.pending), count = Math.floor(P.length*q), baseB = Math.round(hue/10);
  for(let i=0;i<count;i++){
    const p = P[i]; let disp = 0;
    for(let k=0;k<live.length;k++){ const w = live[k], dot = p.ux*w.bx+p.uy*w.by+p.uz*w.bz, d = Math.acos(dot > 1 ? 1 : dot < -1 ? -1 : dot)-w.front;
      disp += w.a*Math.exp(-d*d*w.iw)*(.7+.3*Math.cos(d*12)); }                    // 沿球面向外傳播的波
    const x0 = p.ux*c+p.uz*s, z0 = -p.ux*s+p.uz*c, rr = R*(p.r+breathe)*(1+disp), sz = p.s*(1+z0*.35)*(1+disp*3.2)*(1+heat*.12);
    const al = .28+.32*(z0*.5+.5)+disp*1.4; g.globalAlpha = al > 1 ? 1 : al;
    g.fillStyle = HUES[((baseB+Math.round(p.off/10))%36+36)%36];
    g.fillRect(cx+x0*rr-sz/2, cy+p.uy*rr-sz/2, sz, sz);                              // 小方塊粒子
  }
  rings = rings.filter(r => t-r.t < 1.3);
  for(const r of rings){ const k = (t-r.t)/1.3; g.globalAlpha = r.a*(1-k); g.strokeStyle = `hsl(${r.hue},90%,68%)`; g.lineWidth = 3*(1-k)+1; g.beginPath(); g.arc(r.x,r.y,r.r*(.15+k*1.6),0,6.283); g.stroke(); }
  sparks = sparks.filter(p => { p.life -= dt*1.5; if(p.life <= 0) return false; p.vy += .05; p.x += p.vx; p.y += p.vy; g.globalAlpha = p.life; g.fillStyle = `hsl(${p.hue},95%,72%)`; g.fillRect(p.x,p.y,p.s,p.s); return true; });
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

// ---------- 模式切換：單人 / 多人（最多 80 人）與樂器選擇 ----------
const setStatus = t => { statusEl.textContent = t; };
function renderUI(){
  modeEl.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  instEl.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.inst === inst));
}
function stopSim(){ clearInterval(sim); sim = 0; }
function startSim(){                                              // 沒有伺服器時的模擬玩家（各自隨機選樂器）
  stopSim(); simN = 38; onlineEl.hidden = false; onlineEl.textContent = `在線 ${simN}/80（模擬）`;
  sim = setInterval(() => {
    if(!active) return;
    if(Math.random() < .7) triggerNoteEvent(NOTES[Math.floor(Math.random()*NOTES.length)], true, .4+Math.random()*.5, null, INSTRUMENTS[Math.floor(Math.random()*4)]);
    if(Math.random() < .08){ simN = Math.max(20, Math.min(80, simN+(Math.random() < .5 ? -1 : 1))); onlineEl.textContent = `在線 ${simN}/80（模擬）`; }
  }, 380);
}
function wsCandidates(){                                          // 依序嘗試：自訂網址 → 同一個網站的 /ws → 本機 3000 埠（用 Live Server 開頁面、另外跑 server.js 時）
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:', list = [localStorage.getItem('mi_ws'), `${proto}//${location.host}/ws`, `ws://${location.hostname || 'localhost'}:3000/ws`];
  return list.filter((u,i) => u && list.indexOf(u) === i);
}
function applyMode(){
  stopSim(); net.disconnect(); const token = ++connToken;
  if(mode === 'solo'){ onlineEl.hidden = true; setStatus('單人模式：只有你聽得到'); return; }
  onlineEl.hidden = false; onlineEl.textContent = '…'; setStatus('連線中…');
  net.connect(wsCandidates()).then(r => {
    if(token !== connToken || !active || mode !== 'multi'){ if(r === 'ok') net.disconnect(); return; }
    if(r === 'ok') setStatus('多人模式：已連線');
    else if(r === 'full'){ mode = 'solo'; localStorage.setItem('mi_jam_mode','solo'); renderUI(); onlineEl.hidden = true; setStatus('房間已滿（80/80），已改為單人模式'); }
    else { startSim(); setStatus('多人模式：連不上伺服器，目前是模擬玩家（請先執行 node server.js）'); }
  });
}
net.on('welcome', d => { if(mode === 'multi'){ onlineEl.hidden = false; onlineEl.textContent = `在線 ${d.n}/80`; } });
net.on('presence', d => { if(mode === 'multi' && net.connected){ onlineEl.hidden = false; onlineEl.textContent = `在線 ${d.n}/80`; } });
net.on('disconnect', () => { if(active && mode === 'multi'){ startSim(); setStatus('連線中斷，已改用模擬玩家'); } });
modeEl.addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return; b.blur(); if(b.dataset.mode === mode) return;
  mode = b.dataset.mode; localStorage.setItem('mi_jam_mode', mode); renderUI(); if(active) applyMode(); });
instEl.addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return; b.blur(); inst = b.dataset.inst; localStorage.setItem('mi_jam_inst', inst); renderUI(); });

export const piano = {
  enter(){
    active = true; this.resize(); lastT = performance.now(); dtEma = 16; q = 1; heat = 0; waves = []; rings = []; sparks = []; used = false; hint.classList.remove('gone');
    g.fillStyle = '#060916'; g.fillRect(0,0,W,H); cancelAnimationFrame(raf); raf = requestAnimationFrame(draw);
    renderUI(); applyMode();
  },
  leave(){ active = false; pointers.clear(); stopSim(); connToken++; net.disconnect(); cancelAnimationFrame(raf); },
  resize(){ sizeCanvas(); }
};
