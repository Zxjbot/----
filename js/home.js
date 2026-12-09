import {getAnalyser} from './audio.js';
import * as bgm from './bgm.js';

const sec = document.getElementById('home'), cv = sec.querySelector('canvas'), g = cv.getContext('2d');
const side = sec.querySelector('.wrap'), toggle = document.getElementById('sbToggle'), nowEl = document.getElementById('bgmNow');
const volEl = document.getElementById('bgmVol'), volVal = document.getElementById('volVal');

// ===== 三種畫面款式 =====
// 款式三參考「青檸片 + 冰塊 + 清透水面」配色：#6BB5A6 #9BC870 #CAD7A5 #C8E4D6 #94CDD8
const THEMES = {
  1: { decor:'grid', bright:false, sky:[[0,'#0b0220'],[.45,'#2a0a5e'],[.8,'#6b1fb8'],[1,'#c04bd8']], stripe:'#3a0f78',
       sun:['#ffd6ff','#d45cff','#6a1cff'], grid:['#c77dff','#ff7be5'], rain:['#e0b3ff','#ff9bf0'], row:['#e8c2ff','#ff6fe0'],
       fw:['#d9a6ff','#ff7be5','#b266ff','#ffffff','#ff9bf0','#8a7bff'] },
  2: { decor:'grid', bright:true, sky:[[0,'#ff8fc7'],[.5,'#dcb6ff'],[1,'#9fdcff']], stripe:'#d9b3f5',
       sun:['#fff6b8','#ff9ec9','#a9dcff'], grid:['#ffffff','#7fd0ff'], rain:['#ffffff','#bfe9ff'], row:['#ffffff','#ff7fbf'],
       fw:['#ff2d8f','#2a8cff','#8a4dff','#ffb300','#00b8d9','#ff5fa8'] },
  3: { decor:'lime', bright:true, sky:[[0,'#94CDD8'],[.5,'#C8E4D6'],[1,'#6BB5A6']], row:['#ffffff','#f4ffb0'],
       fw:['#1f9e88','#5fae2e','#f2c200','#ffffff','#2b9fd1','#ff8a5c'] }
};
let theme = +localStorage.getItem('mi_home_theme') || 1; if(!THEMES[theme]) theme = 1;
const T = () => THEMES[theme]; sec.dataset.theme = theme; if(document.documentElement.dataset) document.documentElement.dataset.theme = theme;

let W = 0, H = 0, raf = 0, active = false, lastT = 0, sideW = 0, collapsed = false, dt60 = 1;
let drops = [], bubbles = [], sparks = [], flashes = [], rowCols = [], lime = null;
const N = 56, lv = new Float32Array(N), pk = new Float32Array(N); let freq = null, rowA = 0, bass = 0;
const GS = 3, sn = v => Math.round(v/GS)*GS;                         // 方格吸附：所有粒子對齊 3px 網格，呈現像素方塊感
const hexRGB = h => { const n = parseInt(h.slice(1),16); return [n>>16, n>>8&255, n&255]; };
const mix = (a,b,k) => { const A = hexRGB(a), B = hexRGB(b); return `rgb(${A.map((v,i)=>Math.round(v+(B[i]-v)*k)).join(',')})`; };
function buildRowColors(){ const [a,b] = T().row; rowCols = Array.from({length:N}, (_,k) => mix(a,b,k/(N-1))); }

// ---------- 青檸片與冰塊（預先繪成圖片，每幀只旋轉貼上）----------
function makeSlice(r){
  const s = Math.ceil(r*2+8), c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d'), m = s/2;
  let gr = x.createRadialGradient(m,m,r*.84,m,m,r); gr.addColorStop(0,'rgba(202,215,165,.95)'); gr.addColorStop(.55,'rgba(155,200,112,.95)'); gr.addColorStop(1,'rgba(236,250,216,.92)');
  x.fillStyle = gr; x.beginPath(); x.arc(m,m,r,0,6.283); x.fill();
  gr = x.createRadialGradient(m,m,0,m,m,r*.88); gr.addColorStop(0,'#f6f9cf'); gr.addColorStop(.55,'#e0eea4'); gr.addColorStop(1,'#bfe08a');
  x.fillStyle = gr; x.beginPath(); x.arc(m,m,r*.88,0,6.283); x.fill();
  x.strokeStyle = 'rgba(255,255,238,.8)'; x.lineWidth = Math.max(1.5,r*.025);
  for(let i=0;i<10;i++){ const a = i/10*6.283+.2; x.beginPath(); x.moveTo(m+Math.cos(a)*r*.09,m+Math.sin(a)*r*.09); x.lineTo(m+Math.cos(a)*r*.84,m+Math.sin(a)*r*.84); x.stroke(); }
  x.fillStyle = 'rgba(255,255,244,.95)'; x.beginPath(); x.arc(m,m,r*.07,0,6.283); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.6)'; x.lineWidth = r*.03; x.beginPath(); x.arc(m,m,r*.88,0,6.283); x.stroke();
  x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = r*.05; x.beginPath(); x.arc(m,m,r*.95,3.5,4.5); x.stroke();
  x.fillStyle = '#fff'; for(let i=0;i<46;i++){ const a = Math.random()*6.283, d = Math.sqrt(Math.random())*r*.85, z = 1+Math.random()*2.5; x.globalAlpha = .5+Math.random()*.5; x.fillRect(m+Math.cos(a)*d,m+Math.sin(a)*d,z,z); }
  return c;
}
function makeCube(a){
  const s = Math.ceil(a*1.4), c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d'), p = a*.12, w = s-p*2, rr = a*.16;
  const rect = (o,k) => { x.beginPath(); x.roundRect(p+o,p+o,w-o*2,w-o*2,k); };
  const gr = x.createLinearGradient(0,0,s,s); gr.addColorStop(0,'rgba(255,255,255,.7)'); gr.addColorStop(.5,'rgba(215,242,248,.38)'); gr.addColorStop(1,'rgba(180,225,238,.5)');
  rect(0,rr); x.fillStyle = gr; x.fill(); x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 2; x.stroke();
  rect(a*.1,rr*.7); x.strokeStyle = 'rgba(255,255,255,.45)'; x.lineWidth = 1.5; x.stroke();
  for(let i=0;i<22;i++){ const bx = p+w*(.12+Math.random()*.76), by = p+w*(.12+Math.random()*.76), br = 1.5+Math.random()*a*.05;
    x.fillStyle = 'rgba(255,255,255,.28)'; x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 1; x.beginPath(); x.arc(bx,by,br,0,6.283); x.fill(); x.stroke(); }
  x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 3; x.beginPath(); x.moveTo(p+w*.14,p+w*.3); x.lineTo(p+w*.14,p+w*.14); x.lineTo(p+w*.3,p+w*.14); x.stroke();
  return c;
}
function buildLime(){
  const u = H;
  lime = { slices:[[.34,.27,.17,1],[.72,.2,.12,-1],[.64,.54,.2,1],[.92,.66,.14,-1]].map(([x,y,r,d],i) => ({x:W*x,y:u*y,r:u*r,d,ph:i*1.7,rot:i*.9,img:makeSlice(u*r)})),
           cubes:[[.3,.6,.16,.3],[.84,.4,.11,-.4],[.48,.12,.09,.2]].map(([x,y,a,rot],i) => ({x:W*x,y:u*y,a:u*a,rot,ph:i*2.3,img:makeCube(u*a)})) };
}

// ---------- 煙火：小方格、更精細、消散更慢 ----------
function burst(x, y){
  const pal = T().fw, c1 = pal[Math.floor(Math.random()*pal.length)], c2 = pal[Math.floor(Math.random()*pal.length)], kind = Math.floor(Math.random()*4);
  flashes.push({x, y, t:0, c:c1});
  const add = (ang, sp, o) => sparks.push({x, y, vx:Math.cos(ang)*sp, vy:Math.sin(ang)*sp, drag:.984, grav:.028, life:1, decay:.3+Math.random()*.14,
    size:2+Math.random()*1.5, c:c1, trail:[], tl:8, glitter:false, crackle:false, ...o});
  if(kind === 0){ for(let i=0;i<150;i++){ const a = Math.random()*6.283, sp = 4.6*Math.sqrt(.15+Math.random()*.85); add(a, sp, {c: i%7===0 ? '#ffffff' : c1}); } }
  else if(kind === 1){ for(let i=0;i<64;i++) add(i/64*6.283, 4.2, {c:c1, decay:.32}); for(let i=0;i<44;i++) add(i/44*6.283+.07, 2.3, {c:c2, decay:.36, size:1.8}); }
  else if(kind === 2){ for(let i=0;i<110;i++){ const a = Math.random()*6.283, sp = 1.8+Math.random()*2.6; add(a, sp, {c:'#ffe2a3', decay:.17+Math.random()*.08, grav:.04, drag:.99, tl:12, glitter:true}); } }
  else { for(let i=0;i<120;i++){ const a = Math.random()*6.283, sp = 3+Math.random()*2.2; add(a, sp, {c:i%2 ? c1 : c2, crackle:true, tl:9}); } }
  if(sparks.length > 1600) sparks.splice(0, sparks.length-1600);
}
function drawFireworks(f60, dt){
  if(!sparks.length && !flashes.length) return;
  g.save(); g.globalCompositeOperation = T().bright ? 'source-over' : 'lighter';
  flashes = flashes.filter(f => { f.t += dt; const k = f.t/.55; if(k >= 1) return false;
    const r = 10+60*k; g.strokeStyle = f.c; g.lineWidth = 2; g.globalAlpha = (1-k)*.7;
    for(const q of [1,.62,.3]) g.strokeRect(sn(f.x-r*q), sn(f.y-r*q), sn(r*q*2), sn(r*q*2)); return true; });   // 方形擴散衝擊波
  const keep = [], born = [];
  for(const p of sparks){
    p.trail.push(p.x, p.y); if(p.trail.length > p.tl*2) p.trail.splice(0,2);
    const d = Math.pow(p.drag,f60); p.vx *= d; p.vy = p.vy*d + p.grav*f60; p.x += p.vx*f60; p.y += p.vy*f60; p.life -= p.decay*dt;
    if(p.life <= 0) continue;
    if(p.crackle && p.life < .55 && Math.random() < .035*f60) born.push({x:p.x, y:p.y, vx:(Math.random()-.5)*1.6, vy:(Math.random()-.5)*1.6, drag:.95, grav:.02, life:.5, decay:1.1, size:1.8, c:'#ffffff', trail:[], tl:3, glitter:true, crackle:false});
    const L = p.life, col = L < .22 ? '#ff9a4d' : p.c, a = Math.min(1,L*1.5)*(p.glitter ? .55+.45*Math.random() : 1), tr = p.trail, n = tr.length/2;
    g.fillStyle = col;
    for(let i=0;i<tr.length;i+=2){ const k = (i/2+1)/(n+1), s = p.size*(.45+.7*k); g.globalAlpha = a*.5*k; g.fillRect(sn(tr[i])-s/2, sn(tr[i+1])-s/2, s, s); }   // 方塊拖尾
    const hs = p.size*(1+.6*L); g.globalAlpha = a; g.fillRect(sn(p.x)-hs/2, sn(p.y)-hs/2, hs, hs);
    if(L > .8){ g.globalAlpha = (L-.8)*5*.85; g.fillStyle = '#fff'; g.fillRect(sn(p.x)-p.size*.5, sn(p.y)-p.size*.5, p.size, p.size); }
    keep.push(p);
  }
  sparks = keep.concat(born); g.restore();
}

// ---------- 旋律粒子列（最後方，小方格）----------
function updateAudio(f60){
  const an = getAnalyser(), playing = bgm.current() >= 0;
  rowA += ((playing ? 1 : 0)-rowA)*.06*f60;
  if(an && playing){
    if(!freq || freq.length !== an.frequencyBinCount) freq = new Uint8Array(an.frequencyBinCount);
    an.getByteFrequencyData(freq);
    for(let k=0;k<N;k++){
      const a = 1+Math.floor(Math.pow(k/N,1.7)*100), b = Math.max(a+1, 1+Math.floor(Math.pow((k+1)/N,1.7)*100)); let s = 0; for(let i=a;i<b;i++) s += freq[i];
      const v = Math.min(1,(s/(b-a))/165*(1+k/N*1.1)); lv[k] = Math.max(v, lv[k]*Math.pow(.86,f60)); pk[k] = Math.max(lv[k], pk[k]-.012*f60);
    }
    bass += (((freq[1]+freq[2]+freq[3]+freq[4])/4/255)-bass)*.4;
  } else { for(let k=0;k<N;k++){ lv[k] *= Math.pow(.9,f60); pk[k] = Math.max(lv[k], pk[k]-.012*f60); } bass *= .9; }
}
function drawRow(t){
  if(rowA < .01) return;
  const base = H*.9, maxH = H*.26, x0 = sideW*.6, step = (W-x0)/(N+1), sp = Math.max(8,H*.014);
  for(let k=0;k<N;k++){
    const x = sn(x0+step*(k+1)), h = lv[k]*maxH, n = Math.floor(h/sp); g.fillStyle = rowCols[k];
    for(let j=0;j<=n;j++){ g.globalAlpha = rowA*(.2+.5*(j/Math.max(1,n))); g.fillRect(x-2, sn(base-j*sp)-2, 4, 4); }
    const y = sn(base-h+Math.sin(t*3+k)*1.5);
    g.globalAlpha = rowA*.28; g.fillRect(x-8,y-8,16,16);                                        // 方形光暈
    g.globalAlpha = rowA; g.fillRect(x-4,y-4,8,8);                                              // 領頭的跳動方塊
    g.globalAlpha = rowA*.75; g.fillRect(x-3, sn(base-pk[k]*maxH)-9, 6, 3);                     // 峰值標記
  }
  g.globalAlpha = 1;
}

// ---------- 場景 ----------
function drawGrid(t, th, sx, hy, r){
  g.save(); g.beginPath(); g.arc(sx,hy-r*.15,r,0,6.283); g.clip();
  const sg = g.createLinearGradient(0,hy-r*1.2,0,hy+r*.8); th.sun.forEach((c,i) => sg.addColorStop(i/2,c)); g.fillStyle = sg; g.fillRect(sx-r,hy-r*1.2,r*2,r*2.2);
  g.fillStyle = th.stripe; for(let i=0;i<6;i++) g.fillRect(sx-r,hy-r*.1+i*r*.13,r*2,2+i*1.6); g.restore();
  g.lineWidth = 1; g.globalAlpha = .3; g.strokeStyle = th.grid[0];
  for(let i=0;i<22;i++){ const p = (i+(t*.7)%1)/22, y = hy+p*p*(H-hy); g.beginPath(); g.moveTo(0,y); g.lineTo(W,y); g.stroke(); }
  g.strokeStyle = th.grid[1]; for(let j=-14;j<=14;j++){ g.beginPath(); g.moveTo(sx+j*W*.018,hy); g.lineTo(sx+j*W*.16,H); g.stroke(); }
  g.globalAlpha = 1;
  for(const d of drops){                                                                          // 方塊雨：小方格帶 3 格尾巴
    d.y += d.v*dt60; if(d.y > H){ d.y = -30; d.x = Math.random()*W; } g.fillStyle = th.rain[d.k];
    for(let j=0;j<4;j++){ g.globalAlpha = .4*(1-j/4); g.fillRect(sn(d.x), sn(d.y-j*7), 3, 3); } }
  g.globalAlpha = 1;
}
function drawLime(t){
  g.save(); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round';
  for(let set=0;set<2;set++){ g.save(); g.translate(W/2,H/2); g.rotate(set ? -.42 : .38); g.translate(-W/2,-H/2);       // 水面焦散光網
    for(let i=0;i<10;i++){ const y0 = H*(-.2+i*.13);
      for(const [lw,al] of [[7,.045],[2,.16]]){ g.lineWidth = lw; g.strokeStyle = `rgba(255,255,255,${al})`; g.beginPath();
        for(let x=-40;x<=W+40;x+=22){ const y = y0+Math.sin(x*.011+t*.4+i)*30+Math.sin(x*.027-t*.55+i*2)*15; x < -39 ? g.moveTo(x,y) : g.lineTo(x,y); } g.stroke(); } }
    g.restore(); }
  g.restore();
  for(const c of lime.cubes){ const x = c.x+Math.sin(t*.25+c.ph)*12, y = c.y+Math.cos(t*.2+c.ph)*10; g.save(); g.translate(x,y); g.rotate(c.rot+Math.sin(t*.15+c.ph)*.08); g.globalAlpha = .92; g.drawImage(c.img,-c.img.width/2,-c.img.height/2); g.restore(); }
  for(const s of lime.slices){ const x = s.x+Math.sin(t*.2+s.ph)*14, y = s.y+Math.cos(t*.17+s.ph*2)*10, sc = 1+bass*.06;
    g.save(); g.translate(x,y); g.rotate(s.rot+t*.03*s.d); g.scale(sc,sc); g.globalAlpha = .93; g.drawImage(s.img,-s.img.width/2,-s.img.height/2); g.restore(); }
  g.globalAlpha = 1; g.fillStyle = '#fff';
  for(const b of bubbles){ b.y -= b.v*dt60; b.x += Math.sin(t*.5+b.ph)*.3*dt60; if(b.y < -20){ b.y = H+20; b.x = Math.random()*W; }   // 上升的小方格氣泡
    g.globalAlpha = .55; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(sn(b.x), sn(b.y), b.s, b.s); }
  for(const d of drops){                                                                          // 閃爍的方形亮粉
    const a = Math.max(0,Math.sin(t*d.sp+d.ph)); if(a < .05) continue; g.globalAlpha = Math.pow(a,3)*.95; const z = d.s*(1+bass*.5);
    g.fillRect(sn(d.x), sn(d.y), z, z); if(d.s > 3.4){ g.fillRect(sn(d.x)-z, sn(d.y), z, z); g.fillRect(sn(d.x)+z, sn(d.y), z, z); g.fillRect(sn(d.x), sn(d.y)-z, z, z); g.fillRect(sn(d.x), sn(d.y)+z, z, z); } }
  g.globalAlpha = 1;
}
function draw(now){
  if(!active) return;
  raf = requestAnimationFrame(draw);
  const dt = Math.min(.05,(now-lastT)/1000 || .016); lastT = now; dt60 = dt*60;
  const th = T(), t = now/1000, sx = sideW+(W-sideW)/2, hy = H*.55, r = Math.min(W-sideW,H)*.22*(1+bass*.1);
  const bg = g.createLinearGradient(0,0,0,H); th.sky.forEach(([o,c]) => bg.addColorStop(o,c)); g.fillStyle = bg; g.fillRect(0,0,W,H);
  updateAudio(dt60); drawRow(t);                                   // 旋律粒子列：最後方
  th.decor === 'grid' ? drawGrid(t,th,sx,hy,r) : drawLime(t);
  drawFireworks(dt60,dt);
}

// ---------- 互動與介面 ----------
sec.addEventListener('pointerdown', e => {
  if(!active || e.target.closest('button, a, input, textarea, .wrap')) return;
  const r = cv.getBoundingClientRect(); burst(e.clientX-r.left, e.clientY-r.top);          // 點擊只出現煙火，不發出聲音
});
window.addEventListener('keydown', e => {
  if(!active || e.repeat || (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName))) return;
  burst(W*(.3+Math.random()*.6), H*(.18+Math.random()*.35));
});
function setTheme(n){ theme = n; sec.dataset.theme = n; if(document.documentElement.dataset) document.documentElement.dataset.theme = n; localStorage.setItem('mi_home_theme', n); buildRowColors();
  sec.querySelectorAll('[data-theme-btn]').forEach(b => b.classList.toggle('on', +b.dataset.themeBtn === n)); }
function refreshBgm(){
  const c = bgm.current();
  sec.querySelectorAll('[data-bgm]').forEach(b => b.classList.toggle('on', +b.dataset.bgm === c));
  nowEl.textContent = c >= 0 ? `♪ 播放中：${bgm.TRACKS[c].name}（再點一次停止）` : '未播放，點選上方曲目即可開始';
}
sec.addEventListener('click', e => {
  const b = e.target.closest('[data-bgm]');
  if(b){
    const i = +b.dataset.bgm;
    if(bgm.current() === i){ bgm.stop(); refreshBgm(); return; }
    refreshBgm(); nowEl.textContent = '載入中…';                                                  // 大檔案需要解碼，先顯示載入中
    bgm.start(i).then(r => { if(r === 'error'){ refreshBgm(); nowEl.textContent = '載入失敗，請確認音檔路徑'; } else if(r === 'ok') refreshBgm(); });
    return;
  }
  const th = e.target.closest('[data-theme-btn]'); if(th) setTheme(+th.dataset.themeBtn);
});
// 背景音樂音量（只影響主畫面的背景音樂，會記住）
let vol = localStorage.getItem('mi_bgm_vol'); vol = vol === null ? 70 : +vol; volEl.value = vol; volVal.textContent = vol+'%'; bgm.setVolume(vol/100);
volEl.addEventListener('input', () => { vol = +volEl.value; volVal.textContent = vol+'%'; bgm.setVolume(vol/100); localStorage.setItem('mi_bgm_vol', vol); });

toggle.addEventListener('click', () => { collapsed = !collapsed; sec.classList.toggle('collapsed', collapsed); toggle.textContent = collapsed ? '›' : '‹'; measure(); setTimeout(measure,320); });
function measure(){ sideW = collapsed ? 0 : side.offsetWidth; }
function sizeCanvas(){
  const r = cv.parentElement.getBoundingClientRect(); W = r.width; H = r.height;
  const dpr = Math.max(1, Math.min(window.devicePixelRatio||1, 2, Math.sqrt(3.6e6/(W*H))));
  cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr); g.setTransform(dpr,0,0,dpr,0,0);
}
export const home = {
  enter(){ active = true; this.resize(); setTheme(theme); refreshBgm(); lastT = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); },
  leave(){ active = false; sparks = []; flashes = []; bgm.stop(); refreshBgm(); cancelAnimationFrame(raf); },     // 離開主畫面時停止背景音樂
  resize(){
    sizeCanvas(); measure(); buildLime();
    drops = Array.from({length:80}, () => ({x:Math.random()*W, y:Math.random()*H, v:5+Math.random()*7, k:Math.random()<.5?0:1, s:2+Math.random()*3, ph:Math.random()*6.28, sp:.8+Math.random()*2.2}));
    bubbles = Array.from({length:26}, () => ({x:Math.random()*W, y:Math.random()*H, v:.2+Math.random()*.45, s:6+Math.random()*10, ph:Math.random()*6.28}));
    buildRowColors();
  }
};
