import {SUPABASE_URL, SUPABASE_ANON_KEY} from './config.js';

// ===== 雲端（Supabase）連線：匿名登入 + 玩家資料 =====
// 匿名登入：不用註冊，同一個瀏覽器就是同一位玩家（登入狀態存在瀏覽器裡，清除網站資料就會變成新玩家）。
// 沒有設定 config.js 或連線失敗時，cloudEnabled / ready() 會是 false，網站自動退回本機模式，不會壞掉。
export const cloudEnabled = /^https?:\/\/.+/.test(SUPABASE_URL.trim()) && SUPABASE_ANON_KEY.trim().length > 20;
let client = null, userId = null, readyP = null;
export function ready(){
  if(!cloudEnabled) return Promise.resolve(false);
  return readyP ??= (async () => {
    try{
      const make = globalThis.__SB_FACTORY || (await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')).createClient;   // __SB_FACTORY：僅供自動測試使用
      client = make(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim(), {auth:{persistSession:true, autoRefreshToken:true}});
      const {data} = await client.auth.getSession(); let session = data && data.session;
      if(!session){ const r = await client.auth.signInAnonymously(); if(r.error) throw r.error; session = r.data.session; }
      userId = session.user.id; return true;
    }catch(e){ console.warn('[雲端] 連線失敗，改用本機模式：', e); client = null; return false; }
  })();
}
export const db = () => client;
export const myId = () => userId;

export async function fetchProfile(){
  if(!(await ready())) return null;
  const {data, error} = await client.from('profiles').select('nick,avatar').eq('id', userId).maybeSingle();
  if(error){ console.warn('[雲端] 讀取玩家資料失敗：', error); return null; }
  return data;
}
// 回傳 {ok:true} 或 {error:'taken'|'offline'|'other'}
export async function saveProfile(nick, avatar){
  if(!(await ready())) return {error:'offline'};
  const ck = await client.rpc('nick_available', {p_nick:nick});
  if(ck.error){ console.warn('[雲端] 檢查暱稱失敗：', ck.error); return {error:'other'}; }
  if(ck.data === false) return {error:'taken'};
  const {error} = await client.from('profiles').upsert({id:userId, nick, avatar});
  if(error){ if(error.code === '23505') return {error:'taken'}; console.warn('[雲端] 儲存玩家資料失敗：', error); return {error:'other'}; }
  return {ok:true};
}
