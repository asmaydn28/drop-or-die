"use strict";
/* ============================ DOĞRULAYICILAR ============================ */
const HEX=/^#[0-9a-fA-F]{6}$/;
function safeColor(c){return HEX.test(c)?c:'#ffb020';}
function safeName(n){const s=String(n==null?'':n).replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,14);return s||'Oyuncu';}
function safeSettings(s){s=s||{};return{
  wins:U.clamp(Math.round(U.num(s.wins))||3,1,5),
  roundTime:[0,60,90,120].indexOf(Math.round(U.num(s.roundTime)))>=0?Math.round(U.num(s.roundTime)):90,
  maxPlayers:U.clamp(Math.round(U.num(s.maxPlayers))||6,2,6),
  botCount:U.clamp(Math.round(U.num(s.botCount)),0,5),
  botLevel:['easy','normal','hard'].indexOf(s.botLevel)>=0?s.botLevel:'normal',
  rate:['slow','normal','fast'].indexOf(s.rate)>=0?s.rate:'normal',
  barrels:s.barrels!==false,shake:s.shake!==false,
  fx:s.fx==='low'?'low':'high',
  map:U.clamp(Math.round(U.num(s.map)),0,2)};}
function safeRoster(r){
  if(!Array.isArray(r))return[];
  return r.slice(0,8).map(x=>({id:String((x&&x.id)||'').slice(0,24),name:safeName(x&&x.name),
    color:safeColor(x&&x.color),ci:U.clamp(Math.round(U.num(x&&x.ci)),0,5),
    bot:!!(x&&x.bot),host:!!(x&&x.host),ready:!!(x&&x.ready)})).filter(x=>x.id);}
function safeInput(i){
  if(!i||typeof i!=='object')return null;
  return{mx:U.clamp(U.num(i.mx),-1,1),fire:!!i.fire,down:!!i.down,
    jump:!!i.jump,punch:!!i.punch,pick:!!i.pick,roll:!!i.roll,
    aim:U.num(i.aim),ax:U.num(i.ax),ay:U.num(i.ay),
    aimMode:['mouse','stick','auto'].indexOf(i.aimMode)>=0?i.aimMode:'auto'};}
function allow(c,key,limit,win){
  const now=performance.now();c.__r=c.__r||{};
  const r=c.__r[key]||(c.__r[key]={n:0,t:now});
  if(now-r.t>win){r.n=0;r.t=now;}
  r.n++;return r.n<=limit;}
