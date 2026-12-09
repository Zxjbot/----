import {toHans, toEn} from './i18n-data.js';

// ===== 語言（繁體中文／簡體中文／English）與字體大小 =====
// 以 MutationObserver 監看頁面文字：不論是靜態 HTML 或之後由 JS 產生的文字（選單、結算、倒數…）都會自動依目前語言轉換。
const LANGS = ['zh-Hant','zh-Hans','en'], CJK = /[\u3400-\u9fff]/, SKIP = '[data-notr],script,style,textarea';
const textOrig = new WeakMap(), attrOrig = new WeakMap(), ATTRS = ['placeholder','aria-label'];
let lang = localStorage.getItem('mi_lang'); if(!LANGS.includes(lang)) lang = 'zh-Hant';
const conv = s => lang === 'zh-Hans' ? toHans(s) : lang === 'en' ? toEn(s) : s;

function procText(n){
  if(!n.parentElement || n.parentElement.closest(SKIP)) return;
  const e = textOrig.get(n), src = (e && n.data === e.out) ? e.src : n.data;
  if(!CJK.test(src)){ textOrig.delete(n); return; }
  const out = conv(src); textOrig.set(n,{src,out}); if(n.data !== out) n.data = out;
}
function procAttrs(el){
  if(el.closest(SKIP)) return;
  for(const a of ATTRS){ if(!el.hasAttribute(a)) continue;
    let rec = attrOrig.get(el); if(!rec) attrOrig.set(el, rec = {});
    const cur = el.getAttribute(a), e = rec[a], src = (e && cur === e.out) ? e.src : cur;
    if(!CJK.test(src)){ delete rec[a]; continue; }
    const out = conv(src); rec[a] = {src,out}; if(cur !== out) el.setAttribute(a,out); }
}
function walk(root){
  if(root.nodeType === 3){ procText(root); return; }
  if(root.nodeType !== 1) return;
  if(root.matches?.('[placeholder],[aria-label]')) procAttrs(root);
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; while((n = tw.nextNode())) procText(n);
  root.querySelectorAll?.('[placeholder],[aria-label]').forEach(procAttrs);
}
const obs = new MutationObserver(recs => {
  if(lang === 'zh-Hant') return;
  for(const r of recs){
    if(r.type === 'characterData') procText(r.target);
    else if(r.type === 'attributes') procAttrs(r.target);
    else r.addedNodes.forEach(walk);
  }
});
const TITLE_SRC = document.title || '音樂互動站';
function apply(){
  document.documentElement.lang = lang;
  walk(document.body); document.title = conv(TITLE_SRC);
  document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
}
export function setLang(l){ lang = l; localStorage.setItem('mi_lang', l); apply(); }

// ---------- 字體大小（CSS 變數 --fs 會乘進所有文字大小）----------
const fs = document.getElementById('fsRange'), fsVal = document.getElementById('fsVal');
function setFs(v){ document.documentElement.style.setProperty('--fs', v/100); fsVal.textContent = v+'%'; localStorage.setItem('mi_fs', v); }
let fsv = +localStorage.getItem('mi_fs') || 100; fs.value = fsv; setFs(fsv);
fs.addEventListener('input', () => setFs(+fs.value));

// ---------- 設定面板 ----------
const panel = document.getElementById('settings'), btn = document.getElementById('setBtn');
btn.addEventListener('click', () => { panel.hidden = !panel.hidden; });
document.addEventListener('pointerdown', e => { if(!panel.hidden && !e.target.closest('#settings,#setBtn')) panel.hidden = true; });
window.addEventListener('keydown', e => { if(e.key === 'Escape') panel.hidden = true; });
panel.addEventListener('click', e => { const b = e.target.closest('[data-lang]'); if(b) setLang(b.dataset.lang); });

obs.observe(document.body, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:ATTRS});
apply();
