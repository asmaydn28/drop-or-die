"use strict";
/* ============================ YARDIMCILAR ============================ */
const $=id=>document.getElementById(id);
const U={clamp:(v,a,b)=>v<a?a:(v>b?b:v),lerp:(a,b,t)=>a+(b-a)*t,rand:(a,b)=>a+Math.random()*(b-a),
  ri:(a,b)=>Math.floor(a+Math.random()*(b-a+1)),pick:a=>a[Math.floor(Math.random()*a.length)],
  approach:(v,t,d)=>v<t?Math.min(v+d,t):Math.max(v-d,t),uid:()=>Math.random().toString(36).slice(2,9),
  ang:(x1,y1,x2,y2)=>Math.atan2(y2-y1,x2-x1),num:v=>Number.isFinite(+v)?+v:0};
const STORE={get(k,d){try{const v=localStorage.getItem('dd_'+k);return v===null?d:JSON.parse(v);}catch(e){return d;}},
  set(k,v){try{localStorage.setItem('dd_'+k,JSON.stringify(v));}catch(e){}}};
function esc(s){return String(s).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));}
function toast(msg,type,ms){
  const box=$('toasts');if(!box)return;
  const el=document.createElement('div');el.className='toast '+(type||'');el.textContent=msg;
  box.appendChild(el);while(box.children.length>4)box.firstChild.remove();
  setTimeout(()=>{el.style.transition='opacity .4s,transform .4s';el.style.opacity='0';
    el.style.transform='translateY(-10px)';setTimeout(()=>el.remove(),420);},ms||3300);}
async function copyText(txt,btn){
  let ok=false;
  try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(txt);ok=true;}}catch(e){}
  if(!ok){try{const ta=document.createElement('textarea');ta.value=txt;ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);ta.select();ok=document.execCommand('copy');ta.remove();}catch(e){}}
  if(btn){const old=btn.textContent;btn.textContent=ok?'KOPYALANDI ✓':'OLMADI';btn.classList.toggle('ok',ok);
    setTimeout(()=>{btn.textContent=old;btn.classList.remove('ok');},1500);}
  else toast(ok?'Kopyalandı.':'Kopyalanamadı.','info');
  Sound.play('ui');return ok;}
const TOUCHY=(navigator.maxTouchPoints||0)>0;
const COARSE=(window.matchMedia&&window.matchMedia('(pointer: coarse)').matches)||(TOUCHY&&Math.min(innerWidth,innerHeight)<900);
const PCOLORS=[{n:'Kehribar',c:'#ffb020'},{n:'Camgöbeği',c:'#22e0ff'},{n:'Macenta',c:'#ff2e88'},
  {n:'Asit',c:'#9dff3c'},{n:'Kobalt',c:'#5b8cff'},{n:'Alev',c:'#ff5a3c'}];
const SKINS=['#f0c39a','#d99b6c','#a9714a','#7a4b2c','#f6d5b8','#c98a5e'];
const BOTNAMES=['Tetik','Kabus','Gölge','Kasap','Fırtına','Pusu','Barut','Yıldırım','Kıvılcım','Çelik','Zıpzıp','Nişancı','Demir','Şimşek'];
const NAMES_A=['Çılgın','Sessiz','Kara','Hızlı','Ateşli','Soğuk','Yorgun','Vahşi','Gizli','Kızgın'];
const NAMES_B=['Tetikçi','Yumruk','Kurt','Şahin','Panter','Hayalet','Bomba','Kaptan','Ninja','Cellat'];
