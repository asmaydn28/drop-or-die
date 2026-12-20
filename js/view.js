"use strict";
/* ============================ İSTEMCİ GÖRÜNÜMÜ ============================ */
class ClientView{
  constructor(mapIdx,settings,roster){
    this.mapIdx=U.clamp(mapIdx|0,0,MAPS.length-1);this.map=MAPS[this.mapIdx];this.settings=settings;this.tiles=this.map.tiles;
    this.fx=new FXSys();this.events=[];this.snaps=[];this.bullets=[];this.pickups=[];this.lastK=[];this.lastR=[];
    this.barrels=this.map.barrels.map((b,i)=>({id:i,x:b[0],y:b[1],hp:34,alive:true}));
    this.phase='countdown';this.phaseT=3;this.roundTime=settings.roundTime;this.round=1;this.sudden=false;
    this.winner=null;this.matchWinner=null;this.players=[];this.lastRecv=performance.now();this.syncRoster(roster);}
  byId(id){return this.players.find(p=>p.id===id);}
  syncRoster(roster){
    const r=safeRoster(roster);if(!r.length)return;
    r.forEach(x=>{let p=this.byId(x.id);
      if(!p){p={id:x.id,name:x.name,color:x.color,ci:x.ci,skin:SKINS[x.ci%SKINS.length],bot:x.bot,
        x:WW/2,y:700,vx:0,vy:0,hp:100,aim:0,facing:1,alive:false,weapon:null,ammo:0,rollT:0,hurtT:0,punchT:0,
        onGround:true,kills:0,deaths:0,score:0,dmg:0,input:{fire:false}};this.players.push(p);}
      else{p.name=x.name;p.color=x.color;p.ci=x.ci;p.bot=x.bot;p.skin=SKINS[x.ci%SKINS.length];}});
    this.players=this.players.filter(p=>r.some(x=>x.id===p.id));}
  push(s){
    if(!s||!Array.isArray(s.p))return;
    if(s.v!==1)return;
    s._recv=performance.now();this.lastRecv=s._recv;
    this.snaps.push(s);if(this.snaps.length>16)this.snaps.shift();
    if(Array.isArray(s.e))for(const ev of s.e)this.events.push(ev);
    if(Array.isArray(s.k))this.lastK=s.k;
    if(Array.isArray(s.r))this.lastR=s.r;
    this.phase=s.ph;this.phaseT=U.num(s.pt);this.roundTime=U.num(s.rt);this.round=U.clamp(s.rn|0,1,99);
    this.sudden=!!s.sd;this.winner=s.wn;this.matchWinner=s.mw;
    if(App._stall)App.hideStall();}
  bracket(t,allowExtra){
    const s=this.snaps;let a=s[0],b=s[s.length-1];
    for(let i=0;i<s.length-1;i++){if(s[i]._recv<=t&&s[i+1]._recv>=t){a=s[i];b=s[i+1];break;}}
    if(s.length>1&&t>s[s.length-1]._recv)a=s[s.length-2];
    const span=Math.max(1,b._recv-a._recv);
    return{a:a,b:b,al:U.clamp((t-a._recv)/span,0,1),extra:allowExtra?U.clamp((t-b._recv)/1000,0,0.06):0};}
  sample(){
    if(!this.snaps.length)return;
    const now=performance.now();
    const remote=this.bracket(now-100,false),local=this.bracket(now-45,true);
    const latest=this.snaps[this.snaps.length-1];
    for(const pb of latest.p){
      const p=this.byId(pb.i);if(!p)continue;
      const isMe=pb.i===App.myId,k=isMe?local:remote;
      const cur=k.b.p.find(z=>z.i===pb.i)||pb;
      const prev=k.a.p.find(z=>z.i===pb.i);
      let t=k.extra;if(isMe&&!cur.og)t=Math.min(t,0.03);
      const bx=prev&&Math.abs(prev.x-cur.x)<400?U.lerp(prev.x,cur.x,k.al):cur.x;
      const by=prev&&Math.abs(prev.y-cur.y)<400?U.lerp(prev.y,cur.y,k.al):cur.y;
      p.x=bx+cur.vx*t;p.y=by+cur.vy*t+0.5*GRAV*t*t;
      p.vx=cur.vx;p.vy=cur.vy;p.hp=cur.hp;p.aim=cur.a;p.facing=cur.f;p.alive=!!cur.al;
      p.weapon=cur.w>=0?WKEYS[cur.w]:null;p.ammo=cur.am;p.rollT=cur.rl;p.hurtT=cur.hu;p.punchT=cur.pu;
      p.onGround=!!cur.og;p.kills=cur.k;p.deaths=cur.d;p.score=cur.sc;p.dmg=cur.dm;}
    const b=remote.b,ex=remote.extra;
    this.bullets=(b.b||[]).map(z=>{const ci=Math.abs(z[5]|0)%6;
      return{x:z[0]+z[2]*ex,y:z[1]+z[3]*ex,vx:z[2],vy:z[3],
        type:z[4]?'rocket':'bullet',c:(z[6]&&HEX.test(z[6]))?z[6]:PCOLORS[ci].c,ci:ci};});
    this.pickups=this.lastK.map(z=>({id:z.i,x:z.x,y:z.y,kind:z.kd?'health':'weapon',
      w:WKEYS[z.w>=0?z.w:0],ammo:z.am,life:9,bob:now/500}));
    this.lastR.forEach(z=>{const br=this.barrels[z[0]];if(br){br.hp=z[1];br.alive=!!z[2];}});}
}
