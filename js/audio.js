let ctx, master, comp, noiseBuf, analyser, musicGain, sfxGain, musicVol = .8, sfxVol = .8;
export function getCtx(){
  if(!ctx){
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    comp = ctx.createDynamicsCompressor();         // 80 人同時彈奏時避免爆音
    comp.connect(ctx.destination); newMaster();
    analyser = ctx.createAnalyser(); analyser.fftSize = 512; analyser.smoothingTimeConstant = .72; comp.connect(analyser);   // 供主畫面粒子跟隨旋律
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * .2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for(let i=0;i<d.length;i++) d[i] = Math.random()*2-1;
  }
  if(ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function newMaster(){
  master = ctx.createGain(); master.gain.value = .7; master.connect(comp);
  musicGain = ctx.createGain(); musicGain.gain.value = musicVol; musicGain.connect(master);      // 音樂音量（音遊用）
  sfxGain = ctx.createGain(); sfxGain.gain.value = sfxVol; sfxGain.connect(master);            // 音效音量（敲擊音效用）
}
export function setMusicVolume(v){ musicVol = v; if(musicGain) musicGain.gain.setTargetAtTime(v, ctx.currentTime, .02); }
export function setSfxVolume(v){ sfxVol = v; if(sfxGain) sfxGain.gain.setTargetAtTime(v, ctx.currentTime, .02); }
// 立即靜音所有已排程的聲音（離開遊戲、返回主畫面時使用）
export function setMasterGain(v){ if(ctx && master) master.gain.setTargetAtTime(v, ctx.currentTime, .03); }
export function stopAll(){ if(!ctx) return; master.disconnect(); newMaster(); }
export function playBuffer(buf, t){ const c = getCtx(), s = c.createBufferSource(); s.buffer = buf; s.connect(musicGain); s.start(t); return s; }   // 播放音檔（音檔歌曲用）
export function playLoop(buf){ const c = getCtx(), s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(musicGain); s.start(); return s; }   // 無限循環播放（背景音樂用）
export const getAnalyser = () => analyser;
export const mtof = m => 440 * 2 ** ((m - 69) / 12);

export function playTone(freq, t, dur=.3, type='sine', vol=.3){
  const c = getCtx(), o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(vol,.0002), t + .01);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .05);
}
export function playKick(t){
  const c = getCtx(), o = c.createOscillator(), g = c.createGain();
  o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + .12);
  g.gain.setValueAtTime(.6, t); g.gain.exponentialRampToValueAtTime(.0001, t + .18);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + .2);
}
export function playHat(t){
  const c = getCtx(), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = 7000;
  g.gain.setValueAtTime(.18, t); g.gain.exponentialRampToValueAtTime(.0001, t + .05);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + .06);
}
export function playClick(){ playTone(1500, getCtx().currentTime, .06, 'square', .1); }
// 合成鋼琴：三角波基音 + 泛音，指數衰減
export function playNote(midi, vel=.8, vol=1){
  const t = getCtx().currentTime, f = mtof(midi), v = vel * vol;
  playTone(f, t, 1.6, 'triangle', .28*v);
  playTone(f*2, t, .7, 'sine', .1*v);
  playTone(f*3, t, .3, 'sine', .04*v);
}
// 柔和長音（氛圍和弦用）：緩慢淡入、淡出，雙振盪器微失諧
export function playPad(freq, t, dur, vol=.05, type='sawtooth'){
  const c = getCtx(), g = c.createGain(), f = c.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 1300;
  [-6,6].forEach(d => { const o = c.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = d; o.connect(f); o.start(t); o.stop(t+dur+1.2); });
  g.gain.setValueAtTime(.0001,t); g.gain.linearRampToValueAtTime(vol,t+Math.min(1.2,dur*.4)); g.gain.setValueAtTime(vol,t+dur); g.gain.linearRampToValueAtTime(.0001,t+dur+1);
  f.connect(g); g.connect(master);
}

// ===== 音遊敲擊音效（走獨立的音效音量）=====
// 三種風格，皆為預先合成的短音色（BufferSource 播放，不會有電子「嗶」聲）：
//   crisp 清脆：很短的高頻「喀」＋亮亮的木質敲擊，帶一點尾音（偏手遊點擊音的感覺）
//   heavy 厚實：同樣有清脆的起音，但下面多了一層短而有力的低頻「咚」，打起來有重量感
//   soft  悶響：你原本調的低沉悶響
//   snare 小鼓＋撥弦：一聲緊實的小鼓，疊上一個撥弦音（四條軌道各自不同音高，連打會形成旋律）
//   pop   小鼓＋啵：一聲小鼓，疊上一個短短的「啵」（音高快速下滑的氣泡聲）
// weight（0～1）控制「厚度」：低頻那一層的強度與長度。
const LANE_RATE = [1, 1.122, 1.26, 1.498];                         // 四條軌道略微不同的音高（五聲音階）
let sfxBufs = null, sfxStyle = 'heavy', sfxWeight = .65;
export function setSfxStyle(style, weight){ sfxStyle = ['snare','pop','crisp','heavy','soft'].includes(style) ? style : 'heavy'; sfxWeight = Math.min(1, Math.max(0, weight ?? sfxWeight)); sfxBufs = null; }
function mkBuf(dur, fn){                                           // fn(t, h, w, lp)：時間、高通噪音、白噪音、低通噪音
  const c = getCtx(), sr = c.sampleRate, n = Math.floor(dur*sr), b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
  let hp = 0, lp = 0; for(let i=0;i<n;i++){ const x = Math.random()*2-1; lp += .12*(x-lp); d[i] = fn(i/sr, x-hp, x, lp); hp = x; }
  let mx = 0; for(let i=0;i<n;i++) mx = Math.max(mx, Math.abs(d[i]));
  const k = .9/(mx || 1), fade = Math.floor(.006*sr); for(let i=0;i<n;i++) d[i] *= k*(i > n-fade ? (n-i)/fade : 1);
  return b;
}
function ksBuf(freq, dur, damp){                                   // Karplus-Strong 撥弦：噪音脈衝在延遲線裡反覆平均，自然衰減成弦的聲音
  const c = getCtx(), sr = c.sampleRate, N = Math.max(2, Math.round(sr/freq)), n = Math.floor(dur*sr), b = c.createBuffer(1, n, sr), d = b.getChannelData(0), line = new Float32Array(N);
  let prev = 0; for(let i=0;i<N;i++){ prev += .6*((Math.random()*2-1)-prev); line[i] = prev; }
  let idx = 0; for(let i=0;i<n;i++){ const cur = line[idx]; d[i] = cur; line[idx] = damp*.5*(cur+line[(idx+1)%N]); idx = (idx+1)%N; }
  const pk = Math.floor(.004*sr); for(let i=0;i<pk;i++) d[i] += (Math.random()*2-1)*.5*(1-i/pk);      // 撥片碰弦的瞬間
  let mx = 0; for(let i=0;i<n;i++) mx = Math.max(mx, Math.abs(d[i])); const k = .9/(mx || 1), fade = Math.floor(.006*sr);
  for(let i=0;i<n;i++) d[i] *= k*(i > n-fade ? (n-i)/fade : 1); b._rate = (sr/N)/freq; return b;     // _rate：修正整數延遲造成的音高誤差
}
const LANE_HZ = [523.25, 587.33, 659.25, 783.99];                  // 四條軌道的撥弦音高（C5 D5 E5 G5，五聲音階）
const TAU = 2*Math.PI, md = (t, f, tau, a=1) => a*Math.exp(-t/tau)*Math.sin(TAU*f*t);                    // 一個衰減的泛音
const bd = (t, f0, f1, k, tau, a=1) => a*Math.exp(-t/tau)*Math.sin(TAU*(f1*t + (f0-f1)/k*(1-Math.exp(-k*t))));   // 頻率由 f0 滑向 f1 的敲擊體
const ck = (t, h, tau, a=1) => a*h*Math.exp(-t/tau);                                                    // 起音的「喀」
function buildSfx(){
  const w = sfxWeight, L = .35+.9*w;                               // L：低頻層的強度係數
  if(sfxStyle === 'crisp') sfxBufs = {
    Perfect: mkBuf(.24, (t,h) => ck(t,h,.0012,.95) + bd(t,2400,1700,120,.03,.8) + md(t,3600,.02,.45) + md(t,5400,.055,.3) + bd(t,170,90,40,.05,.5*L)),
    Good:    mkBuf(.2,  (t,h) => ck(t,h,.0016,.6) + bd(t,1700,1200,90,.035,.8) + md(t,2600,.02,.35) + bd(t,150,85,40,.05,.45*L)),
    Tail:    mkBuf(.8,  (t,h) => ck(t,h,.0016,.7) + md(t,2600,.25,1) + md(t,2600*2.76,.16,.6) + md(t,2600*5.4,.09,.35) + bd(t,160,80,30,.12,.4*L)),
    Tick:    mkBuf(.07, (t,h) => ck(t,h,.001,.8) + md(t,3200,.012,.5))
  };
  else if(sfxStyle === 'heavy') sfxBufs = {
    Perfect: mkBuf(.34, (t,h,x,lp) => ck(t,h,.0015,1) + bd(t,950,520,60,.05,1) + md(t,2800,.025,.5) + .4*lp*Math.exp(-t/.02) + bd(t,150,60,32,.1+.1*w,.7*L)),
    Good:    mkBuf(.3,  (t,h,x,lp) => ck(t,h,.002,.7) + bd(t,700,380,55,.055,1) + .3*lp*Math.exp(-t/.02) + bd(t,125,55,28,.11+.1*w,.65*L)),
    Tail:    mkBuf(.8,  (t,h) => ck(t,h,.0018,.7) + md(t,2200,.22,.8) + md(t,2200*2.76,.14,.45) + md(t,2200*5.4,.07,.25) + bd(t,140,58,26,.18+.15*w,.8*L)),
    Tick:    mkBuf(.09, (t,h) => ck(t,h,.001,.6) + bd(t,800,500,70,.025,.8) + bd(t,110,60,30,.04+.03*w,.5*L))
  };
  else if(sfxStyle === 'snare'){                                   // 小鼓＋撥弦
    const sn = (dur, crack, wire, body, tone) => mkBuf(dur, (t,h,x,lp) => ck(t,h,.0011,crack) + h*Math.exp(-t/wire)*.9 + bd(t,tone*1.6,tone,50,.035,.9) + md(t,tone*2.6,.02,.3) + bd(t,tone*.7,tone*.45,34,.06+.05*w,body*L));
    sfxBufs = {
      Perfect: {base: sn(.26, 1, .07, .35, 215), layers: LANE_HZ.map(f => ksBuf(f, .5, .996)), lg:.62},
      Good:    {base: sn(.22, .6, .05, .3, 185), layers: LANE_HZ.map(f => ksBuf(f/2, .36, .99)), lg:.5},
      Tail:    {base: sn(.2, .5, .045, .25, 200), layers: LANE_HZ.map(f => ksBuf(f*2, .9, .998)), lg:.6},
      Tick:    {base: mkBuf(.07, (t,h) => ck(t,h,.001,.8) + h*Math.exp(-t/.02)*.5 + bd(t,380,250,60,.02,.5)), layers:null}
    };
  }
  else if(sfxStyle === 'pop'){                                     // 小鼓＋啵
    const sn = (dur, wire, tone) => mkBuf(dur, (t,h) => ck(t,h,.0011,1) + h*Math.exp(-t/wire)*.9 + bd(t,tone*1.6,tone,50,.035,.9) + bd(t,tone*.7,tone*.45,34,.06+.05*w,.4*L));
    const pop = (f0, f1, tau) => mkBuf(.14, t => bd(t,f0,f1,110,tau,1) + bd(t,f0*2,f1*2,110,tau*.6,.25));
    sfxBufs = {
      Perfect: {base: sn(.26, .07, 215), layers: LANE_HZ.map(f => pop(f*1.7, f*.55, .03)), lg:.7},
      Good:    {base: sn(.22, .05, 185), layers: LANE_HZ.map(f => pop(f*1.2, f*.45, .028)), lg:.55},
      Tail:    {base: sn(.2, .045, 200), layers: LANE_HZ.map(f => pop(f*2.2, f*.9, .06)), lg:.6},
      Tick:    {base: mkBuf(.07, (t,h) => ck(t,h,.001,.8) + h*Math.exp(-t/.02)*.5 + bd(t,380,250,60,.02,.5)), layers:null}
    };
  }
  else sfxBufs = {                                                 // soft：你原本的悶響
    Perfect: mkBuf(.28, (t,h,x) => .5*x*Math.exp(-t/.05) + Math.exp(-t/.07)*Math.sin(TAU*130/6*(1-Math.exp(-6*t)))),
    Good:    mkBuf(.28, (t,h,x) => .5*x*Math.exp(-t/.05) + Math.exp(-t/.07)*Math.sin(TAU*130/6*(1-Math.exp(-6*t)))),
    Tail:    mkBuf(.8,  (t,h,x) => .48*x*Math.exp(-t/.065) + Math.exp(-t/.12)*Math.sin(TAU*138/6.2*(1-Math.exp(-5*t)))),
    Tick:    mkBuf(.07, (t,h,x) => .55*x*Math.exp(-t/.03) + Math.exp(-t/.04)*Math.sin(TAU*165/7*(1-Math.exp(-7*t))))
  };
}
export function playSfx(kind, lane=0){                              // kind: Perfect / Good / Tail / Tick / Miss
  const c = getCtx(); if(!sfxBufs) buildSfx();
  const e = sfxBufs[kind]; if(!e) return;                            // 沒有對應音色（例如已刪除的 Miss）就不發聲
  const gain = {Perfect:1, Good:.85, Tail:.75, Tick:.45, Miss:.55}[kind] ?? .6, jitter = 1+(Math.random()-.5)*.03;
  const shot = (buf, rate, g0) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.playbackRate.value = rate; g.gain.value = g0; s.connect(g); g.connect(sfxGain); s.start(); };
  if(e.base){                                                        // 分層音色（小鼓＋撥弦／啵）：小鼓不變調，撥弦／啵依軌道有不同音高
    shot(e.base, jitter, gain);
    if(e.layers && e.layers[lane]) shot(e.layers[lane], jitter*(e.layers[lane]._rate || 1), gain*(e.lg ?? .6));
  } else shot(e, (kind === 'Miss' ? 1 : (LANE_RATE[lane] || 1))*jitter, gain);       // 單一音色：以軌道改變音高
}

// ===== 象棋音效：落子、吃子、翻棋、將軍、勝負提示 =====
let tockBufs = null;
function buildTock(){
  const tap = (t, o, a = 1) => t < o ? 0 : (t -= o, ck(t, 0, .0015, 0) + bd(t, 700, 380, 60, .03, a) + md(t, 1800, .012, .35*a));      // 一次木頭敲擊（含時間位移）
  tockBufs = {
    move:    mkBuf(.14, (t,h) => ck(t,h,.0015,.8) + tap(t,0,1)),
    capture: mkBuf(.3,  (t,h) => ck(t,h,.002,.9) + tap(t,0,1) + bd(t,130,70,30,.07,.7) + (t > .07 ? ck(t-.07,h,.0015,.5) + tap(t,.07,.8) : 0)),
    flip:    mkBuf(.09, (t,h) => ck(t,h,.002,.5) + bd(t,950,600,70,.02,.7)),
    check:   mkBuf(.6,  t => md(t,1170,.22,.6) + md(t,1760,.18,.4)),
    win:     mkBuf(.9,  t => [523.25,659.25,783.99].reduce((s,f,i) => s + (t > i*.13 ? md(t-i*.13,f,.25,.5) : 0), 0)),
    lose:    mkBuf(.9,  t => [392,329.63,261.63].reduce((s,f,i) => s + (t > i*.15 ? md(t-i*.15,f,.28,.5) : 0), 0))
  };
}
export function playTock(kind){
  const c = getCtx(); if(!tockBufs) buildTock(); const buf = tockBufs[kind]; if(!buf) return;
  const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.playbackRate.value = 1+(Math.random()-.5)*.03; g.gain.value = kind === 'capture' ? 1 : .8; s.connect(g); g.connect(sfxGain); s.start();
}

// ===== 樂器：鋼琴 / 吉他 / 小提琴 / 鼓（粒子共創用）=====
// 鋼琴＝上面的 playNote；吉他＝Karplus-Strong 撥弦模型；小提琴＝鋸齒波 + 濾波 + 顫音 + 慢起音；鼓＝預先合成的鼓組。
export const INSTRUMENTS = ['piano','guitar','violin','drums'];
const guitarBufs = new Map(); let drumBufs = null;
function guitarBuf(midi){                                          // 撥弦：噪音脈衝在延遲線裡反覆平均，自然衰減出弦的音色
  if(guitarBufs.has(midi)) return guitarBufs.get(midi);
  const c = getCtx(), sr = c.sampleRate, f = mtof(midi), N = Math.max(2, Math.round(sr/f)), len = Math.floor(2.4*sr), b = c.createBuffer(1, len, sr), d = b.getChannelData(0), line = new Float32Array(N);
  for(let i=0;i<N;i++) line[i] = (Math.random()*2-1)*(1-.25*i/N);
  let idx = 0; for(let i=0;i<len;i++){ const cur = line[idx]; d[i] = cur; line[idx] = .4985*(cur+line[(idx+1)%N]); idx = (idx+1)%N; }
  let mx = 0; for(let i=0;i<len;i++) mx = Math.max(mx, Math.abs(d[i])); const k = .8/(mx||1), fade = Math.floor(.05*sr);
  for(let i=0;i<len;i++) d[i] *= k*(i > len-fade ? (len-i)/fade : 1);
  b._rate = (sr/N)/f; guitarBufs.set(midi,b); return b;            // _rate：修正整數延遲造成的音高誤差
}
function playGuitar(midi, vel, vol){
  const c = getCtx(), b = guitarBuf(midi), s = c.createBufferSource(), g = c.createGain(), lp = c.createBiquadFilter();
  s.buffer = b; s.playbackRate.value = b._rate; lp.type = 'lowpass'; lp.frequency.value = 1800+vel*3500; g.gain.value = .75*vel*vol;
  s.connect(lp); lp.connect(g); g.connect(master); s.start();
}
function playViolin(midi, vel, vol){
  const c = getCtx(), t = c.currentTime, f = mtof(midi), dur = 1.3, g = c.createGain(), lp = c.createBiquadFilter(), lfo = c.createOscillator(), lg = c.createGain(), a = .14*vel*vol;
  lp.type = 'lowpass'; lp.frequency.value = Math.min(6500, f*4+900); lp.Q.value = .9;
  lfo.frequency.value = 5.3; lg.gain.setValueAtTime(0,t); lg.gain.linearRampToValueAtTime(10,t+.45); lfo.connect(lg); lfo.start(t); lfo.stop(t+dur+.5);        // 顫音（音分）
  [-7,0,7].forEach(det => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; lg.connect(o.detune); o.connect(lp); o.start(t); o.stop(t+dur+.5); });
  g.gain.setValueAtTime(.0001,t); g.gain.linearRampToValueAtTime(a,t+.09); g.gain.setValueAtTime(a,t+dur*.6); g.gain.linearRampToValueAtTime(.0001,t+dur+.3);   // 慢起音、拉弓感
  lp.connect(g); g.connect(master);
}
function buildDrums(){
  const c = getCtx(), sr = c.sampleRate, TAU2 = 2*Math.PI;
  const mk = (dur, fn) => { const n = Math.floor(dur*sr), b = c.createBuffer(1,n,sr), d = b.getChannelData(0); let hp = 0, mx = 0;
    for(let i=0;i<n;i++){ const x = Math.random()*2-1; d[i] = fn(i/sr, x, x-hp); hp = x; mx = Math.max(mx,Math.abs(d[i])); } const k = .9/(mx||1), fade = Math.floor(.006*sr);
    for(let i=0;i<n;i++) d[i] *= k*(i > n-fade ? (n-i)/fade : 1); return b; };
  const sweep = (t, f0, f1, k) => Math.sin(TAU2*(f1*t + (f0-f1)/k*(1-Math.exp(-k*t))));                    // 頻率由 f0 滑向 f1 的正弦
  drumBufs = {
    kick:  mk(.5,  (t,n,h) => Math.exp(-t/.16)*sweep(t,160,45,30)*1.0 + .4*h*Math.exp(-t/.004)),
    snare: mk(.3,  (t,n,h) => .8*h*Math.exp(-t/.075) + .6*Math.sin(TAU2*185*t)*Math.exp(-t/.05)),
    hatC:  mk(.09, (t,n,h) => h*Math.exp(-t/.022)),
    hatO:  mk(.45, (t,n,h) => h*Math.exp(-t/.13)),
    tomL:  mk(.4,  (t,n,h) => Math.exp(-t/.16)*sweep(t,150,82,14) + .3*h*Math.exp(-t/.004)),
    tomM:  mk(.35, (t,n,h) => Math.exp(-t/.14)*sweep(t,210,115,14) + .3*h*Math.exp(-t/.004)),
    tomH:  mk(.3,  (t,n,h) => Math.exp(-t/.12)*sweep(t,290,165,14) + .3*h*Math.exp(-t/.004)),
    clap:  mk(.3,  (t,n,h) => h*(Math.exp(-t/.012)+.8*Math.exp(-Math.max(0,t-.012)/.012)*(t>.012)+.7*Math.exp(-Math.max(0,t-.026)/.012)*(t>.026)+.5*Math.exp(-t/.09))),
    crash: mk(1.2, (t,n,h) => h*Math.exp(-t/.4)*.9 + .12*Math.exp(-t/.3)*(Math.sin(TAU2*4300*t)+Math.sin(TAU2*5800*t)+Math.sin(TAU2*7100*t)))
  };
}
// 音高位置 → 鼓件（左邊偏低音鼓類、右邊偏鈸類）；NOTES 的索引 0～21
const DRUM_BY_IDX = ['kick','hatC','snare','tomL','snare','hatO','tomM','kick','tomH','crash','hatC','clap','kick','snare','hatC','tomM','hatO','tomH','clap','kick','hatC','crash'];
function playDrum(idx, vel, vol){
  const c = getCtx(); if(!drumBufs) buildDrums();
  const name = DRUM_BY_IDX[((idx%DRUM_BY_IDX.length)+DRUM_BY_IDX.length)%DRUM_BY_IDX.length], s = c.createBufferSource(), g = c.createGain();
  s.buffer = drumBufs[name]; s.playbackRate.value = 1+(Math.random()-.5)*.03; g.gain.value = ({kick:1,snare:.85,hatC:.6,hatO:.6,tomL:.9,tomM:.9,tomH:.9,clap:.8,crash:.55}[name])*(.5+.5*vel)*vol; s.connect(g); g.connect(master); s.start();
}
export function playInstrument(inst, midi, vel=.8, vol=1, idx=0){   // idx：該音在音階中的位置，只有鼓會用到
  if(inst === 'guitar') playGuitar(midi, vel, vol);
  else if(inst === 'violin') playViolin(midi, vel, vol);
  else if(inst === 'drums') playDrum(idx, vel, vol);
  else playNote(midi, vel, vol);
}
