import {db as stubDb} from './net.js';
import * as cloud from './cloud.js';

// ===== 每首歌各自的積分榜 =====
// 有設定 Supabase（config.js）：所有玩家共用同一份排行榜，別人破紀錄時你的畫面會即時更新。
// 沒設定或連不上雲端：退回只存在這個瀏覽器（localStorage）的本機排行榜。
// 規則：每位玩家每首歌只保留最高分（資料庫與本機都是），最多顯示前 10 名。
const KEY = 'mi_lb2';
const localAll = () => { try{ return JSON.parse(localStorage.getItem(KEY)) || {}; }catch{ return {}; } };
let mode = cloud.cloudEnabled ? 'pending' : 'local';               // pending＝還在連線；cloud＝使用雲端；local＝使用本機
let songIds = [], timer = 0; const cache = {}, listeners = [];
const emit = () => listeners.forEach(f => { try{ f(); }catch(e){ console.warn(e); } });
export const onChange = fn => listeners.push(fn);
export const isCloud = () => mode === 'cloud';
export const getBoard = id => mode === 'local' ? (localAll()[id] || []) : (cache[id] || []);
export const getChampion = id => getBoard(id)[0] || null;

async function fetchSong(c, id){
  const {data, error} = await c.from('scores').select('song_id,score,diff,acc,combo,profiles(nick,avatar)').eq('song_id', id).order('score', {ascending:false}).limit(10);
  if(error) throw error;
  return data.map(r => ({name:r.profiles?.nick || '?', avatar:r.profiles?.avatar || '', score:r.score, diff:r.diff, acc:r.acc, combo:r.combo}));
}
export async function refresh(){
  if(mode !== 'cloud' || !songIds.length) return;
  try{ const res = await Promise.all(songIds.map(id => fetchSong(cloud.db(), id))); songIds.forEach((id,i) => { cache[id] = res[i]; }); emit(); }
  catch(e){ console.warn('[雲端] 讀取排行榜失敗：', e); }
}
const refreshSoon = () => { clearTimeout(timer); timer = setTimeout(refresh, 300); };
export async function init(ids){                                    // 傳入所有歌曲 id；連線後讀取排行榜並開始即時更新
  songIds = ids;
  if(!cloud.cloudEnabled){ mode = 'local'; return; }
  if(!(await cloud.ready())){ mode = 'local'; emit(); return; }
  mode = 'cloud'; await refresh();
  try{ cloud.db().channel('scores-live').on('postgres_changes', {event:'*', schema:'public', table:'scores'}, refreshSoon).subscribe(); }catch(e){ console.warn('[雲端] 即時更新未啟用，改為定時更新：', e); }
  setInterval(refresh, 30000);                                      // 保險：即使即時推播沒開，也每 30 秒更新一次
  document.addEventListener('visibilitychange', () => { if(!document.hidden) refresh(); });
}

function localSubmit(id, rec){
  const data = localAll(), board = data[id] || [], prevTop = board[0] ? board[0].score : 0, i = board.findIndex(r => r.name === rec.name);
  if(i >= 0){ if(rec.score > board[i].score) board[i] = rec; } else board.push(rec);
  board.sort((a,b) => b.score-a.score); data[id] = board.slice(0,10); localStorage.setItem(KEY, JSON.stringify(data));
  stubDb.submitScore({songId:id, ...rec});
  const rank = data[id].findIndex(r => r.name === rec.name && r.score === rec.score) + 1;
  return {rank, isRecord: rec.score > prevTop && rank === 1, board:data[id], cloud:false};
}
// 送出成績。回傳 Promise<{rank, isRecord, board, cloud}>；rank 為 0 代表沒進前 10
export async function submit(id, rec){
  if(mode === 'cloud'){
    const prevTop = (getBoard(id)[0] || {}).score || 0;
    try{
      const {error} = await cloud.db().rpc('submit_score', {p_song:id, p_score:rec.score, p_diff:rec.diff, p_acc:rec.acc, p_combo:rec.combo});
      if(error) throw error;
      await refresh(); const board = cache[id] || [], rank = board.findIndex(r => r.name === rec.name) + 1;
      return {rank, isRecord: rec.score > prevTop && rank === 1, board, cloud:true};
    }catch(e){ console.warn('[雲端] 上傳分數失敗，先記錄在這台裝置：', e); }
  }
  return localSubmit(id, rec);
}
