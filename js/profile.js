import {AVATARS} from './avatars.js';
import * as cloud from './cloud.js';

// ===== 個人資料：頭像 + 暱稱（最多 9 字），存在 localStorage，頭像顯示在右上角 =====
// TODO(PHASE2): 登入後把 {nick, avatar} 同步到 Firebase / Supabase 的使用者資料表
const KEY = 'mi_user', MAX = 9, $ = id => document.getElementById(id);
const modal = $('profile'), grid = $('pGrid'), big = $('pBig'), nickEl = $('pNick'), cnt = $('pCnt'), err = $('pErr');
const okBtn = $('pOk'), rndBtn = $('pRandom'), closeBtn = $('pClose'), title = $('pTitle'), meBtn = $('meBtn');
const clip = s => Array.from(String(s)).slice(0,MAX).join('');           // 以「字」計算（表情符號也算一個字）
function load(){
  try{ const u = JSON.parse(localStorage.getItem(KEY)); if(u && typeof u.nick === 'string' && AVATARS.includes(u.avatar)) return {nick:clip(u.nick.trim()), avatar:u.avatar}; }catch{}
  return null;
}
let user = load(), sel = 0, rolling = false, editing = false;
export const getProfile = () => user;

AVATARS.forEach((src,i) => {                                             // 頭像選擇格
  const b = document.createElement('button'); b.type = 'button'; b.className = 'av'; b.setAttribute('role','option');
  const im = document.createElement('img'); im.src = src; im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; b.append(im);
  b.addEventListener('click', () => { if(!rolling) select(i); }); grid.append(b);
});
function select(i, rollMode=false){
  sel = i; big.src = AVATARS[i];
  [...grid.children].forEach((b,k) => { b.classList.toggle('on', k === i && !rollMode); b.classList.toggle('roll', k === i && rollMode); b.setAttribute('aria-selected', k === i); });
  if(!rollMode) grid.children[i].scrollIntoView({block:'nearest'});
}
function roll(){                                                         // 隨機頭像：輪盤式跳動後，由系統從資料夾圖片中抽出一張
  if(rolling) return; rolling = true; rndBtn.disabled = true;
  const final = Math.floor(Math.random()*AVATARS.length); let n = 0;
  const timer = setInterval(() => { n++; const last = n >= 10; select(last ? final : Math.floor(Math.random()*AVATARS.length), !last);
    if(last){ clearInterval(timer); rolling = false; rndBtn.disabled = false; } }, 70);
}
rndBtn.addEventListener('click', roll);

function syncNick(){ const v = clip(nickEl.value); if(v !== nickEl.value) nickEl.value = v; cnt.textContent = Array.from(v).length+'/'+MAX; err.textContent = ''; }
nickEl.addEventListener('input', e => { if(!e.isComposing) syncNick(); });   // 輸入法組字中不截斷
nickEl.addEventListener('compositionend', syncNick);
nickEl.addEventListener('keydown', e => { if(e.key === 'Enter' && !e.isComposing) save(); });
okBtn.addEventListener('click', save);

function applyHeader(){
  if(!user){ meBtn.hidden = true; return; }
  meBtn.hidden = false; meBtn.querySelector('img').src = user.avatar; meBtn.querySelector('.meName').textContent = user.nick;
}
let saving = false;
async function save(){
  if(saving) return;
  const nick = clip(nickEl.value.trim());
  if(!nick){ err.textContent = '請輸入暱稱（最多 9 字）'; nickEl.focus(); return; }
  const avatar = AVATARS[sel]; saving = true; okBtn.disabled = true;
  try{
    if(cloud.cloudEnabled){                                              // 有啟用雲端：先到資料庫確認暱稱沒有被別人用走
      const r = await cloud.saveProfile(nick, avatar);
      if(r.error === 'taken'){ err.textContent = '這個暱稱已被使用，請換一個'; nickEl.focus(); return; }
      if(r.error) console.warn('[雲端] 暫時無法儲存，先存在這台裝置：', r.error);   // 連不上雲端時不卡住玩家，之後開啟網站會自動重試
    }
    user = {nick, avatar}; localStorage.setItem(KEY, JSON.stringify(user));
    applyHeader(); close(); window.dispatchEvent(new CustomEvent('profile:change', {detail:user}));
  } finally { saving = false; okBtn.disabled = false; }
}
function open(edit, notice){
  editing = edit; modal.hidden = false;
  title.textContent = edit ? '編輯個人資料' : '建立你的資料'; okBtn.textContent = edit ? '儲存' : '開始'; closeBtn.hidden = !edit;
  select(user ? Math.max(0,AVATARS.indexOf(user.avatar)) : Math.floor(Math.random()*AVATARS.length));
  nickEl.value = user ? user.nick : ''; syncNick(); if(notice) err.textContent = notice; setTimeout(() => nickEl.focus(), 50);
}
function close(){ modal.hidden = true; if(document.activeElement) document.activeElement.blur(); }
meBtn.addEventListener('click', () => open(true));
closeBtn.addEventListener('click', close);
modal.addEventListener('pointerdown', e => { if(e.target === modal && editing && user) close(); });
window.addEventListener('keydown', e => { if(e.key === 'Escape' && !modal.hidden && editing && user) close(); });

applyHeader();
if(!user) open(false);                                                   // 第一次進站：先選頭像、輸入暱稱

// 啟動時與雲端同步：以雲端的玩家資料為準；雲端還沒有就把本機的資料登記上去（暱稱被別人用走時，要求換一個）
(async () => {
  if(!cloud.cloudEnabled || !(await cloud.ready())) return;
  const remote = await cloud.fetchProfile();
  if(remote && AVATARS.includes(remote.avatar)){
    if(!user || user.nick !== remote.nick || user.avatar !== remote.avatar){
      user = {nick:remote.nick, avatar:remote.avatar}; localStorage.setItem(KEY, JSON.stringify(user)); applyHeader();
      window.dispatchEvent(new CustomEvent('profile:change', {detail:user}));
    }
    if(!modal.hidden && !editing) close();                              // 雲端已經有你的資料，不需要再問一次
  } else if(user){
    const r = await cloud.saveProfile(user.nick, user.avatar);
    if(r.error === 'taken') open(false, '這個暱稱已被別人使用，請換一個暱稱後再繼續');
  }
})();
