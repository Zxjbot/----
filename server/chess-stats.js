'use strict';
// ===== 象棋戰績：驗證玩家身分、讀取戰績、把結果寫進 Supabase =====
// 需要在伺服器（Render）設定環境變數 SUPABASE_SERVICE_KEY（Supabase 的 secret / service_role 金鑰）。
// 沒設定時整個功能自動關閉，象棋照常可以玩，只是不記錄戰績。
// 網址與公開金鑰會自動從 js/config.js 讀取（也可以用環境變數 SUPABASE_URL / SUPABASE_ANON_KEY 覆蓋）。
const fs = require('fs'), path = require('path');
let cfg = '';
try{ cfg = fs.readFileSync(path.join(__dirname, '..', 'js', 'config.js'), 'utf8'); }catch{}
const pick = name => { const m = cfg.match(new RegExp(name + "\\s*=\\s*'([^']*)'")); return m ? m[1].trim() : ''; };
const URL_ = (process.env.SUPABASE_URL || pick('SUPABASE_URL')).replace(/\/+$/, '');
const ANON = process.env.SUPABASE_ANON_KEY || pick('SUPABASE_ANON_KEY');
const SERVICE = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SECRET_KEY || '';
const enabled = () => !!(URL_ && SERVICE);
if(enabled()) console.log('[戰績] 已啟用：對局結果會記錄到 Supabase');
else console.log('[戰績] 未啟用（沒有設定 SUPABASE_SERVICE_KEY）：象棋可以玩，但不會記錄戰績');

const WIN = 5, LOSS = 3;
const hdr = (key, bearer) => { const h = {apikey:key, 'Content-Type':'application/json'}; if(bearer) h.Authorization = 'Bearer ' + bearer; else if(!key.startsWith('sb_')) h.Authorization = 'Bearer ' + key; return h; };
const zero = () => ({xq:{w:0,l:0,d:0,pts:0}, bq:{w:0,l:0,d:0,pts:0}});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const cache = new Map();                                               // jwt → {id, until}
async function verify(jwt){                                            // 用 Supabase Auth 確認這個登入憑證是真的，回傳玩家 id（失敗回傳 null）
  if(!enabled() || typeof jwt !== 'string' || jwt.length < 20 || jwt.length > 4096) return null;
  const hit = cache.get(jwt); if(hit && hit.until > Date.now()) return hit.id;
  try{
    const r = await fetch(URL_ + '/auth/v1/user', {headers:{apikey:ANON || SERVICE, Authorization:'Bearer ' + jwt}, signal:AbortSignal.timeout(5000)});
    if(!r.ok) return null; const u = await r.json(); if(!u || !UUID.test(u.id || '')) return null;
    if(cache.size > 2000) cache.clear(); cache.set(jwt, {id:u.id, until:Date.now() + 10 * 60000}); return u.id;
  }catch(e){ console.warn('[戰績] 驗證登入失敗：', e.message); return null; }
}
async function load(ids){                                              // 讀取多位玩家的戰績 → Map(id → {xq:{w,l,d,pts}, bq:{...}})
  const out = new Map(ids.map(id => [id, zero()]));
  if(!enabled() || !ids.length) return out;
  try{
    const r = await fetch(`${URL_}/rest/v1/chess_stats?select=user_id,mode,wins,losses,draws,points&user_id=in.(${ids.join(',')})`, {headers:hdr(SERVICE), signal:AbortSignal.timeout(5000)});
    if(!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
    for(const row of await r.json()){ const o = out.get(row.user_id); if(o && o[row.mode]) o[row.mode] = {w:row.wins, l:row.losses, d:row.draws, pts:row.points}; }
  }catch(e){ console.warn('[戰績] 讀取戰績失敗：', e.message); }
  return out;
}
async function record(mode, a, b, result){                             // 記錄一局；成功回傳 {a:{w,l,d,pts,delta}, b:{...}}，失敗回傳 null
  for(let i = 0; i < 3; i++){
    try{
      const r = await fetch(URL_ + '/rest/v1/rpc/record_chess_result', {method:'POST', headers:hdr(SERVICE), body:JSON.stringify({p_mode:mode, p_a:a, p_b:b, p_result:result}), signal:AbortSignal.timeout(8000)});
      if(!r.ok){ const e = new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 300)); e.fatal = r.status < 500 && r.status !== 429; throw e; }
      return await r.json();
    }catch(e){ console.warn('[戰績] 記錄結果失敗（第 ' + (i+1) + ' 次）：', e.message); if(e.fatal) return null; await new Promise(res => setTimeout(res, 800 * (i+1))); }
  }
  return null;
}
module.exports = {enabled, verify, load, record, zero, WIN, LOSS};
