import './i18n.js';
import './profile.js';
import {getCtx} from './audio.js';
import {home} from './home.js';
import {piano} from './piano.js';
import {tree} from './tree.js';

const modes = {home, piano, tree};
let cur = null;
function go(m, arg){
  if(cur) modes[cur].leave();
  cur = m;
  document.querySelectorAll('.mode').forEach(s => s.classList.toggle('on', s.id === m));
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  modes[m].enter(arg);
}
document.getElementById('nav').addEventListener('click', e => { const b = e.target.closest('button'); if(b) go(b.dataset.mode); });
document.getElementById('home').addEventListener('click', e => { const c = e.target.closest('[data-go]'); if(c) go(c.dataset.go, c.dataset.arg); });

const modal = document.getElementById('modal');
const toggle = v => modal.hidden = !v;
document.getElementById('help').onclick = () => {
  toggle(true);
  modal.querySelectorAll('section').forEach(s => s.classList.toggle('hl', s.dataset.for === cur));   // 標示並捲到目前頁面的說明
  const sec = modal.querySelector(`section[data-for="${cur}"]`); if(sec) sec.scrollIntoView({block:'start'});
};
document.getElementById('modalClose').onclick = () => toggle(false);
modal.addEventListener('pointerdown', e => { if(e.target === modal) toggle(false); });
window.addEventListener('keydown', e => { if(e.key === 'Escape') toggle(false); });

document.addEventListener('touchmove', e => { if(!e.target.closest('.panel,.box,.wrap,.pbox,input')) e.preventDefault(); }, {passive:false});
['gesturestart','dblclick'].forEach(ev => document.addEventListener(ev, e => e.preventDefault()));
window.addEventListener('pointerdown', () => getCtx(), {once:true});
window.addEventListener('keydown', () => getCtx(), {once:true});
window.addEventListener('resize', () => cur && modes[cur].resize());

go('home');
