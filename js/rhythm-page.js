import './i18n.js';
import {getProfile} from './profile.js';
import {getCtx, getAnalyser, stopAll, playTone, playKick, playHat, playBuffer, playSfx, setMusicVolume, setSfxVolume, setSfxStyle} from './audio.js';
import {SONGS, DIFFS, autoChart} from './songs.js';
import * as LB from './leaderboard.js';

// ===== 4K 節奏遊戲（獨立頁面 rhythm.html，單人模式）=====
// 譜面格式：notes:[{time, lane, dur?}]；有 dur 的是長按音符（按住 dur 秒）。
const $ = id => document.getElementById(id);
const cv = $('cv'), g = cv.getContext('2d'), stage = $('stage'), ov = $('overlay'), champ = $('champ');
const listEl = $('songList'), diffEl = $('diffSel'), diffNote = $('diffNote'), lbBox = $('lbBox'), lbSong = $('lbSong'), startBtn = $('startBtn'), quitBtn = $('quitBtn'), hudBtn = $('hudBtn'), hudPanel = $('hudPanel');
const KEYS = ['a','d','j','l'], COL = ['#ff5c8a','#ffd166','#06d6a0','#4cc3f0'];
const num = (k,d) => { const v = localStorage.getItem(k); return v === null ? d : +v; };
let songIdx = Math.max(0, SONGS.findIndex(s => s.id === localStorage.getItem('mi_song')));
let diff = Math.min(5, Math.max(1, num('mi_diff',3)));
let vm = num('mi_vol_music',80), vs = num('mi_vol_sfx',80), vl = num('mi_lat',0);          // 音樂 / 音效音量（%）、延遲校正（ms）
let W = 0, H = 0, st = null, loading = false, flash = [0,0,0,0], judge = {txt:'', t:0}, bass = 0, shake = 0, milestone = {t:0, txt:''};
let holding = [null,null,null,null], rings = [], sparks = [], stars = [], geo = {x0:0, lw:0, tot:0, hitY:0}, lastFrame = 0;
const ptrLane = new Map(), bufCache = new Map(), fq = new Uint8Array(256);
const mmss = s => `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
const fmt = n => Number(n).toLocaleString('en-US');
const mk = (tag, cls, txt) => { const e = document.createElement(tag); if(cls) e.className = cls; if(txt !== undefined) e.textContent = txt; return e; };
const avatarImg = src => { const i = mk('img'); i.src = src; i.alt = ''; return i; };

// ---------- 音量與延遲校正（側欄與遊玩中面板共用同一組數值）----------
function syncVol(){
  document.querySelectorAll('.vm').forEach(i => i.value = vm); document.querySelectorAll('.vmv').forEach(b => b.textContent = vm+'%');
  document.querySelectorAll('.vs').forEach(i => i.value = vs); document.querySelectorAll('.vsv').forEach(b => b.textContent = vs+'%');
  document.querySelectorAll('.vl').forEach(i => i.value = vl); document.querySelectorAll('.vlv').forEach(b => b.textContent = (vl > 0 ? '+' : '')+vl+' ms');
}
const bindRange = (cls, key, set) => document.querySelectorAll(cls).forEach(i => {
  i.addEventListener('input', () => { set(+i.value); localStorage.setItem(key, i.value); syncVol(); });
  i.addEventListener('change', () => i.blur());                       // 放開滑桿後取消焦點，避免鍵盤 D/F/J/K 被滑桿吃掉
});
bindRange('.vm','mi_vol_music', v => { vm = v; setMusicVolume(v/100); });
bindRange('.vs','mi_vol_sfx', v => { vs = v; setSfxVolume(v/100); });
bindRange('.vl','mi_lat', v => { vl = v; });
setMusicVolume(vm/100); setSfxVolume(vs/100); syncVol();
hudBtn.addEventListener('click', () => { hudPanel.hidden = !hudPanel.hidden; });

// ---------- 敲擊音效風格（清脆／厚實／悶響）與厚度；「試聽音效」可以不開始遊戲就聽 ----------
let sStyle = localStorage.getItem('mi_sfx_style2') || 'snare', sWeight = num('mi_sfx_weight',65);
const sfxStyleEl = $('sfxStyle'), sfxW = $('sfxWeight'), sfxWV = $('sfxWeightV');
function applySfx(){
  setSfxStyle(sStyle, sWeight/100);
  sfxStyleEl.value = sStyle;
  sfxW.value = sWeight; sfxWV.textContent = sWeight+'%';
}
function previewSfx(){ getCtx(); playSfx('Perfect',0); setTimeout(() => playSfx('Perfect',2),170); setTimeout(() => playSfx('Good',1),360); setTimeout(() => playSfx('Tail',3),600); }
sfxStyleEl.addEventListener('change', () => { sStyle = sfxStyleEl.value; localStorage.setItem('mi_sfx_style2',sStyle); applySfx(); sfxStyleEl.blur(); previewSfx(); });
sfxW.addEventListener('input', () => { sWeight = +sfxW.value; localStorage.setItem('mi_sfx_weight',sWeight); applySfx(); });
sfxW.addEventListener('change', () => { sfxW.blur(); previewSfx(); });
$('sfxTest').addEventListener('click', e => { e.currentTarget.blur(); previewSfx(); });
applySfx();

// ---------- 左側：歌曲 / 難度 / 積分榜 ----------
function champLine(rec){
  const d = mk('span','ch'); if(!rec){ d.textContent = '尚無紀錄'; d.classList.add('none'); return d; }
  d.append(''); if(rec.avatar) d.append(avatarImg(rec.avatar)); const n = mk('span','',rec.name); n.dataset.notr = ''; d.append(n, ' · '+fmt(rec.score)); return d;
}
function renderSongs(){
  listEl.replaceChildren();
  SONGS.forEach((s,i) => {
    const b = mk('button','sg'+(i === songIdx ? ' on' : '')); b.type = 'button';
    const t = mk('b','',s.title); t.dataset.notr = ''; const meta = mk('span','meta'); if(s.duration) meta.append(mk('span','',mmss(s.duration))); meta.append(mk('span','',`${s.bpm} BPM`));
    b.append(t, meta, champLine(LB.getChampion(s.id)));
    b.addEventListener('click', () => { if(st && !st.over) return; songIdx = i; localStorage.setItem('mi_song',s.id); renderAll(); });
    listEl.append(b);
  });
}
function renderDiff(){
  diffEl.replaceChildren();
  DIFFS.forEach(d => { const b = mk('button',d.lv === diff ? 'on' : '',String(d.lv)); b.type = 'button';
    b.addEventListener('click', () => { diff = d.lv; localStorage.setItem('mi_diff',diff); renderDiff(); }); diffEl.append(b); });
  const d = DIFFS[diff-1]; diffNote.textContent = `Lv${d.lv} ${d.name}，落下時間 ${d.ap} 秒`;
}
function renderLB(){
  const song = SONGS[songIdx], board = LB.getBoard(song.id).slice(0,5); lbSong.textContent = '· '+song.title; lbBox.replaceChildren();
  if(!board.length){ lbBox.append(mk('div','np','尚無紀錄')); return; }
  board.forEach((r,i) => { const row = mk('div','lbrow'+(i === 0 ? ' top' : '')); row.append(mk('span','rk',String(i+1)));
    if(r.avatar) row.append(avatarImg(r.avatar)); const n = mk('span','nm',r.name); n.dataset.notr = ''; row.append(n, mk('span','lv','Lv'+r.diff), mk('b','',fmt(r.score))); lbBox.append(row); });
}
function renderChamp(){
  const rec = LB.getChampion(SONGS[songIdx].id); champ.hidden = !rec; champ.replaceChildren(); if(!rec) return;
  champ.append(mk('span','','最高分')); if(rec.avatar) champ.append(avatarImg(rec.avatar));
  const n = mk('b','',rec.name); n.dataset.notr = ''; champ.append(n, mk('span','',fmt(rec.score)));
}
function renderAll(){ renderSongs(); renderDiff(); renderLB(); renderChamp(); }

// ---------- 遊戲流程 ----------
function showIdle(){ ov.hidden = false; ov.replaceChildren(); const p = mk('div','panel'); p.append(mk('h2','','4K 節奏'), mk('p','sub','先在左側選歌和難度，再按「開始」')); ov.append(p); }
function clearHolds(){ holding = [null,null,null,null]; }
function toMenu(){ clearHolds(); st = null; stopAll(); document.body.classList.remove('playing'); quitBtn.hidden = true; hudBtn.hidden = true; hudPanel.hidden = true; sizeCanvas(); showIdle(); renderAll(); }
async function loadBuf(url){
  if(bufCache.has(url)) return bufCache.get(url);
  const r = await fetch(url); if(!r.ok) throw new Error(r.status);
  const b = await getCtx().decodeAudioData(await r.arrayBuffer()); bufCache.clear(); bufCache.set(url,b); return b;   // 只快取目前這首
}
async function start(){
  if(loading || (st && !st.over)) return;
  const song = SONGS[songIdx]; loading = true; const c = getCtx(); stopAll(); clearHolds();
  ov.hidden = false; ov.replaceChildren(); const lp = mk('div','panel'); lp.append(mk('p','sub','載入中…')); ov.append(lp);
  let buf = null, notes, length;
  try{
    if(song.audio) buf = await loadBuf(song.audio);
    if(song.chart) notes = (await (await fetch(song.chart)).json()).notes;
    length = buf ? buf.duration+1.5 : song.bars*4*60/song.bpm+2;
    if(!notes) notes = autoChart(song.bpm, buf ? buf.duration-1.5 : song.bars*4*60/song.bpm, song.offset || 0);
  }catch(e){ loading = false; ov.replaceChildren(); const p = mk('div','panel'); p.append(mk('p','sub','載入失敗，請確認音檔路徑'), mk('button','','返回選單')); p.lastChild.addEventListener('click',toMenu); ov.append(p); return; }
  loading = false;
  const t0 = c.currentTime+2.2, beat = 60/song.bpm;
  if(buf) playBuffer(buf, t0);
  else { const bass2 = [110,98,87.3,98], lead = [440,523,659,587];
    for(let b=0;b<length/beat;b++){ const t = t0+b*beat; playKick(t); playHat(t+beat/2); if(b%2 === 0) playTone(bass2[(b>>2)%4],t,beat*.9,'sawtooth',.1); if(b%4 === 2) playTone(lead[(b>>2)%4],t,beat*.8,'triangle',.12); } }
  const list = notes.map(n => ({...n, done:false, started:false})), holds = list.filter(n => n.dur).length;
  st = {song, ctx:c, start:t0, length, ap:DIFFS[diff-1].ap, diff, notes:list, total:list.length+holds, score:0, combo:0, max:0, cnt:{Perfect:0,Good:0,Miss:0}, over:false};
  rings = []; sparks = []; ov.hidden = true; document.body.classList.add('playing'); quitBtn.hidden = false; hudBtn.hidden = false; sizeCanvas(); renderChamp();
}
const songT = () => st.ctx.currentTime-st.start-vl/1000;            // 目前歌曲時間（含延遲校正）
function reg(j){
  st.cnt[j]++;
  if(j === 'Miss') st.combo = 0; else {
    st.combo++; st.max = Math.max(st.max,st.combo); st.score += (j === 'Perfect' ? 1000 : 600)+Math.min(st.combo,100)*5;
    if(st.combo % 50 === 0){ milestone = {t:performance.now(), txt:st.combo+' COMBO!'}; shake = 10; }
  }
  judge = {txt:j, t:performance.now()};
}
const laneX = l => geo.x0+l*geo.lw+geo.lw/2;
function fxHit(l, j){                                                // 命中特效：光環 + 火花
  const x = laneX(l), y = geo.hitY, col = j === 'Perfect' ? '#ffe066' : j === 'Good' ? '#7ee8fa' : '#ff6b6b', n = j === 'Perfect' ? 18 : j === 'Good' ? 11 : 6;
  rings.push({x, y, t:performance.now(), col, r:j === 'Perfect' ? geo.lw*.95 : geo.lw*.7});
  for(let i=0;i<n;i++){ const a = j === 'Miss' ? Math.PI/2+(Math.random()-.5)*1.4 : -Math.PI/2+(Math.random()-.5)*2.6, s = (j === 'Miss' ? 1.5 : 2.5)+Math.random()*4;
    sparks.push({x, y, vx:Math.cos(a)*s, vy:Math.sin(a)*s, life:1, col:i%3 === 0 ? '#fff' : col, s:2+Math.random()*3}); }
  if(sparks.length > 400) sparks.splice(0, sparks.length-400);
}
function press(l){
  if(!st || st.over || holding[l]) return; flash[l] = 1;
  const t = songT(); let best = null;
  for(const n of st.notes){ if(n.done || n.started || n.lane !== l) continue; if(n.time-t > .15) break; const d = Math.abs(n.time-t); if(d <= .12 && (!best || d < best.d)) best = {n,d}; }
  if(!best) return;
  const n = best.n, j = best.d <= .05 ? 'Perfect' : 'Good'; reg(j); fxHit(l,j); playSfx(j,l);
  if(n.dur){ n.started = true; n.nextTick = n.time+.1; n.tickN = 0; holding[l] = n; } else n.done = true;
}
function finishHold(n, ok){
  holding[n.lane] = null; n.done = true;
  if(ok){ reg('Perfect'); fxHit(n.lane,'Perfect'); playSfx('Tail',n.lane); } else { reg('Miss'); fxHit(n.lane,'Miss'); playSfx('Miss',n.lane); }
}
function release(l){
  const n = holding[l]; if(!n || !st || st.over) return;
  finishHold(n, songT() >= n.time+n.dur-.14);                         // 提早放開＝長按中斷
}
function end(){
  st.over = true; quitBtn.hidden = true; hudBtn.hidden = true; hudPanel.hidden = true; clearHolds();
  const tot = st.total || 1, acc = (st.cnt.Perfect+st.cnt.Good*.6)/tot, grade = acc >= .95 ? 'S' : acc >= .85 ? 'A' : acc >= .7 ? 'B' : acc >= .5 ? 'C' : 'D';
  const u = getProfile(), songId = st.song.id, rankP = mk('p','sub','排行榜同步中…'); rankP.style.textAlign = 'center';
  const sent = LB.submit(songId, {name:u ? u.nick : '玩家', avatar:u ? u.avatar : '', score:st.score, diff:st.diff, acc:+(acc*100).toFixed(1), combo:st.max, t:Date.now()});   // 送到雲端排行榜（沒有雲端時存本機）
  sent.then(res => {
    if(res.isRecord){ rankP.textContent = '新紀錄'; rankP.style.cssText = 'text-align:center;color:#ffe27a;font-weight:700'; }
    else rankP.textContent = res.rank > 0 ? `排行榜第 ${res.rank} 名` : '';
    renderAll();
  });
  renderAll();
  ov.hidden = false; ov.replaceChildren(); const p = mk('div','panel');
  const info = mk('p'); info.style.textAlign = 'center'; info.append('分數 ', mk('b','',String(st.score)), `　最大連擊 ${st.max}　準確率 ${(acc*100).toFixed(1)}%`);
  const cn = mk('p','sub',`Perfect ${st.cnt.Perfect} · Good ${st.cnt.Good} · Miss ${st.cnt.Miss}`); cn.style.textAlign = 'center';
  p.append(mk('h2','',`${st.song.title} 結算`), mk('div','res',grade), info, cn);
  p.append(rankP);
  const acts = mk('div','acts'), again = mk('button','','再玩一次'), back = mk('button','','返回選單');
  again.addEventListener('click',start); back.addEventListener('click',toMenu); acts.append(again,back); p.append(acts); ov.append(p);
}
function update(t, now){                                             // 每幀：漏接判定、長按計分與自動收尾
  for(const n of st.notes){
    if(n.done) continue;
    if(!n.started){ if(t-n.time > .12){ n.done = true; reg('Miss'); if(n.dur) reg('Miss'); fxHit(n.lane,'Miss'); playSfx('Miss',n.lane); } continue; }
    while(t >= n.nextTick && n.nextTick <= n.time+n.dur){ st.score += 20; n.nextTick += .1; fxHold(n.lane); if((n.tickN++ & 1) === 0) playSfx('Tick',n.lane); }       // 按住期間持續加分
    if(t >= n.time+n.dur) finishHold(n,true);
  }
}
function fxHold(l){ const x = laneX(l)+(Math.random()-.5)*geo.lw*.5; sparks.push({x, y:geo.hitY, vx:(Math.random()-.5)*1.5, vy:-1-Math.random()*3, life:.8, col:COL[l], s:2+Math.random()*2}); }

// ---------- 繪製 ----------
function drawNote(n, t, speed){
  const {x0, lw, hitY} = geo, xl = x0+n.lane*lw+6, w = lw-12, yh = hitY-(n.time-t)*speed, c = COL[n.lane];
  if(!n.dur){
    g.fillStyle = c; g.beginPath(); g.roundRect(xl,yh-10,w,20,8); g.fill();
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(xl+8,yh-7,w-16,3); return;
  }
  const yt = hitY-(n.time+n.dur-t)*speed, hy = n.started ? hitY : yh, bw = w*.62, bx = xl+(w-bw)/2, pulse = n.started ? .75+.25*Math.sin(performance.now()/60) : 1;
  const gr = g.createLinearGradient(0,yt,0,hy); gr.addColorStop(0,c+'66'); gr.addColorStop(1,c+(n.started ? 'ee' : 'aa'));
  g.fillStyle = gr; g.beginPath(); g.roundRect(bx,yt,bw,Math.max(8,hy-yt),10); g.fill();
  g.strokeStyle = n.started ? '#fff' : c; g.globalAlpha = n.started ? pulse : .9; g.lineWidth = 2; g.stroke(); g.globalAlpha = 1;
  g.fillStyle = n.started ? '#fff' : c; g.beginPath(); g.roundRect(xl,hy-10,w,20,8); g.fill();              // 頭部
  g.fillStyle = c; g.globalAlpha = .9; g.beginPath(); g.roundRect(bx-2,yt-4,bw+4,8,4); g.fill(); g.globalAlpha = 1;   // 尾端
}
function draw(now){
  requestAnimationFrame(draw);
  const dt = Math.min(.05,(now-lastFrame)/1000 || .016); lastFrame = now; const f60 = dt*60;
  const an = getAnalyser(); if(an && st && !st.over){ an.getByteFrequencyData(fq); bass += ((fq[1]+fq[2]+fq[3])/3/255-bass)*.35; } else bass *= .9;
  const tot = Math.min(W,520), x0 = (W-tot)/2, lw = tot/4, hitY = H*.78; geo = {x0, lw, tot, hitY};
  const speed = hitY/(st ? st.ap : 1.5);
  g.save(); if(shake > .4){ g.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake); shake *= Math.pow(.86,f60); }
  const bg = g.createLinearGradient(0,0,0,H); bg.addColorStop(0,'#0a0f2c'); bg.addColorStop(1,'#1a1040'); g.fillStyle = bg; g.fillRect(-10,-10,W+20,H+20);
  const gl = g.createRadialGradient(W/2,hitY,10,W/2,hitY,Math.max(W,H)*.7); gl.addColorStop(0,`rgba(120,90,255,${.07+bass*.22})`); gl.addColorStop(1,'rgba(120,90,255,0)'); g.fillStyle = gl; g.fillRect(0,0,W,H);   // 隨低音脈動的背景光
  if(!stars.length) stars = Array.from({length:60}, () => ({x:Math.random(), y:Math.random(), s:.4+Math.random()*1.4}));
  g.fillStyle = '#fff'; for(const s of stars){ s.y += (.0006+bass*.004)*s.s*f60; if(s.y > 1) s.y = 0; g.globalAlpha = .25+s.s*.2; g.fillRect(s.x*W, s.y*H, s.s, s.s); } g.globalAlpha = 1;
  for(let i=0;i<4;i++){
    g.fillStyle = `rgba(255,255,255,${.04+flash[i]*.1})`; g.fillRect(x0+i*lw+1,0,lw-2,H);
    if(flash[i] > .02){ const bm = g.createLinearGradient(0,hitY-H*.55,0,hitY); bm.addColorStop(0,COL[i]+'00'); bm.addColorStop(1,COL[i]); g.globalAlpha = flash[i]*.55; g.fillStyle = bm; g.fillRect(x0+i*lw+2,hitY-H*.55,lw-4,H*.55); g.globalAlpha = 1; }   // 命中光柱
    g.fillStyle = COL[i]; g.globalAlpha = .18+flash[i]*.5; g.fillRect(x0+i*lw+2,hitY,lw-4,H-hitY); g.globalAlpha = 1;
    g.fillStyle = '#fff'; g.font = 'bold 20px system-ui'; g.textAlign = 'center'; g.fillText(KEYS[i].toUpperCase(), x0+i*lw+lw/2, hitY+(H-hitY)/2+7); flash[i] *= Math.pow(.88,f60);
    if(holding[i]){ g.save(); g.globalCompositeOperation = 'lighter'; const hg = g.createRadialGradient(x0+i*lw+lw/2,hitY,2,x0+i*lw+lw/2,hitY,lw*.9); hg.addColorStop(0,COL[i]); hg.addColorStop(1,COL[i]+'00'); g.fillStyle = hg; g.globalAlpha = .6+.3*Math.sin(now/70); g.fillRect(x0+i*lw-lw*.4,hitY-lw,lw*1.8,lw*2); g.restore(); if(Math.random() < .6*f60) fxHold(i); }
  }
  g.fillStyle = '#fff'; g.shadowColor = '#9fb0ff'; g.shadowBlur = 0; g.fillRect(x0,hitY-2,tot,4);
  if(st){
    const t = songT();
    if(!st.over){ update(t,now); for(const n of st.notes){ if(n.done) continue; if(hitY-(n.time-t)*speed < -30) break; drawNote(n,t,speed); } if(t > st.length) end(); }
    g.fillStyle = COL[1]; g.fillRect(0,0,W*Math.max(0,Math.min(1,t/st.length)),3);                // 進度條
    g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = 'bold 22px system-ui'; g.fillText(String(st.score),W/2,70);
    g.font = '12px system-ui'; g.globalAlpha = .7; g.fillText(`Lv${st.diff}`,W/2,88); g.globalAlpha = 1;
    if(t < 0){ g.font = 'bold 64px system-ui'; g.fillText(String(Math.ceil(-t)),W/2,H*.45); }
    if(st.combo > 1){ g.font = 'bold 34px system-ui'; g.fillText(st.combo+' COMBO',W/2,H*.35); }
    const age = now-judge.t;
    if(age < 500){ g.save(); g.translate(W/2,H*.5); const sc = 1+.4*Math.max(0,1-age/120); g.scale(sc,sc); g.globalAlpha = 1-age/500; g.fillStyle = judge.txt === 'Miss' ? '#ff6b6b' : judge.txt === 'Perfect' ? '#ffe066' : '#7ee8fa'; g.font = 'bold 28px system-ui'; g.fillText(judge.txt,0,0); g.restore(); }
    const ma = now-milestone.t; if(ma < 900){ g.globalAlpha = 1-ma/900; g.fillStyle = '#fff'; g.font = `bold ${44+ma/12}px system-ui`; g.fillText(milestone.txt,W/2,H*.25); g.globalAlpha = 1; }
  }
  g.save(); g.globalCompositeOperation = 'lighter';                                                // 命中光環與火花
  rings = rings.filter(r => now-r.t < 420);
  for(const r of rings){ const k = (now-r.t)/420; g.strokeStyle = r.col; g.globalAlpha = (1-k)*.9; g.lineWidth = 4*(1-k)+1; g.beginPath(); g.arc(r.x,r.y,r.r*(.2+k*.9),0,6.283); g.stroke(); }
  sparks = sparks.filter(p => { p.life -= .035*f60; if(p.life <= 0) return false; p.vy += .12*f60; p.x += p.vx*f60; p.y += p.vy*f60; g.globalAlpha = p.life; g.fillStyle = p.col; g.fillRect(p.x,p.y,p.s,p.s); return true; });
  g.restore(); g.globalAlpha = 1; g.restore();
}
function sizeCanvas(){
  const r = stage.getBoundingClientRect(); W = r.width; H = r.height;
  const dpr = Math.max(1, Math.min(window.devicePixelRatio||1, 2, Math.sqrt(3.6e6/(W*H))));
  cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr); g.setTransform(dpr,0,0,dpr,0,0);
}

// ---------- 輸入：鍵盤（按下／放開）與觸控（多點、可長按）----------
const typing = e => e.target?.tagName === 'TEXTAREA' || (e.target?.tagName === 'INPUT' && e.target.type !== 'range');
window.addEventListener('keydown', e => { if(e.repeat || typing(e)) return; const l = KEYS.indexOf(e.key.toLowerCase()); if(l >= 0) press(l); });
window.addEventListener('keyup', e => { const l = KEYS.indexOf(e.key.toLowerCase()); if(l >= 0) release(l); });
window.addEventListener('blur', () => { if(st && !st.over) for(let l=0;l<4;l++) release(l); });
cv.addEventListener('pointerdown', e => {
  const r = cv.getBoundingClientRect(); if(e.clientY-r.top < H*.5) return;
  const l = Math.floor((e.clientX-r.left-geo.x0)/geo.lw); if(l >= 0 && l < 4){ ptrLane.set(e.pointerId,l); try{ cv.setPointerCapture(e.pointerId); }catch{} press(l); }
});
const up = e => { const l = ptrLane.get(e.pointerId); if(l === undefined) return; ptrLane.delete(e.pointerId); if(![...ptrLane.values()].includes(l)) release(l); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
startBtn.addEventListener('click', start);
quitBtn.addEventListener('click', toMenu);
window.addEventListener('keydown', e => { if(e.key === 'Escape' && !modal.hidden) modal.hidden = true; else if(e.key === 'Escape' && st && !st.over) toMenu(); });
window.addEventListener('resize', sizeCanvas);
window.addEventListener('profile:change', renderAll);
const modal = $('modal');
$('help').addEventListener('click', () => { modal.hidden = false; });
$('modalClose').addEventListener('click', () => { modal.hidden = true; });
modal.addEventListener('pointerdown', e => { if(e.target === modal) modal.hidden = true; });
document.addEventListener('touchmove', e => { if(!e.target.closest('#side,.pbox,.box,#hudPanel,input')) e.preventDefault(); }, {passive:false});
['gesturestart','dblclick'].forEach(ev => document.addEventListener(ev, e => e.preventDefault()));
window.addEventListener('pointerdown', () => getCtx(), {once:true});

LB.onChange(() => { if(!(st && !st.over)) renderAll(); });          // 排行榜有變動（別人破紀錄、雲端讀取完成）時更新畫面，遊玩中不打斷
LB.init(SONGS.map(s => s.id));
sizeCanvas(); renderAll(); showIdle(); requestAnimationFrame(draw);
