"use strict";
/* ============================ SİLAHLAR / HARİTALAR ============================ */
const WEAPONS={
  pistol:{n:'TABANCA',dmg:14,rof:0.24,ammo:16,spd:1380,spread:0.022,pel:1,rec:48,c:'#ffb020',snd:'pistol',range:360,life:1.1},
  uzi:{n:'M. TABANCA',dmg:8,rof:0.08,ammo:44,spd:1460,spread:0.068,pel:1,rec:20,c:'#22e0ff',snd:'uzi',range:290,life:0.85},
  shotgun:{n:'POMPALI',dmg:9,rof:0.68,ammo:9,spd:1240,spread:0.155,pel:7,rec:170,c:'#ff2e88',snd:'shotgun',range:190,life:0.44},
  rifle:{n:'TÜFEK',dmg:21,rof:0.165,ammo:26,spd:1820,spread:0.018,pel:1,rec:62,c:'#9dff3c',snd:'rifle',range:460,life:1.35},
  rocket:{n:'ROKETATAR',dmg:54,rof:1.18,ammo:3,spd:780,spread:0.008,pel:1,rec:200,c:'#ff5a3c',snd:'rocket',range:420,life:2.2,rocket:true}};
const WKEYS=Object.keys(WEAPONS);
const DROP_WEIGHTS=['pistol','pistol','uzi','uzi','shotgun','shotgun','rifle','rocket'];
const WW=1600,WH=900;
function T(x,y,w,h,solid){return{x:x,y:y,w:w,h:h,solid:!!solid};}
const MAPS=[
  {name:'FABRİKA',pit:false,theme:{sky:['#2a1608','#0b0a12'],far:'#3a2113',mid:'#241a20',accent:'#ff7a18',glow:'#ffb020',fog:'rgba(255,122,24,.07)'},
   tiles:[T(0,820,1600,80,true),T(520,740,90,80,true),T(990,740,90,80,true),T(160,680,300,20,false),T(1140,680,300,20,false),
     T(610,580,380,20,false),T(280,450,250,18,false),T(1070,450,250,18,false),T(680,330,240,18,false)],
   spawns:[[110,820],[1490,820],[310,680],[1290,680],[800,580],[800,330]],
   wspawn:[[250,680],[1350,680],[800,580],[405,450],[1195,450],[800,330],[710,820],[890,820]],
   barrels:[[652,820],[948,820],[1230,680]]},
  {name:'ÇATILAR',pit:true,theme:{sky:['#120a24','#05070f'],far:'#1a1233',mid:'#241436',accent:'#ff2e88',glow:'#22e0ff',fog:'rgba(34,224,255,.06)'},
   tiles:[T(0,660,360,340,true),T(430,740,300,260,true),T(810,620,270,380,true),T(1180,700,420,300,true),
     T(150,610,70,50,true),T(1250,650,60,50,true),T(350,515,220,18,false),T(890,470,240,18,false),T(1240,545,210,18,false),T(600,360,230,18,false)],
   spawns:[[90,660],[1500,700],[560,740],[940,620],[460,515],[715,360]],
   wspawn:[[265,660],[1425,700],[600,740],[960,620],[440,515],[1010,470],[715,360],[1345,545]],
   barrels:[[305,660],[1375,700],[880,620]]},
  {name:'METRO',pit:false,theme:{sky:['#071a1c','#05070f'],far:'#0d2429',mid:'#122a30',accent:'#9dff3c',glow:'#5b8cff',fog:'rgba(91,140,255,.07)'},
   tiles:[T(0,830,1600,70,true),T(600,700,400,130,true),T(250,720,44,110,true),T(1306,720,44,110,true),
     T(110,620,270,20,false),T(1220,620,270,20,false),T(430,490,230,18,false),T(940,490,230,18,false),T(680,370,240,18,false)],
   spawns:[[80,830],[1520,830],[240,620],[1360,620],[800,700],[800,370]],
   wspawn:[[200,620],[1400,620],[545,490],[1055,490],[800,370],[800,700],[440,830],[1160,830]],
   barrels:[[500,830],[1100,830]]}];
function decorFor(mi){let s=mi*9973+17;const rnd=()=>{s=(s*1103515245+12345)&0x7fffffff;return s/0x7fffffff;};
  const far=[],mid=[];
  for(let x=-200;x<2100;x+=rnd()*90+70)far.push({x:x,w:rnd()*90+60,h:rnd()*260+140});
  for(let x=-200;x<2100;x+=rnd()*140+120)mid.push({x:x,w:rnd()*130+90,h:rnd()*200+120,lit:rnd()>0.4});
  return{far:far,mid:mid};}
const DECOR=MAPS.map((m,i)=>decorFor(i));
const GRAV=2000,FALL_GRAV=2280,MOVE=325,JUMPV=845,ROLLV=560,ROLLD=0.28,PW=26,PH=48,HIT_H=56,AIM_Y=32;
const BOTDIFF={easy:{err:0.22,react:0.44,aggr:0.6},normal:{err:0.11,react:0.26,aggr:0.85},hard:{err:0.05,react:0.13,aggr:1}};
const BOOM_CAP=70, BOOM_WINDOW=420, DISARM_CHANCE=0.6, REGRAB=0.14;
