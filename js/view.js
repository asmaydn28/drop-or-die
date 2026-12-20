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
    this.players=this.players.filter(p=>r.some(x=>x.id===p.id)||p.id===App.myId);}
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
    const ping=(typeof Net!=='undefined'&&Number.isFinite(Net.ping))?Net.ping:0;
    const remoteDelay=U.clamp(95+ping*0.45,95,220);
    const localDelay=U.clamp(45+ping*0.25,45,130);
    const remote=this.bracket(now-remoteDelay,false),local=this.bracket(now-localDelay,true);
    const latest=this.snaps[this.snaps.length-1];
    for(const pb of latest.p){
      const p=this.byId(pb.i);if(!p)continue;
      const isMe=pb.i===App.myId,k=isMe?local:remote;
      const cur=k.b.p.find(z=>z.i===pb.i)||pb;
      const prev=k.a.p.find(z=>z.i===pb.i);
      const cx=(typeof cur.x==='number'&&Number.isFinite(cur.x))?cur.x:p.x;
      const cy=(typeof cur.y==='number'&&Number.isFinite(cur.y))?cur.y:p.y;
      const cvx=U.num(cur.vx),cvy=U.num(cur.vy);
      let t=k.extra;if(isMe&&!cur.og)t=Math.min(t,0.03);
      const pvx=(prev&&typeof prev.x==='number'&&Number.isFinite(prev.x))?prev.x:cx;
      const pvy=(prev&&typeof prev.y==='number'&&Number.isFinite(prev.y))?prev.y:cy;
      const bx=prev&&Math.abs(pvx-cx)<400?U.lerp(pvx,cx,k.al):cx;
      const by=prev&&Math.abs(pvy-cy)<400?U.lerp(pvy,cy,k.al):cy;
      const gx=cur.og?0:(0.5*GRAV*t*t);
      p.x=U.clamp(bx+cvx*t,PW/2,WW-PW/2);
      p.y=by+cvy*t+gx;
      if(!this.map.pit){
        let maxG=WH-70;for(const s of this.tiles){if(s.solid&&s.w>=WW*0.8){maxG=s.y;break;}}
        if(p.y>maxG)p.y=maxG;}
      if(p.y<-180)p.y=-180;
      p.vx=cvx;p.vy=cvy;p.hp=U.num(cur.hp);p.aim=U.num(cur.a);p.facing=cur.f>=0?1:-1;p.alive=!!cur.al;
      p.weapon=(typeof cur.w==='number'&&cur.w>=0&&cur.w<WKEYS.length)?WKEYS[cur.w]:null;p.ammo=p.weapon?U.num(cur.am):0;p.rollT=U.num(cur.rl);p.hurtT=U.num(cur.hu);p.punchT=U.num(cur.pu);
      p.onGround=!!cur.og;p.kills=U.num(cur.k);p.deaths=U.num(cur.d);p.score=U.num(cur.sc);p.dmg=U.num(cur.dm);}
    const b=remote.b,ex=remote.extra;
    this.bullets=(b.b||[]).map(z=>{const ci=Math.abs(z[5]|0)%6;
      return{x:U.num(z[0])+U.num(z[2])*ex,y:U.num(z[1])+U.num(z[3])*ex,vx:U.num(z[2]),vy:U.num(z[3]),
        type:z[4]?'rocket':'bullet',c:(z[6]&&HEX.test(z[6]))?z[6]:PCOLORS[ci].c,ci:ci};});
    this.pickups=this.lastK.map(z=>({id:z.i,x:U.num(z.x),y:U.num(z.y),kind:z.kd?'health':'weapon',
      w:(typeof z.w==='number'&&z.w>=0&&z.w<WKEYS.length)?WKEYS[z.w]:WKEYS[0],ammo:U.num(z.am),life:9,bob:now/500}));
    this.lastR.forEach(z=>{const br=this.barrels[z[0]];if(br){br.hp=U.num(z[1]);br.alive=!!z[2];}});}
}
