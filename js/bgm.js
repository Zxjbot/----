import {getCtx, playLoop, setMusicVolume, stopAll} from './audio.js';

// ===== 背景音樂（無限循環）：主畫面三首 + 聖誕樹一首，全部來自資料夾裡的 mp3 =====
// 順序：1 soft.mp3、2 Rock.mp3、3 JINGLE BELLS.mp3（檔名需與資料夾內完全一致，大小寫也要相同）
export const TRACKS = [
  { name:'Soft', emoji:'', file:'home.music/soft.mp3' },
  { name:'Rock', emoji:'', file:'home.music/Rock.mp3' },
  { name:'Jingle Bells', emoji:'', file:'home.music/JINGLE BELLS.mp3' }
];
let cur = -1, src = null, token = 0, vol = .7, loading = false;
const cache = new Map();                                           // 只快取目前這首的解碼結果，避免佔用太多記憶體
async function load(url){
  if(cache.has(url)) return cache.get(url);
  const r = await fetch(encodeURI(url)); if(!r.ok) throw new Error(r.status);              // 檔名含空格時需要編碼
  const b = await getCtx().decodeAudioData(await r.arrayBuffer()); cache.clear(); cache.set(url,b); return b;
}
function stopSrc(){ try{ src && src.stop(); }catch{} src = null; }
async function run(url){                                           // 回傳 'ok' | 'stale'（被新的操作取代）| 'error'
  stopSrc(); const my = ++token; loading = true; getCtx(); setMusicVolume(vol);
  try{ const buf = await load(url); if(my !== token) return 'stale'; src = playLoop(buf); return 'ok'; }
  catch(e){ console.warn('背景音樂載入失敗：', url, e); if(my === token) cur = -1; return my === token ? 'error' : 'stale'; }
  finally{ if(my === token) loading = false; }
}
export const current = () => cur;
export const isLoading = () => loading;
export function setVolume(v){ vol = v; setMusicVolume(v); }
export async function start(i){ cur = i; return run(TRACKS[i].file); }           // 主畫面：播放第 i 首
export async function playFile(url){ cur = -1; return run(url); }                 // 其他頁面（聖誕樹）：播放指定檔案
export function stop(){ token++; cur = -1; loading = false; stopSrc(); stopAll(); }
