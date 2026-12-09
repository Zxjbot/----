import {net} from './net.js';
import {getProfile} from './profile.js';
import * as bgm from './bgm.js';
import * as cloud from './cloud.js';

// ===== 聖誕樹（效能與寫實度升級版）=====
// 功能完全保留：拖曳旋轉、滾輪局部放大／雙擊重設、便條飛行軌跡、點擊檢視、50 字上限、90 秒冷卻。
// 效能重點：① 背景整張預先繪製到離屏 canvas ② 針葉依「深度×顏色」分桶批次繪製 ③ 光暈／彩球／雪花改用預先做好的精靈圖
//          ④ 取消 shadowBlur ⑤ 以時間差 dt 驅動動畫，高更新率螢幕更順 ⑥ 畫布解析度上限 2x，畫面太大時自動降低 ⑦ 偵測掉幀自動減少針葉
const sec = document.getElementById('tree'), cv = sec.querySelector('canvas'), g = cv.getContext('2d', {alpha:false});
const card = document.getElementById('card'), form = document.getElementById('wishForm'), input = document.getElementById('wishInput'), nickEl = document.getElementById('nickInput');
const btn = form.querySelector('button');
const COLORS = ['#ffe27a','#ff9ebb','#8ce0ff','#b8f29b','#ffbe85','#d5b8ff'];
const SEEDS = [['希望明年一切順利','小雪'],['想吃很多很多蛋糕','Momo'],['願世界和平','阿哲'],['期末專題順利過關！','Luna'],['希望家人健康平安',''],['想和喜歡的人一起看雪','星星']];
const MAX_LEN = 50, MAX_NICK = 12, COOLDOWN = 90, NB = 8;
const NC = ['#082b1e','#10563a','#2f8f5b','#f1f8ff','#3a2716'], LW = [2.1,2.1,2.2,2.5,3.4], ORDER = [4,0,1,2,3];

let cdTimer = 0, W = 0, H = 0, DPR = 1, treeH = 0, baseR = 0, cx = 0, topY = 0, groundY = 0, hy = 0, noteSize = 18, sc = 1;
let yaw = .25, velYaw = 0, dragging = false, moved = false, lastX = 0;
let zoom = 1, targetZoom = 1, zoomX = 0, zoomY = 0, panX = 0, panY = 0, targetPanX = 0, targetPanY = 0;
let slots = [], notes = [], snow = [], twk = [], bgTrees = [], snowmen = [], lights = [], nd = null, nn = 0, bk = [], cnt = new Int32Array(NB*5);
let bgc = null, cabin = null, latestTargets = [], raf = 0, active = false, sim = 0, lastT = 0, dtEma = 16, step = 1, fog = [], smoke = [];
const E = v => baseR*(.05 + 1.05*v);                              // 樹冠半徑包絡（針葉、燈、便條共用）

// ---------- 精靈圖（預先繪製，執行時只做 drawImage）----------
function sprite(size, stops){
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
  const gr = x.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2); stops.forEach(([o,col]) => gr.addColorStop(o,col));
  x.fillStyle = gr; x.fillRect(0,0,size,size); return c;
}
const hex = (h,a) => { const n = parseInt(h.slice(1),16); return `rgba(${n>>16},${n>>8&255},${n&255},${a})`; };
const GLOW = COLORS.map(c => sprite(64,[[0,'rgba(255,255,255,.95)'],[.12,hex(c,.95)],[.35,hex(c,.35)],[1,hex(c,0)]]));
const BALL = ['#ff3b4e','#ffd24d','#4db8ff','#c86bff','#f4f4f4','#33d17a'].map(c => { const s = document.createElement('canvas'); s.width = s.height = 48; const x = s.getContext('2d');
  const gr = x.createRadialGradient(17,15,1,24,24,22); gr.addColorStop(0,'#fff'); gr.addColorStop(.3,c); gr.addColorStop(1,'rgba(0,0,0,.6)');
  x.fillStyle = gr; x.beginPath(); x.arc(24,24,22,0,6.283); x.fill(); return s; });
const FLAKE = sprite(32,[[0,'rgba(255,255,255,1)'],[.45,'rgba(255,255,255,.5)'],[1,'rgba(255,255,255,0)']]);
const WARM = sprite(128,[[0,'rgba(255,200,120,.9)'],[.4,'rgba(255,170,80,.3)'],[1,'rgba(255,150,60,0)']]);
const SMOKE = sprite(48,[[0,'rgba(190,205,225,.55)'],[1,'rgba(190,205,225,0)']]);
const STARG = sprite(128,[[0,'rgba(255,245,170,.9)'],[.3,'rgba(255,225,120,.35)'],[1,'rgba(255,220,100,0)']]);

// ---------- 背景小樹、雪人（沿用原設計，改為畫進離屏 canvas）----------
function drawSmallPine(c, {x, y, h, alpha}){
  const w = h*.58, trunkW = Math.max(4,h*.08), trunkH = h*.14;
  c.save(); c.globalAlpha = alpha; c.fillStyle = '#3b2416'; c.fillRect(x-trunkW/2, y-trunkH, trunkW, trunkH);
  for(let i=0;i<4;i++){
    const lyTop = y-trunkH-h*(.88-i*.19), lyBot = y-trunkH-h*(.50-i*.15), lw = w*(.38+i*.21);
    const gr = c.createLinearGradient(x-lw/2,lyTop,x+lw/2,lyBot); gr.addColorStop(0,'#2e8564'); gr.addColorStop(.55,'#175742'); gr.addColorStop(1,'#0c3326');
    c.fillStyle = gr; c.beginPath(); c.moveTo(x,lyTop); c.lineTo(x+lw/2,lyBot); c.quadraticCurveTo(x,lyBot+h*.02,x-lw/2,lyBot); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(232,245,255,.5)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x-lw*.42,lyBot-1); c.lineTo(x,lyTop+(lyBot-lyTop)*.25); c.lineTo(x+lw*.42,lyBot-1); c.stroke();
  }
  c.restore();
}
function drawSnowman(c, {x:sx, y:sy, scale, hat, scarf}){
  const r1 = 25*scale, r2 = 18*scale, r3 = 12.5*scale, y1 = sy-r1*.85, y2 = y1-r1*.78-r2*.75, y3 = y2-r2*.75-r3*.75;
  const ball = (bx,by,br) => { const gr = c.createRadialGradient(bx-br*.35,by-br*.35,br*.15,bx,by,br); gr.addColorStop(0,'#fff'); gr.addColorStop(.75,'#dfeaf7'); gr.addColorStop(1,'#9fbbd9');
    c.fillStyle = gr; c.beginPath(); c.arc(bx,by,br,0,6.283); c.fill(); };
  c.save(); ball(sx,y1,r1); ball(sx,y2,r2); ball(sx,y3,r3);
  c.fillStyle = scarf; c.beginPath(); c.roundRect(sx-r3*.95,y3+r3*.65,r3*1.9,6*scale,3*scale); c.fill(); c.beginPath(); c.roundRect(sx+r3*.25,y3+r3*.75,6*scale,14*scale,3*scale); c.fill();
  c.fillStyle = '#1c2431'; c.beginPath(); c.arc(sx-4.2*scale,y3-2*scale,1.7*scale,0,6.283); c.arc(sx+4.2*scale,y3-2*scale,1.7*scale,0,6.283); c.fill();
  c.fillStyle = '#f27d24'; c.beginPath(); c.moveTo(sx,y3+scale); c.lineTo(sx+11*scale,y3+3.2*scale); c.lineTo(sx,y3+5.2*scale); c.fill();
  c.fillStyle = '#253042'; for(let b=-1;b<=1;b++){ c.beginPath(); c.arc(sx,y2+b*6*scale,1.8*scale,0,6.283); c.fill(); }
  c.translate(sx,y3-r3*.72); c.fillStyle = hat; c.beginPath(); c.arc(0,0,r3*.98,Math.PI,6.283); c.fill();
  c.fillStyle = '#edf7ff'; c.beginPath(); c.roundRect(-r3*1.05,-3*scale,r3*2.1,5.5*scale,2.5*scale); c.fill(); c.beginPath(); c.arc(0,-r3*1.08,4.2*scale,0,6.283); c.fill(); c.restore();
}

// ---------- 寫實夜景背景（只在 resize 時繪製一次）----------
function ridge(b, yBase, amp, f, seed, top, bot){
  b.beginPath(); b.moveTo(0,yBase+60);
  for(let x=0;x<=W+10;x+=8) b.lineTo(x, yBase-amp*(.55+.3*Math.sin(x*f+seed)+.18*Math.sin(x*f*2.3+seed*1.7)+.09*Math.sin(x*f*5.1+seed*.4)+.05*Math.sin(x*f*11+seed)));
  b.lineTo(W,yBase+60); b.closePath();
  const gr = b.createLinearGradient(0,yBase-amp*1.1,0,yBase+8); gr.addColorStop(0,top); gr.addColorStop(1,bot); b.fillStyle = gr; b.fill();
}
function tinyForest(b, y, hmax, col, gap){
  b.fillStyle = col;
  for(let x=-8;x<W+16;x+=gap*(.5+Math.random()*.7)){ const h = hmax*(.45+Math.random()*.7), w = h*.4;
    b.beginPath(); b.moveTo(x,y-h); b.lineTo(x+w,y+2); b.lineTo(x-w,y+2); b.fill(); }
}
function buildBg(){
  const d = Math.min(DPR,2); bgc = document.createElement('canvas'); bgc.width = Math.round(W*d); bgc.height = Math.round(H*d);
  const b = bgc.getContext('2d'); b.scale(d,d);
  let gr = b.createLinearGradient(0,0,0,hy); [[0,'#02040c'],[.4,'#071832'],[.75,'#15375c'],[1,'#3b6b90']].forEach(([o,c]) => gr.addColorStop(o,c));
  b.fillStyle = gr; b.fillRect(0,0,W,hy+2);
  b.save(); b.translate(W*.55,hy*.32); b.rotate(-.42);                                  // 銀河帶
  gr = b.createLinearGradient(0,-hy*.28,0,hy*.28); gr.addColorStop(0,'rgba(140,170,255,0)'); gr.addColorStop(.5,'rgba(170,190,255,.13)'); gr.addColorStop(1,'rgba(140,170,255,0)');
  b.fillStyle = gr; b.fillRect(-W,-hy*.28,W*2,hy*.56); b.restore();
  for(let i=0;i<420;i++){ const br = Math.random(); b.globalAlpha = .25+br*.75; b.fillStyle = br>.93?'#cfe3ff':br>.8?'#fff2d8':'#fff';
    const z = br>.97?2.2:br>.85?1.5:1; b.fillRect(Math.random()*W, Math.pow(Math.random(),1.2)*hy*.93, z, z); }
  b.globalAlpha = 1;
  const mx = W*.2, my = H*.17, mr = Math.max(24,Math.min(W,H)*.052);                   // 月亮與光暈
  gr = b.createRadialGradient(mx,my,mr*.6,mx,my,mr*8); gr.addColorStop(0,'rgba(190,215,255,.32)'); gr.addColorStop(1,'rgba(190,215,255,0)'); b.fillStyle = gr; b.fillRect(mx-mr*8,my-mr*8,mr*16,mr*16);
  gr = b.createRadialGradient(mx-mr*.3,my-mr*.3,mr*.1,mx,my,mr); gr.addColorStop(0,'#fffdf2'); gr.addColorStop(1,'#e9e2c8'); b.fillStyle = gr; b.beginPath(); b.arc(mx,my,mr,0,6.283); b.fill();
  b.fillStyle = 'rgba(130,125,110,.22)'; [[-.35,-.15,.26],[.3,.25,.2],[.0,.5,.14],[.4,-.35,.12]].forEach(([x,y,r]) => { b.beginPath(); b.arc(mx+x*mr,my+y*mr,r*mr,0,6.283); b.fill(); });
  for(let i=0;i<5;i++){ const x = Math.random()*W, y = hy*(.2+Math.random()*.5), w = W*(.15+Math.random()*.2);   // 薄雲
    gr = b.createRadialGradient(x,y,0,x,y,w); gr.addColorStop(0,'rgba(150,175,215,.07)'); gr.addColorStop(1,'rgba(150,175,215,0)'); b.save(); b.translate(x,y); b.scale(1,.18); b.translate(-x,-y); b.fillStyle = gr; b.fillRect(x-w,y-w,w*2,w*2); b.restore(); }
  ridge(b, hy-2, H*.15, .0042, 1.0, '#a8c4e8', '#233b5c'); ridge(b, hy+2, H*.095, .0075, 3.1, '#7899c4', '#16294a');
  gr = b.createLinearGradient(0,hy-50,0,hy+4); gr.addColorStop(0,'rgba(110,165,205,0)'); gr.addColorStop(1,'rgba(130,185,220,.28)'); b.fillStyle = gr; b.fillRect(0,hy-50,W,54);   // 地平線霧氣
  tinyForest(b, hy+6, H*.032*1.4, '#0b1c30', 6); tinyForest(b, hy+14, H*.052, '#071423', 9);
  gr = b.createLinearGradient(0,hy,0,H); gr.addColorStop(0,'#6e90b8'); gr.addColorStop(.55,'#a6c2e0'); gr.addColorStop(1,'#d3e3f3'); b.fillStyle = gr; b.fillRect(0,hy+8,W,H-hy);   // 月光雪原
  for(let k=0;k<6;k++){ const y0 = hy+(groundY-hy)*(.1+k*.17), amp = 5+k*5;
    b.beginPath(); b.moveTo(0,y0+70); for(let x=0;x<=W+10;x+=10) b.lineTo(x, y0+Math.sin(x*.004*(1+k*.3)+k*2)*amp+Math.sin(x*.011+k)*amp*.4); b.lineTo(W,y0+70); b.closePath();
    gr = b.createLinearGradient(0,y0-amp,0,y0+50); gr.addColorStop(0,'rgba(255,255,255,.16)'); gr.addColorStop(1,'rgba(40,75,120,.12)'); b.fillStyle = gr; b.fill(); }
  const cw = Math.max(46,Math.min(84,W*.05)), cxx = W*.7, cyy = hy+(groundY-hy)*.2, ch = cw*.55;   // 遠方小木屋
  b.fillStyle = '#25180f'; b.fillRect(cxx-cw/2,cyy-ch,cw,ch); b.fillRect(cxx+cw*.2,cyy-ch-cw*.42,cw*.12,cw*.42);
  b.fillStyle = '#1a1410'; b.beginPath(); b.moveTo(cxx-cw*.62,cyy-ch); b.lineTo(cxx,cyy-ch-cw*.4); b.lineTo(cxx+cw*.62,cyy-ch); b.fill();
  b.fillStyle = '#eaf3fd'; b.beginPath(); b.moveTo(cxx-cw*.62,cyy-ch); b.lineTo(cxx,cyy-ch-cw*.4); b.lineTo(cxx+cw*.62,cyy-ch); b.lineTo(cxx+cw*.5,cyy-ch-cw*.02); b.lineTo(cxx,cyy-ch-cw*.32); b.lineTo(cxx-cw*.5,cyy-ch-cw*.02); b.fill();
  b.fillStyle = '#ffcf6e'; b.fillRect(cxx-cw*.34,cyy-ch*.78,cw*.2,cw*.17); b.fillRect(cxx+cw*.1,cyy-ch*.78,cw*.2,cw*.17);
  cabin = {wx:cxx-cw*.24, wy:cyy-ch*.7, wx2:cxx+cw*.2, sx:cxx+cw*.26, sy:cyy-ch-cw*.44, w:cw};
  bgTrees.forEach(t => drawSmallPine(b,t)); snowmen.forEach(s => drawSnowman(b,s));
  const sh = b.createRadialGradient(cx,groundY+3,8,cx,groundY+3,baseR*1.3); sh.addColorStop(0,'rgba(10,30,55,.5)'); sh.addColorStop(1,'rgba(10,30,55,0)');
  b.save(); b.translate(cx,groundY+3); b.scale(1,.1); b.translate(-cx,-groundY-3); b.fillStyle = sh; b.fillRect(cx-baseR*1.4,groundY-baseR*1.4,baseR*2.8,baseR*2.8); b.restore();
  b.save(); b.translate(cx+baseR*.95,groundY+10); b.scale(1,.1); const ms = b.createRadialGradient(0,0,4,0,0,baseR*1.15); ms.addColorStop(0,'rgba(8,24,50,.38)'); ms.addColorStop(1,'rgba(8,24,50,0)');
  b.fillStyle = ms; b.fillRect(-baseR*1.4,-baseR*1.4,baseR*2.8,baseR*2.8); b.restore();   // 月光下拉長的樹影
  gr = b.createRadialGradient(W/2,H/2,Math.min(W,H)*.45,W/2,H/2,Math.max(W,H)*.75); gr.addColorStop(0,'rgba(0,0,10,0)'); gr.addColorStop(1,'rgba(0,0,12,.4)'); b.fillStyle = gr; b.fillRect(0,0,W,H);   // 暗角
}

// ---------- 版面與幾何 ----------
function sizeCanvas(){
  const r = cv.parentElement.getBoundingClientRect(); W = r.width; H = r.height;
  DPR = Math.max(1, Math.min(window.devicePixelRatio||1, 2, Math.sqrt(3.6e6/(W*H))));   // 解析度上限 2x，大畫面自動降低
  cv.width = Math.round(W*DPR); cv.height = Math.round(H*DPR); g.setTransform(DPR,0,0,DPR,0,0);
}
function buildNeedles(){
  const arr = [], len0 = 7*sc;
  for(let i=0;i<9;i++){                                      // 9 層枝條，每層放射狀 + 下垂的枝與針葉
    const vb = .04+i*.095, vt = vb+.075, rt = E(vt)*.97, arms = 10+i*2;
    for(let j=0;j<arms;j++){
      const th = (j+Math.random()*.85)/arms*6.2832, sn = Math.sin(th), cs = Math.cos(th);
      arr.push(0,0,topY+vb*treeH, sn*rt, cs*rt, topY+vt*treeH, 4);                       // 枝幹
      for(let q=1;q<=10;q++){
        const s = q/10, r = rt*s, v = vb+(vt-vb)*Math.pow(s,1.4), bx = sn*r, bz = cs*r, by = topY+v*treeH;
        for(let m=0;m<4;m++){
          const sp = (.2+Math.random()*.9)*(m&1?1:-1), dr = .5+Math.random()*.6, L = len0+Math.random()*8*sc;
          const col = (s>.35 && Math.random()<.16) ? 3 : s<.3 ? 0 : s<.62 ? 1 : 2;     // 3=積雪針葉
          arr.push(bx,bz,by, bx+(sn*dr+cs*sp)*L, bz+(cs*dr-sn*sp)*L, by+(.1+Math.random()*.7)*L*.9, col);
        }
      }
    }
  }
  nd = new Float32Array(arr); nn = nd.length;
  bk = Array.from({length:NB*5}, () => new Float32Array(nn/7*4));
}
function layout(){
  sizeCanvas();
  if(!zoomX && !zoomY){ zoomX = W*.5; zoomY = H*.5; }
  cx = W*.5; groundY = Math.max(H*.85, Math.min(H*.90, H-62)); hy = Math.min(H*.66, groundY-H*.2);
  treeH = Math.min(H*.76, 650); topY = Math.max(12, groundY-treeH-10); baseR = treeH*.43; sc = treeH/650;
  noteSize = Math.max(14, Math.min(22, treeH/28));
  twk = Array.from({length:55}, () => ({x:Math.random()*W, y:Math.random()*hy*.8, r:.8+Math.random()*1.2, ph:Math.random()*6.28, sp:.7+Math.random()*1.4}));
  bgTrees = [[.05,.24,158,.9],[.11,.17,112,.74],[.17,.21,136,.82],[.22,.13,86,.62],[.78,.14,92,.65],[.84,.20,130,.8],[.90,.16,106,.72],[.95,.25,165,.92]]
    .map(([x,h,m,a]) => ({x:W*x, y:groundY, h:Math.min(H*h,m), alpha:a}));
  snowmen = [{x:W*.28,y:groundY,scale:.95,hat:'#2b6cb0',scarf:'#c83e37'},{x:W*.73,y:groundY,scale:.72,hat:'#2f855a',scarf:'#d69e2e'}];
  buildBg(); buildNeedles();
  glints = Array.from({length:70}, () => ({x:Math.random()*W, y:hy+14+Math.random()*(H-hy-60), s:1+Math.random()*1.6, ph:Math.random()*6.28, sp:.8+Math.random()*2.4}));
  if(!slots.length){ const total = 110, ga = Math.PI*(3-Math.sqrt(5)); for(let i=0;i<total;i++) slots.push({v:.16+(i/total)*.72, theta:i*ga, used:false}); }
  lights = Array.from({length:132}, (_,i) => { const k = i/132, v = .06+k*.82;
    return {v, theta:k*Math.PI*18, r:E(v)*.96, ci:i%6, ph:i*.45, isBall:i%3===0}; });
  if(!snow.length) snow = Array.from({length:150}, () => ({x:Math.random()*W, y:Math.random()*H, r:.9+Math.random()*2, vy:.35+Math.random()*.75, ph:Math.random()*6.28, layer:Math.random()}));
  fog = Array.from({length:4}, (_,i) => ({x:Math.random()*W, y:groundY-H*(.03+i*.04), w:W*(.5+Math.random()*.4), sp:6+Math.random()*8}));
  smoke = Array.from({length:9}, (_,i) => ({t:i/9}));
}
function project3D(v, theta, r){
  const ang = theta+yaw, x3 = Math.sin(ang)*r, z3 = Math.cos(ang)*r, persp = 1+z3/(baseR*4.5);
  return {x:cx+x3*persp, y:topY+v*treeH, z:z3, scale:persp, front:z3 >= -r*.15};
}
const slotR = s => E(s.v)*1.05;

// pre（雲端便條）：{id, slotIndex, color}，位置與顏色由資料庫決定；沒有 pre 時是本機模式，隨機挑空位
function addNote(text, remote=false, instant=false, nick='', pre=null){
  let slot;
  if(pre){
    slot = slots[pre.slotIndex]; if(!slot || notes.some(n => n.id === pre.id)) return false;
    const old = notes.find(n => n.slot === slot && !n.fadeAt); if(old) removeNote(old);       // 同一格被新便條取代：舊的淡出
  } else {
    const free = slots.filter(s => !s.used); if(!free.length) return false;
    slot = free[Math.floor(Math.random()*free.length)];                                       // 隨機落點
  }
  slot.used = true;
  const startX = remote ? (Math.random()<.5 ? -24+Math.random()*(W*.22) : W*.78+Math.random()*(W*.22+24)) : cx+(Math.random()-.5)*Math.min(W*.4,220);
  const startY = remote ? -20-Math.random()*35 : groundY-10;
  const tg = project3D(slot.v, slot.theta, slotR(slot));
  notes.push({id:pre ? pre.id : undefined, text, nick:String(nick||'').slice(0,MAX_NICK), color:pre ? COLORS[pre.color % COLORS.length] : COLORS[Math.floor(Math.random()*COLORS.length)], slot, rot:(Math.random()-.5)*.36, born:instant?-1e5:performance.now(), dur:1400+Math.random()*300,
    from:{x:startX,y:startY}, ctrl:{x:(startX+tg.x)*.5+(Math.random()-.5)*200, y:Math.min(startY,tg.y)-(80+Math.random()*110)}, trail:[]});
  return true;
}
const removeNote = n => { if(!n.fadeAt) n.fadeAt = performance.now(); };            // 便條被換掉：慢慢淡出（1.2 秒）後移除
function paper(sz, color, sx=1){
  g.save(); g.scale(sx,1); g.fillStyle = 'rgba(0,0,0,.32)'; g.fillRect(-sz/2+1.5,-sz/2+1.5,sz,sz); g.fillStyle = color; g.fillRect(-sz/2,-sz/2,sz,sz);
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.strokeRect(-sz/2,-sz/2,sz,sz);
  g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(-sz/2+3,-sz/2+sz*.36,sz-6,1.5); g.fillRect(-sz/2+3,-sz/2+sz*.62,sz-8,1.5);
  g.fillStyle = '#d93829'; g.beginPath(); g.arc(0,-sz/2+2.2,Math.max(2,sz*.12),0,6.283); g.fill(); g.restore();
}

// ---------- 樹幹與樹根 ----------
// ---------- 樹幹、樹根與雪地互動 ----------
// 樹幹是真正的 3D 圓柱：樹皮溝紋與節瘤會隨旋轉移動；樹根朝四面延伸、半埋在雪裡；樹下有會變厚的積雪堆。
// 雪地互動：點雪地留下腳印與雪粉、點樹或快速轉動會抖落積雪（落地濺雪、積雪變厚並留下凹痕）、彩燈在雪地映出光影、雪面閃爍。
let pile = 0, shake = 0, clumps = [], puffs = [], prints = [], glints = [];
const rng = (() => { let s = 7; return () => (s = s*16807 % 2147483647)/2147483647; })();
const ROOTS = Array.from({length:7}, (_,i) => ({a:i/7*6.283+rng()*.5, len:.26+rng()*.2, th:.034+rng()*.016, dip:.8+rng()*.6, snow:rng()}));
const FURR = Array.from({length:18}, (_,i) => ({a:i/18*6.283+rng()*.3, ph:rng()*6, w:.6+rng()*.9, y0:rng()*.3, y1:.7+rng()*.3}));
const KNOTS = [{a:.6,y:.35,r:.022},{a:2.7,y:.62,r:.03},{a:4.4,y:.48,r:.02}];
const LUMPS = Array.from({length:8}, () => ({a:rng()*6.283, k:rng()}));
const trunkTop = () => topY+treeH*.74, trunkBot = () => groundY+2;
function trunkR(y){                                              // 樹幹半徑：向下漸粗，近地面外擴
  const top = trunkTop(), bot = trunkBot(), k = Math.min(1,Math.max(0,(y-top)/(bot-top)));
  return baseR*(.085+.05*Math.pow(k,1.6)) + baseR*.06*Math.pow(Math.max(0,(y-(bot-treeH*.07))/(treeH*.07)),2);
}
function drawTrunk(){
  const top = trunkTop(), bot = trunkBot();
  g.beginPath();
  for(let y=top;y<=bot;y+=6){ const x = cx-trunkR(y)+Math.sin(y*.09)*.7; y === top ? g.moveTo(x,y) : g.lineTo(x,y); }
  for(let y=bot;y>=top;y-=6) g.lineTo(cx+trunkR(y)+Math.sin(y*.11)*.7, y);
  g.closePath();
  const R = trunkR(bot), lg = g.createLinearGradient(cx-R,0,cx+R,0);
  [[0,'#1b0e06'],[.28,'#7b4d2b'],[.5,'#654023'],[.8,'#3d2413'],[1,'#150a04']].forEach(([o,c]) => lg.addColorStop(o,c));
  g.fillStyle = lg; g.fill(); g.lineCap = 'round';
  for(const f of FURR){                                          // 樹皮溝紋（3D：繞著樹幹轉，只畫朝向鏡頭的那一半）
    const ang = f.a+yaw, vis = Math.cos(ang); if(vis <= .05) continue;
    const xf = Math.sin(ang), ya = top+(bot-top)*f.y0, yb = top+(bot-top)*f.y1;
    const path = off => { g.beginPath(); for(let y=ya;y<=yb;y+=7){ const x = cx+xf*trunkR(y)*.96+Math.sin(y*.07+f.ph)*1.4*vis+off; y === ya ? g.moveTo(x,y) : g.lineTo(x,y); } g.stroke(); };
    g.strokeStyle = `rgba(18,8,3,${.5*vis})`; g.lineWidth = f.w*(.6+vis*.8)*Math.max(.8,sc); path(0);
    if(xf < .35){ g.strokeStyle = `rgba(255,226,190,${.13*vis*(1-xf)})`; g.lineWidth = .9; path(-1.6); }   // 月光自左側打亮的紋路
  }
  for(const k of KNOTS){                                         // 樹節瘤
    const ang = k.a+yaw, vis = Math.cos(ang); if(vis < .25) continue;
    const y = top+(bot-top)*k.y, x = cx+Math.sin(ang)*trunkR(y)*.95, rr = baseR*k.r;
    g.save(); g.translate(x,y); g.scale(Math.max(.3,vis),1); g.fillStyle = '#1d0f07'; g.beginPath(); g.ellipse(0,0,rr*1.2,rr,0,0,6.283); g.fill();
    g.strokeStyle = 'rgba(150,100,60,.7)'; g.lineWidth = 1.2; g.beginPath(); g.ellipse(0,0,rr*1.5,rr*1.25,0,0,6.283); g.stroke(); g.restore();
  }
  g.strokeStyle = 'rgba(214,232,255,.22)'; g.lineWidth = 1.2; g.beginPath();   // 月光邊緣光
  for(let y=top;y<=bot;y+=6){ const x = cx-trunkR(y)+Math.sin(y*.09)*.7+1; y === top ? g.moveTo(x,y) : g.lineTo(x,y); } g.stroke();
  g.fillStyle = 'rgba(236,246,255,.6)';                          // 樹幹上附著的積雪
  for(let i=0;i<6;i++){ const y = top+treeH*.01+i*treeH*.035, w = trunkR(y); g.beginPath(); g.ellipse(cx+(i%2 ? w*.7 : -w*.75),y,3.2,5.5,0,0,6.283); g.fill(); }
}
function rootPts(r){
  const ang = r.a+yaw, sx = Math.sin(ang), cz = Math.cos(ang), d0 = trunkR(groundY)*.75, len = baseR*r.len, pts = [];
  for(let i=0;i<=12;i++){ const s = i/12, d = d0+len*s;
    pts.push([cx+sx*d, groundY-5*sc+cz*d*.26+Math.pow(s,1.6)*baseR*.05*r.dip+Math.sin(s*3+r.a)*1.4]); }
  return {pts, cz};
}
function drawRoot(r){                                            // 樹根：由粗漸細、頂部有高光與積雪，尖端埋進雪裡
  const {pts} = rootPts(r), w0 = baseR*r.th; g.lineCap = 'round';
  for(let i=1;i<pts.length;i++){
    const w = w0*(1-i/pts.length*.82)+1, [x0,y0] = pts[i-1], [x1,y1] = pts[i];
    g.strokeStyle = i < 5 ? '#3b2314' : '#2d1a0e'; g.lineWidth = w; g.beginPath(); g.moveTo(x0,y0); g.lineTo(x1,y1); g.stroke();
    g.strokeStyle = 'rgba(190,135,85,.3)'; g.lineWidth = Math.max(.8,w*.28); g.beginPath(); g.moveTo(x0,y0-w*.25); g.lineTo(x1,y1-w*.25); g.stroke();
    if(r.snow > .3 && i > 2 && i < 10){ g.strokeStyle = 'rgba(238,247,255,.85)'; g.lineWidth = Math.max(1,w*.4); g.beginPath(); g.moveTo(x0,y0-w*.42); g.lineTo(x1,y1-w*.42); g.stroke(); }
  }
  const tp = pts[pts.length-1]; g.fillStyle = 'rgba(226,239,251,.95)'; g.beginPath(); g.ellipse(tp[0],tp[1]+1,w0*.8+3,w0*.3+1.5,0,0,6.283); g.fill();
}
function drawMound(){                                            // 樹根周圍的積雪堆：落雪越多越厚
  const R0 = trunkR(groundY), rx = R0*(1.9+pile*1.2), ry = rx*.26, y = groundY+3;
  const gr = g.createRadialGradient(cx,y-ry*.3,rx*.1,cx,y,rx); gr.addColorStop(0,'#f6fbff'); gr.addColorStop(.6,'#dbe9f7'); gr.addColorStop(1,'rgba(180,205,232,0)');
  g.fillStyle = gr; g.beginPath(); g.ellipse(cx,y,rx,ry,0,0,6.283); g.fill();
  for(const l of LUMPS){ const a = l.a+yaw, lx = cx+Math.sin(a)*rx*.72, ly = y+Math.cos(a)*ry*.7, lr = rx*(.14+.05*pile+l.k*.08);
    g.fillStyle = 'rgba(150,182,218,.28)'; g.beginPath(); g.ellipse(lx,ly+lr*.25,lr,lr*.5,0,0,6.283); g.fill();
    g.fillStyle = 'rgba(244,250,255,.95)'; g.beginPath(); g.ellipse(lx,ly,lr,lr*.5,0,0,6.283); g.fill(); }
}
function drawBase(){                                             // 繪製順序：後方樹根 → 樹幹 → 前方樹根 → 積雪堆
  const back = [], front = [];
  for(const r of ROOTS) (Math.cos(r.a+yaw) < 0 ? back : front).push(r);
  back.forEach(drawRoot); drawTrunk(); front.forEach(drawRoot); drawMound();
}

// ---------- 雪地互動 ----------
function spawnClump(){                                           // 從樹上的積雪針葉位置掉下一團雪
  for(let tries=0;tries<6;tries++){
    const i = 7*Math.floor(Math.random()*(nn/7)), col = nd[i+6]; if(col === 4 || (tries < 4 && col !== 3)) continue;
    const c = Math.cos(yaw), s = Math.sin(yaw), bx = nd[i], bz = nd[i+1], p = 1+(bz*c-bx*s)/(baseR*4.5);
    clumps.push({x:cx+(bx*c+bz*s)*p, y:nd[i+2], vx:(Math.random()-.5)*.5+velYaw*8, vy:.3, s:5+Math.random()*7, ly:groundY+(Math.random()*30-8)*sc}); return;
  }
}
function addSteps(x, y, now){                                    // 點擊雪地：留下一雙腳印與雪粉
  const s = Math.min(1.5,Math.max(.55,.55+(y-groundY)/(H-groundY)*.9))*Math.max(.9,sc), rot = (Math.random()-.5)*.7;
  [[-1,0],[1,-9]].forEach(([side,fw]) => { const ox = side*7*s, oy = fw*s;
    prints.push({x:x+ox*Math.cos(rot)-oy*Math.sin(rot), y:y+ox*Math.sin(rot)+oy*Math.cos(rot), rot, s, t:now}); });
  for(let i=0;i<8;i++) puffs.push({x, y, vx:(Math.random()-.5)*2.6, vy:-(Math.random()*1.6+.2), life:.9, s:2.5+Math.random()*4});
  if(prints.length > 80) prints.splice(0,prints.length-80);
}
function groundFx(t, now){                                       // 樹前：彩燈映在雪上的光影、雪面閃爍、腳印與落雪凹痕
  g.save(); g.globalCompositeOperation = 'lighter';
  for(let i=0;i<10;i++){ const a = i/10*6.283+yaw*.6, x = cx+Math.sin(a)*baseR*(.55+.14*(i%4)), y = groundY+10+Math.cos(a)*baseR*.12, w = baseR*.6;
    g.globalAlpha = .15+.08*Math.sin(t*2.1+i); g.drawImage(GLOW[i%6], x-w/2, y-w*.17, w, w*.34); }
  g.restore(); g.fillStyle = '#fff';
  for(const gl of glints){ const a = Math.max(0,Math.sin(t*gl.sp+gl.ph)); if(a < .55) continue; g.globalAlpha = (a-.55)*2;
    g.fillRect(gl.x,gl.y,gl.s,gl.s); if(gl.s > 1.9){ g.fillRect(gl.x-gl.s,gl.y,gl.s,gl.s); g.fillRect(gl.x+gl.s,gl.y,gl.s,gl.s); } }
  g.globalAlpha = 1;
  prints = prints.filter(p => now-p.t < (p.dent ? 7000 : 28000));
  for(const p of prints){
    const life = 1-(now-p.t)/1000/(p.dent ? 7 : 28), a = Math.min(1,life*2.5);
    g.save(); g.translate(p.x,p.y); g.rotate(p.rot); g.scale(p.s,p.s);
    if(p.dent){ g.fillStyle = `rgba(95,125,175,${.3*a})`; g.beginPath(); g.ellipse(0,0,10,3.4,0,0,6.283); g.fill();
      g.strokeStyle = `rgba(255,255,255,${.5*a})`; g.lineWidth = 1; g.beginPath(); g.ellipse(0,-.7,10,3.4,0,3.5,6.0); g.stroke(); }
    else { g.fillStyle = `rgba(80,110,160,${.5*a})`; g.beginPath(); g.ellipse(0,0,4.6,8,0,0,6.283); g.fill(); g.beginPath(); g.ellipse(0,11,3.6,3.8,0,0,6.283); g.fill();
      g.strokeStyle = `rgba(255,255,255,${.65*a})`; g.lineWidth = 1; g.beginPath(); g.ellipse(0,-.8,4.6,8,0,3.7,5.7); g.stroke();
      g.strokeStyle = `rgba(50,75,120,${.45*a})`; for(let k=-4;k<=4;k+=4){ g.beginPath(); g.moveTo(-3,k); g.lineTo(3,k); g.stroke(); } }
    g.restore();
  }
}
function snowFx(f60, dt, now){                                   // 樹前：落下的雪團與濺起的雪粉
  const sp = .008+shake*.35+Math.abs(velYaw)*.8;                 // 快速轉動或點樹，會抖落更多積雪
  if(clumps.length < 40 && Math.random() < sp*f60) spawnClump();
  shake *= Math.pow(.92,f60);
  clumps = clumps.filter(c => {
    c.vy += .2*f60; c.x += c.vx*f60; c.y += c.vy*f60;
    if(Math.random() < .35*f60) puffs.push({x:c.x, y:c.y, vx:(Math.random()-.5)*.6, vy:-.2, life:.8, s:c.s*.5});
    if(c.y >= c.ly){
      for(let i=0;i<10;i++) puffs.push({x:c.x, y:c.ly, vx:(Math.random()-.5)*3.2, vy:-(Math.random()*2.2+.4), life:1, s:3+Math.random()*5});
      prints.push({dent:true, x:c.x, y:c.ly, rot:0, s:.8+Math.random()*.5, t:now}); pile = Math.min(1,pile+.012); return false;
    }
    g.globalAlpha = .95; g.drawImage(FLAKE,c.x-c.s,c.y-c.s,c.s*2,c.s*2); return true;
  });
  puffs = puffs.filter(p => { p.life -= 1.4*dt; if(p.life <= 0) return false; p.vy += .08*f60; p.x += p.vx*f60; p.y += p.vy*f60;
    const r = p.s*(1.3-p.life*.3); g.globalAlpha = Math.min(1,p.life)*.9; g.drawImage(FLAKE,p.x-r,p.y-r,r*2,r*2); return true; });
  g.globalAlpha = 1;
}
function showCard(n){                                            // 便條卡片：內容 + 暱稱（沒填則顯示「匿名」）
  const anon = document.documentElement.lang === 'en' ? 'Anonymous' : '匿名';
  card.replaceChildren(); const t = document.createElement('div'); t.textContent = n.text;
  const f = document.createElement('div'); f.className = 'from'; f.textContent = '— '+(n.nick || anon);
  card.append(t,f); card.style.background = n.color; card.hidden = false;
}

// ---------- 動態背景（極光、星光閃爍、霧、煙、木屋燈光、雪地反光）----------
function dynamicBg(t, dt){
  g.save(); g.globalCompositeOperation = 'lighter';
  [['60,255,170',.05],['120,130,255',.04]].forEach(([c,al],j) => {
    const y0 = H*(.1+.07*j), f = x => y0+Math.sin(x*.006+t*.25+j*2)*26+Math.sin(x*.013-t*.18)*12;
    g.beginPath(); for(let x=0;x<=W;x+=24) x ? g.lineTo(x,f(x)) : g.moveTo(x,f(x)); for(let x=W;x>=0;x-=24) g.lineTo(x,f(x)+80+Math.sin(x*.02+t*.5+j)*28); g.closePath();
    const gr = g.createLinearGradient(0,y0-30,0,y0+130); gr.addColorStop(0,`rgba(${c},0)`); gr.addColorStop(.4,`rgba(${c},${al})`); gr.addColorStop(1,`rgba(${c},0)`); g.fillStyle = gr; g.fill(); });
  g.fillStyle = '#e1f2ff';
  for(const s of twk){ g.globalAlpha = .15+.5*(.5+.5*Math.sin(t*s.sp+s.ph)); g.fillRect(s.x,s.y,s.r,s.r); }
  g.globalAlpha = .35+.08*Math.sin(t*3); g.drawImage(WARM, cabin.wx-14, cabin.wy-14, 28, 28); g.drawImage(WARM, cabin.wx2-14, cabin.wy-14, 28, 28);
  g.globalAlpha = .38+.06*Math.sin(t*2.1); g.drawImage(WARM, cx-baseR*1.3, groundY-baseR*.2, baseR*2.6, baseR*.5);   // 樹下暖光
  g.globalAlpha = 1; g.restore();
  for(const s of smoke){ s.t = (s.t+dt*.07)%1; const k = s.t, sz = cabin.w*(.2+k*.7); g.globalAlpha = (1-k)*.7; g.drawImage(SMOKE, cabin.sx+k*cabin.w*.7+Math.sin(t+s.t*6)*4-sz/2, cabin.sy-k*cabin.w*1.4-sz/2, sz, sz); }
  for(const f of fog){ f.x += f.sp*dt; if(f.x-f.w > W) f.x = -f.w; g.globalAlpha = .1; g.save(); g.translate(f.x,f.y); g.scale(1,.12); g.drawImage(SMOKE,-f.w/2,-f.w/2,f.w,f.w); g.restore(); }
  g.globalAlpha = 1;
}
function drawSnow(t, dt, a, b){
  const f60 = dt*60;
  for(let i=a;i<b;i++){ const f = snow[i], L = f.layer;
    if(a === 0){ f.y += f.vy*(.65+L*.6)*f60; f.x += (Math.sin(t+f.ph)*.4+velYaw*1.1*L)*f60; if(f.y > groundY+2){ f.y = -6; f.x = Math.random()*W; } if(f.x < -8) f.x = W+8; if(f.x > W+8) f.x = -8; }
  }
}
function flakes(from, to){
  for(let i=from;i<to;i++){ const f = snow[i], r = f.r*(1.4+f.layer*.9); g.globalAlpha = .3+f.layer*.5; g.drawImage(FLAKE, f.x-r, f.y-r, r*2, r*2); }
  g.globalAlpha = 1;
}

// ---------- 樹體：針葉分桶 + 深度排序的燈 / 彩球 / 便條 ----------
function drawTree3D(t, now){
  drawBase();
  const c = Math.cos(yaw), s = Math.sin(yaw), K = 1/(baseR*4.5), Zr = baseR*1.1, bs = NB/(2*Zr), st = 7*step;
  cnt.fill(0);
  for(let i=0;i<nn;i+=st){
    const bx = nd[i], bz = nd[i+1], tx = nd[i+3], tz = nd[i+4];
    const z = bz*c-bx*s, p = 1+z*K, z2 = tz*c-tx*s, p2 = 1+z2*K;
    let b = ((z+Zr)*bs)|0; b = b<0 ? 0 : b>=NB ? NB-1 : b;
    const id = b*5+nd[i+6], a = bk[id], o = cnt[id];
    a[o] = cx+(bx*c+bz*s)*p; a[o+1] = nd[i+2]; a[o+2] = cx+(tx*c+tz*s)*p2; a[o+3] = nd[i+5]; cnt[id] = o+4;
  }
  const ib = Array.from({length:NB}, () => []), hit = [], fly = [];
  const put = (o, p) => { let b = ((p.z+Zr)*bs)|0; b = b<0 ? 0 : b>=NB ? NB-1 : b; ib[b].push(o); o.p = p; };
  for(const l of lights) put(l, project3D(l.v, l.theta, l.r));
  if(notes.some(n => n.fadeAt && now-n.fadeAt > 1200)) notes = notes.filter(n => { const dead = n.fadeAt && now-n.fadeAt > 1200; if(dead) n.slot.used = false; return !dead; });
  for(const n of notes){ const k = (now-n.born)/n.dur; if(k < 1) fly.push(n); else put(n, project3D(n.slot.v, n.slot.theta, slotR(n.slot))); }
  g.lineCap = 'round'; const lws = Math.max(.8,sc)*(1+(step-1)*.3);
  for(let b=0;b<NB;b++){
    if(b === NB>>1){                                                   // 樹體實心核心：遮住背面物件，讓樹更紮實
      const ap = topY+treeH*.01, bt = topY+treeH*.9, hw = E(.9)*.8, gr = g.createLinearGradient(0,ap,0,bt); gr.addColorStop(0,'#0c4a33'); gr.addColorStop(1,'#031a10');
      g.fillStyle = gr; g.beginPath(); g.moveTo(cx,ap); g.lineTo(cx+hw,bt); g.lineTo(cx-hw,bt); g.closePath(); g.fill();
    }
    g.globalAlpha = .55+.45*b/(NB-1);
    for(const col of ORDER){ const id = b*5+col, n = cnt[id]; if(!n) continue; const a = bk[id];
      g.strokeStyle = NC[col]; g.lineWidth = LW[col]*lws; g.beginPath(); for(let i=0;i<n;i+=4){ g.moveTo(a[i],a[i+1]); g.lineTo(a[i+2],a[i+3]); } g.stroke(); }
    g.globalAlpha = 1;
    const items = ib[b];
    for(const o of items){ const p = o.p, vis = p.z >= 0 ? 1 : .6;
      if(o.kind === undefined && o.isBall){ const r = 4.4*p.scale*Math.max(1,sc);
        g.globalAlpha = vis*.95; g.strokeStyle = 'rgba(245,235,195,.6)'; g.lineWidth = .9; g.beginPath(); g.moveTo(p.x,p.y-r*1.6); g.lineTo(p.x,p.y-r*.8); g.stroke();
        g.drawImage(BALL[o.ci], p.x-r, p.y-r, r*2, r*2); g.globalAlpha = 1; }
      else if(o.text !== undefined){                                   // 便條：貼附在樹面，依面向做透視壓縮
        const ang = o.slot.theta+yaw, face = .55+.45*Math.max(0,Math.cos(ang)), sz = noteSize*(p.front?1:.85), pop = 1+.5*Math.max(0,1-(now-(o.born+o.dur))/300);
        const fa = o.fadeAt ? Math.max(0,1-(now-o.fadeAt)/1200) : 1;
        g.save(); g.globalAlpha = (p.front ? 1 : .4)*fa; g.translate(p.x,p.y); g.rotate(o.rot); g.scale(pop,pop); paper(sz,o.color,face); g.restore();
        if(p.front && !o.fadeAt) hit.push({note:o, x:p.x, y:p.y, r:sz*.9, z:p.z});
      }
    }
    g.save(); g.globalCompositeOperation = 'lighter';                  // 發光小燈（精靈圖）
    for(const o of items){ if(o.text !== undefined || o.isBall) continue; const p = o.p, tw = .6+.4*Math.sin(t*2.4+o.ph), r = 11*p.scale*Math.max(1,sc)*(.85+.3*tw);
      g.globalAlpha = (p.z >= 0 ? 1 : .35)*(.55+.45*tw); g.drawImage(GLOW[o.ci], p.x-r, p.y-r, r*2, r*2); }
    g.restore();
  }
  g.save(); g.strokeStyle = 'rgba(220,235,245,.22)'; g.lineWidth = .8;    // 燈串細線
  for(let i=1;i<lights.length;i+=1){ const p0 = lights[i-1].p, p1 = lights[i].p;
    if(p0 && p1 && p0.z > -baseR*.2 && p1.z > -baseR*.2){ g.beginPath(); g.moveTo(p0.x,p0.y); g.quadraticCurveTo((p0.x+p1.x)*.5,(p0.y+p1.y)*.5+3,p1.x,p1.y); g.stroke(); } }
  g.restore();
  const sy = topY+2, sw = .6+.4*Math.abs(c);                           // 樹頂星星
  g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = .75+.25*Math.sin(t*2); g.drawImage(STARG, cx-60, sy-60, 120, 120); g.restore();
  g.fillStyle = '#fff5b8'; g.beginPath(); for(let i=0;i<10;i++){ const r = (i%2 ? 9.5 : 23)*Math.max(.8,sc), a = -Math.PI/2+i*Math.PI/5; g.lineTo(cx+Math.cos(a)*r*sw, sy+Math.sin(a)*r); } g.closePath(); g.fill();
  latestTargets = hit; return fly;
}
function drawFlying(list, now){                                        // 飛行中的便條：軌跡拖尾 + 旋轉
  for(const n of list){
    const k = Math.min(1,Math.max(0,(now-n.born)/n.dur)), tg = project3D(n.slot.v, n.slot.theta, slotR(n.slot)), e = 1-Math.pow(1-k,3), iv = 1-e;
    const x = iv*iv*n.from.x+2*iv*e*n.ctrl.x+e*e*tg.x, y = iv*iv*n.from.y+2*iv*e*n.ctrl.y+e*e*tg.y;
    n.trail.push({x,y}); if(n.trail.length > 18) n.trail.shift();
    g.save(); g.lineCap = 'round';
    for(let i=1;i<n.trail.length;i++){ const p0 = n.trail[i-1], p1 = n.trail[i], r = i/n.trail.length;
      g.strokeStyle = n.color; g.globalAlpha = r*.72; g.lineWidth = Math.max(1.5,r*4.2); g.beginPath(); g.moveTo(p0.x,p0.y); g.lineTo(p1.x,p1.y); g.stroke(); }
    g.globalAlpha = .95; g.fillStyle = '#fff'; g.beginPath(); g.arc(x,y,3.8,0,6.283); g.fill(); g.restore();
    g.save(); g.translate(x,y); g.rotate(n.rot+iv*4.5); const s2 = 1+iv*.4; g.scale(s2,s2); paper(noteSize,n.color); g.restore();
  }
}

function draw(now){
  if(!active) return;
  raf = requestAnimationFrame(draw);
  const dt = Math.min(.05,(now-lastT)/1000 || .016); lastT = now; const t = now/1000, f60 = dt*60;
  dtEma += (dt*1000-dtEma)*.05; step = dtEma > 30 ? 3 : dtEma > 21 ? 2 : 1;      // 掉幀時自動減少針葉數量
  if(!dragging){ yaw += velYaw*f60; velYaw *= Math.pow(.94,f60); if(Math.abs(velYaw) < .0002) velYaw = 0; }
  const z = 1-Math.pow(.84,f60); zoom += (targetZoom-zoom)*z; panX += (targetPanX-panX)*z; panY += (targetPanY-panY)*z;
  g.fillStyle = '#050c1a'; g.fillRect(0,0,W,H);
  g.save(); g.translate(zoomX+panX,zoomY+panY); g.scale(zoom,zoom); g.translate(-zoomX,-zoomY);
  g.drawImage(bgc,0,0,W,H); dynamicBg(t,dt); groundFx(t,now);
  drawSnow(t,dt,0,150); flakes(0,60);
  const fly = drawTree3D(t,now); snowFx(f60,dt,now); drawFlying(fly,now);
  flakes(60,150);
  g.restore();
}

// ---------- 互動（與原版相同）----------
function screenToWorld(px, py){ return {x:(px-(zoomX+panX))/zoom+zoomX, y:(py-(zoomY+panY))/zoom+zoomY}; }
cv.addEventListener('wheel', e => {
  if(!active) return; e.preventDefault();
  const rect = cv.getBoundingClientRect(), mx = e.clientX-rect.left, my = e.clientY-rect.top, prev = targetZoom;
  targetZoom = Math.max(1,Math.min(3.2,targetZoom*(e.deltaY < 0 ? 1.18 : 1/1.18)));
  if(targetZoom <= 1.01){ targetZoom = 1; targetPanX = 0; targetPanY = 0; }
  else { const ratio = targetZoom/prev-1; targetPanX -= (mx-(zoomX+targetPanX))*ratio; targetPanY -= (my-(zoomY+targetPanY))*ratio; zoomX = mx; zoomY = my; }
}, {passive:false});
cv.addEventListener('dblclick', () => { targetZoom = 1; targetPanX = 0; targetPanY = 0; });
cv.addEventListener('pointerdown', e => { dragging = true; moved = false; lastX = e.clientX; velYaw = 0; cv.setPointerCapture?.(e.pointerId); });
cv.addEventListener('pointermove', e => { if(!dragging) return; const dx = e.clientX-lastX; if(Math.abs(dx) > 3) moved = true; lastX = e.clientX; shake = Math.min(1,shake+Math.abs(dx)*.03); yaw += dx*.011; velYaw = dx*.011*.65; });
function releaseDrag(e){
  if(!dragging) return; dragging = false; cv.releasePointerCapture?.(e.pointerId);
  if(!moved){
    const rect = cv.getBoundingClientRect(), pt = screenToWorld(e.clientX-rect.left, e.clientY-rect.top);
    for(const it of [...latestTargets].sort((a,b) => b.z-a.z)){
      if(Math.hypot(it.x-pt.x, it.y-pt.y) <= it.r){ showCard(it.note); return; } }
    card.hidden = true;
    const v = (pt.y-topY)/treeH;
    if(pt.y > groundY-14 && pt.y < H-72) addSteps(pt.x, pt.y, performance.now());                           // 點雪地：腳印 + 雪粉
    else if(v > 0 && v < .95 && Math.abs(pt.x-cx) < E(v)*1.05){ shake = 1; velYaw += (Math.random()-.5)*.03; for(let i=0;i<8;i++) spawnClump(); }   // 點樹：抖落積雪
  }
}
cv.addEventListener('pointerup', releaseDrag); cv.addEventListener('pointercancel', releaseDrag);
card.addEventListener('pointerdown', () => { card.hidden = true; });

// ---------- 送出：50 字上限、90 秒冷卻 ----------
const lastSent = () => +localStorage.getItem('mi_lastWish') || 0;
function updateCd(){
  const left = Math.ceil((lastSent()+COOLDOWN*1000-Date.now())/1000);
  if(left > 0){ btn.disabled = true; btn.textContent = left+' 秒'; } else { btn.disabled = false; btn.textContent = '送出'; clearInterval(cdTimer); cdTimer = 0; }
}
function startCd(){ clearInterval(cdTimer); updateCd(); if(btn.disabled) cdTimer = setInterval(updateCd,500); }
const PH = input.placeholder;
function warn(msg){ input.placeholder = msg; setTimeout(() => { input.placeholder = PH; }, 4000); }
form.addEventListener('submit', async e => {
  e.preventDefault(); if(Date.now()-lastSent() < COOLDOWN*1000) return;
  const text = input.value.trim().slice(0,MAX_LEN); if(!text) return;
  const nick = nickEl.value.trim().slice(0,MAX_NICK);
  if(cloudMode){                                                       // 雲端：由資料庫檢查 50 字、90 秒冷卻，並決定便條掛在哪一格
    btn.disabled = true;
    const {data, error} = await cloud.db().rpc('add_wish', {p_text:text, p_nick:nick, p_color:Math.floor(Math.random()*COLORS.length)});
    if(error){
      const msg = String(error.message || ''), m = msg.match(/cooldown:(\d+)/);
      if(m){ localStorage.setItem('mi_lastWish', Date.now()-(COOLDOWN-(+m[1]))*1000); warn('還在冷卻中，請稍候'); }
      else if(msg.includes('no_profile')) warn('請先設定暱稱與頭像');
      else { console.warn('[雲端] 送出便條失敗：', error); warn('送出失敗，請稍後再試'); }
      startCd(); return;
    }
    addNote(data.text, false, false, data.nick, {id:data.id, slotIndex:data.slot, color:data.color});
    input.value = ''; localStorage.setItem('mi_nick',nick); localStorage.setItem('mi_lastWish',Date.now()); startCd(); return;
  }
  if(addNote(text,false,false,nick)){ net.emit('wish:send',{text,nick}); input.value = ''; localStorage.setItem('mi_nick',nick); localStorage.setItem('mi_lastWish',Date.now()); startCd(); }   // 本機模式（沒有雲端）
  else input.placeholder = '樹上已經掛滿了';
});
net.on('wish:new', d => { if(!cloudMode) addNote(d.text,true,false,d.nick); });          // 本機模擬用

// ---------- 雲端同步：大家看到同一棵樹 ----------
let cloudMode = false, wishChan = null, pollT = 0, cloudToken = 0;
async function reconcile(animate){                                    // 讀取全部便條，與畫面比對：多的新增、少的淡出
  const {data, error} = await cloud.db().from('wishes').select('id,text,nick,slot,color,user_id').order('created_at', {ascending:true});
  if(error){ console.warn('[雲端] 讀取便條失敗：', error); return false; }
  const ids = new Set(data.map(r => r.id));
  notes.forEach(n => { if(n.id !== undefined && !ids.has(n.id)) removeNote(n); });
  data.forEach(r => addNote(r.text, true, !animate, r.nick, {id:r.id, slotIndex:r.slot, color:r.color}));
  return true;
}
async function startCloud(){
  if(!cloud.cloudEnabled || !(await cloud.ready())) return false;
  const token = ++cloudToken; if(!(await reconcile(false)) || token !== cloudToken || !active) return false;
  cloudMode = true; const c = cloud.db();
  wishChan = c.channel('wishes-live')
    .on('postgres_changes', {event:'INSERT', schema:'public', table:'wishes'}, ev => { const r = ev.new; if(r && r.user_id !== cloud.myId()) addNote(r.text, true, false, r.nick, {id:r.id, slotIndex:r.slot, color:r.color}); })   // 別人新增：便條飛上樹（自己的由送出流程處理）
    .on('postgres_changes', {event:'DELETE', schema:'public', table:'wishes'}, ev => { const n = notes.find(x => x.id === (ev.old && ev.old.id)); if(n) removeNote(n); })                                      // 被換掉的舊便條：淡出
    .subscribe();
  pollT = setInterval(() => reconcile(true), 25000);                  // 保險：即時推播沒開時，每 25 秒對一次
  return true;
}
function stopCloud(){ cloudToken++; cloudMode = false; clearInterval(pollT); if(wishChan && cloud.db()){ try{ cloud.db().removeChannel(wishChan); }catch{} } wishChan = null; }
function startLocalDemo(){                                            // 沒有雲端：6 張示範便條 + 模擬他人留言
  SEEDS.forEach(([t,n]) => addNote(t,true,true,n));
  sim = setInterval(() => { const [t,n] = SEEDS[Math.floor(Math.random()*SEEDS.length)]; net._dispatch('wish:new',{text:t+'（模擬）', nick:n}); },5000);
}
nickEl.value = (localStorage.getItem('mi_nick') || getProfile()?.nick || '').slice(0,MAX_NICK);
window.addEventListener('profile:change', e => { nickEl.value = e.detail.nick.slice(0,MAX_NICK); });   // 個人資料更新時，便條暱稱欄同步   // TODO(PHASE2): 遠端便條由 socket 轉入

// ---------- 背景音樂（tree.music/xmas.mp3，無限循環）與音量 ----------
const TREE_MUSIC = 'tree.music/xmas.mp3', sndBtn = document.getElementById('treeSnd'), sndPanel = document.getElementById('treePanel');
const volEl = document.getElementById('treeVol'), volVal = document.getElementById('treeVolV'), playBtn = document.getElementById('treePlay');
let tVol = localStorage.getItem('mi_tree_vol') === null ? 60 : +localStorage.getItem('mi_tree_vol'), tOn = localStorage.getItem('mi_tree_music') !== 'off';
function refreshSnd(){
  volEl.value = tVol; volVal.textContent = tVol+'%'; sndBtn.textContent = tOn && tVol > 0 ? '音量' : '靜音'; playBtn.textContent = tOn ? '暫停音樂' : '播放音樂';
}
function startMusic(){ if(tOn){ bgm.setVolume(tVol/100); bgm.playFile(TREE_MUSIC); } }
sndBtn.addEventListener('click', () => { sndPanel.hidden = !sndPanel.hidden; });
volEl.addEventListener('input', () => { tVol = +volEl.value; bgm.setVolume(tVol/100); localStorage.setItem('mi_tree_vol', tVol); refreshSnd(); });
volEl.addEventListener('change', () => volEl.blur());
playBtn.addEventListener('click', () => { tOn = !tOn; localStorage.setItem('mi_tree_music', tOn ? 'on' : 'off'); if(tOn) startMusic(); else bgm.stop(); refreshSnd(); });
refreshSnd();

export const tree = {
  enter(){
    active = true; yaw = .25; velYaw = 0; zoom = targetZoom = 1; panX = targetPanX = panY = targetPanY = 0; lastT = performance.now(); dtEma = 16; step = 1;
    this.resize(); slots.forEach(s => { s.used = false; }); notes = []; card.hidden = true; pile = 0; shake = 0; clumps = []; puffs = []; prints = [];
    cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); startCd(); startMusic();
    if(!cloud.cloudEnabled) startLocalDemo(); else startCloud().then(ok => { if(!ok && active) startLocalDemo(); });     // 有雲端：載入大家共用的便條；連不上才用示範便條
  },
  leave(){ active = false; dragging = false; bgm.stop(); sndPanel.hidden = true; clearInterval(sim); stopCloud(); clearInterval(cdTimer); cancelAnimationFrame(raf); },
  resize(){ layout(); }
};
