"use strict";
/* ============================ SİLAHLAR / HARİTALAR ============================ */
const WEAPONS={
  pistol:{n:'TABANCA',dmg:13,rof:0.26,ammo:16,spd:1300,spread:0.025,pel:1,rec:60,c:'#ffb020',snd:'pistol',range:340},
  uzi:{n:'M. TABANCA',dmg:7,rof:0.085,ammo:44,spd:1400,spread:0.075,pel:1,rec:26,c:'#22e0ff',snd:'uzi',range:270},
  shotgun:{n:'POMPALI',dmg:9,rof:0.72,ammo:9,spd:1150,spread:0.17,pel:7,rec:210,c:'#ff2e88',snd:'shotgun',range:170},
  rifle:{n:'TÜFEK',dmg:20,rof:0.17,ammo:26,spd:1750,spread:0.022,pel:1,rec:80,c:'#9dff3c',snd:'rifle',range:430},
  rocket:{n:'ROKETATAR',dmg:52,rof:1.25,ammo:3,spd:720,spread:0.01,pel:1,rec:240,c:'#ff5a3c',snd:'rocket',range:400,rocket:true}};
const WKEYS=Object.keys(WEAPONS);
const DROP_WEIGHTS=['pistol','pistol','uzi','uzi','shotgun','shotgun','rifle','rocket'];
const WW=1600,WH=900;
function T(x,y,w,h,solid){return{x:x,y:y,w:w,h:h,solid:!!solid};}
const MAPS=[
  {name:'FABRİKA',pit:false,theme:{sky:['#2a1608','#0b0a12'],far:'#3a2113',mid:'#241a20',accent:'#ff7a18',glow:'#ffb020',fog:'rgba(255,122,24,.07)'},
   tiles:[T(0,820,1600,80,true),T(520,740,90,80,true),T(990,740,90,80,true),T(170,680,290,20,false),T(1140,680,290,20,false),
     T(640,570,320,20,false),T(300,440,230,18,false),T(1070,440,230,18,false),T(700,320,200,18,false)],
   spawns:[[110,820],[1490,820],[300,680],[1300,680],[800,570],[800,320]],
   wspawn:[[250,680],[1360,680],[800,570],[415,440],[1185,440],[800,320],[700,820],[1010,820]],
   barrels:[[620,820],[980,820],[1210,680]]},
  {name:'ÇATILAR',pit:true,theme:{sky:['#120a24','#05070f'],far:'#1a1233',mid:'#241436',accent:'#ff2e88',glow:'#22e0ff',fog:'rgba(34,224,255,.06)'},
   tiles:[T(0,660,360,340,true),T(430,740,300,260,true),T(810,620,270,380,true),T(1180,700,420,300,true),
     T(150,610,70,50,true),T(1250,650,60,50,true),T(350,500,210,18,false),T(900,430,230,18,false),T(1250,520,190,18,false),T(600,330,210,18,false)],
   spawns:[[90,660],[1500,700],[560,740],[940,620],[450,500],[700,330]],
   wspawn:[[260,660],[1400,700],[600,740],[950,620],[430,500],[1000,430],[700,330],[1330,520]],
   barrels:[[300,660],[1320,700],[880,620]]},
  {name:'METRO',pit:false,theme:{sky:['#071a1c','#05070f'],far:'#0d2429',mid:'#122a30',accent:'#9dff3c',glow:'#5b8cff',fog:'rgba(91,140,255,.07)'},
   tiles:[T(0,830,1600,70,true),T(600,700,400,130,true),T(250,720,44,110,true),T(1306,720,44,110,true),
     T(110,620,270,20,false),T(1220,620,270,20,false),T(430,490,230,18,false),T(940,490,230,18,false),T(690,360,220,18,false)],
   spawns:[[80,830],[1520,830],[240,620],[1360,620],[800,700],[800,360]],
   wspawn:[[200,620],[1400,620],[540,490],[1050,490],[800,360],[800,700],[430,830],[1150,830]],
   barrels:[[500,830],[1100,830]]}];
function decorFor(mi){let s=mi*9973+17;const rnd=()=>{s=(s*1103515245+12345)&0x7fffffff;return s/0x7fffffff;};
  const far=[],mid=[];
  for(let x=-200;x<2100;x+=rnd()*90+70)far.push({x:x,w:rnd()*90+60,h:rnd()*260+140});
  for(let x=-200;x<2100;x+=rnd()*140+120)mid.push({x:x,w:rnd()*130+90,h:rnd()*200+120,lit:rnd()>0.4});
  return{far:far,mid:mid};}
const DECOR=MAPS.map((m,i)=>decorFor(i));
const GRAV=2000,MOVE=272,JUMPV=830,ROLLV=520,ROLLD=0.30,PW=26,PH=46;
const BOTDIFF={easy:{err:0.22,react:0.44,aggr:0.6},normal:{err:0.11,react:0.26,aggr:0.85},hard:{err:0.05,react:0.13,aggr:1}};
const BOOM_CAP=70, BOOM_WINDOW=420, DISARM_CHANCE=0.6, REGRAB=0.15;
