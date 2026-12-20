"use strict";
/* ============================ MAÇ ============================ */
class Match{
  constructor(mapIdx,settings,roster,isAttract){
    this.mapIdx=U.clamp(mapIdx|0,0,MAPS.length-1);this.map=MAPS[this.mapIdx];this.settings=settings;this.isAttract=!!isAttract;
    this.tiles=this.map.tiles;this.solids=this.tiles.filter(t=>t.solid);
    const mainFloor=!this.map.pit?this.solids.find(t=>t.w>=WW*0.8):null;
    this.groundY=mainFloor?mainFloor.y:null;
    this.fx=new FXSys();this.events=[];this.players=[];this.bullets=[];this.pickups=[];this.barrels=[];
    this.round=1;this.phase='countdown';this.phaseT=3.2;this.roundTime=settings.roundTime||0;this.freeT=0;
    this.sudden=false;this.winner=null;this.matchWinner=null;this.spawnT=1.5;this.pkId=1;this.localId=null;
    this._ks='';this._rs='';this._snapN=0;
    roster.forEach(r=>this.addPlayer(r));this.resetRound();}
  static fromView(view,settings,roster,localId){
    const m=new Match(view.mapIdx,settings,roster,false);
    m.localId=localId;m.round=view.round||1;
    m.phase=(view.phase==='matchend')?'roundend':(view.phase||'playing');
    m.phaseT=Math.max(1,view.phaseT||2);m.roundTime=view.roundTime||0;m.sudden=!!view.sudden;
    m.winner=view.winner||null;m.matchWinner=null;
    view.players.forEach(vp=>{const p=m.byId(vp.id);if(!p)return;
      p.x=U.clamp(U.num(vp.x),PW/2,WW-PW/2);p.y=U.num(vp.y);
      p.vx=U.num(vp.vx);p.vy=U.num(vp.vy);p.hp=U.num(vp.hp);p.alive=!!vp.alive;
      p.weapon=(vp.weapon&&WEAPONS[vp.weapon])?vp.weapon:null;p.ammo=p.weapon?U.num(vp.ammo):0;
      p.kills=U.num(vp.kills);p.deaths=U.num(vp.deaths);p.score=U.num(vp.score);p.dmg=U.num(vp.dmg);
      p.facing=vp.facing>=0?1:-1;p.aim=Number.isFinite(vp.aim)?vp.aim:0;p.invT=0.4;
      if(m.groundY!==null&&p.y>m.groundY)p.y=m.groundY;
      else if(!m.map.pit&&p.y>WH-4)p.y=m.floorAt(p.x);
      if(p.y<-180)p.y=-180;
      p.safeX=p.x;p.safeY=p.y;
      if(p.alive)m.resolveSolids(p,true);});
    m.pickups=(view.pickups||[]).map(k=>({id:k.id,x:U.num(k.x),y:U.num(k.y),vx:0,vy:0,kind:k.kind,w:k.w,ammo:U.num(k.ammo),life:24,bob:0}));
    m.pkId=m.pickups.reduce((a,k)=>Math.max(a,k.id+1),1);
    (view.barrels||[]).forEach(b=>{const mb=m.barrels[b.id];if(mb){mb.hp=b.hp;mb.alive=!!b.alive;if(!mb.alive)mb.fuse=-1;}});
    m.events.length=0;return m;}
  addPlayer(r){const p={id:r.id,name:r.name,color:r.color,ci:r.ci,skin:SKINS[(r.ci||0)%SKINS.length],bot:!!r.bot,dc:false,
    x:100,y:700,safeX:100,safeY:700,vx:0,vy:0,hp:100,alive:true,facing:1,aim:0,onGround:false,onOneWay:false,weapon:null,ammo:0,rtt:0,
    fireCd:0,punchCd:0,punchT:0,rollCd:0,rollT:0,invT:0,hurtT:0,dropT:0,coyote:0,jbuf:0,regrabT:0,
    boomAt:0,boomSum:0,kills:0,deaths:0,dmg:0,score:0,inputAt:0,
    input:{mx:0,fire:false,jump:false,punch:false,pick:false,roll:false,down:false,aim:0,ax:0,ay:0,aimMode:'auto'},
    ai:{t:0,target:null,goal:null,fireT:0,strafe:1,jumpT:0,turnT:0},pending:false};
    this.players.push(p);return p;}
  byId(id){return this.players.find(p=>p.id===id);}
  resetRound(){
    const sp=this.map.spawns.slice();
    for(let i=sp.length-1;i>0;i--){const j=U.ri(0,i),t=sp[i];sp[i]=sp[j];sp[j]=t;}
    this.players.forEach((p,i)=>{const s=sp[i%sp.length];
      p.x=U.clamp(s[0]+U.rand(-12,12),PW/2+4,WW-PW/2-4);p.y=s[1];p.safeX=p.x;p.safeY=p.y;
      p.vx=0;p.vy=0;p.hp=100;p.alive=true;p.pending=false;
      p.onGround=true;p.onOneWay=this.tiles.some(t=>!t.solid&&Math.abs(t.y-s[1])<4&&p.x>=t.x&&p.x<=t.x+t.w);
      p.coyote=0;p.jbuf=0;
      p.weapon=null;p.ammo=0;p.fireCd=0;p.punchCd=0;p.punchT=0;p.rollT=0;p.rollCd=0;p.invT=0.6;
      p.hurtT=0;p.dropT=0;p.regrabT=0;p.boomSum=0;p.boomAt=0;
      p.facing=p.x<WW/2?1:-1;p.aim=p.facing>0?0:Math.PI;
      this.resolveSolids(p,true);});
    this.bullets.length=0;this.pickups.length=0;
    this.barrels=this.settings.barrels?this.map.barrels.map((b,i)=>({id:i,x:b[0],y:b[1],hp:34,alive:true,fuse:0})):[];
    this.roundTime=this.settings.roundTime||0;this.freeT=0;this.sudden=false;this.spawnT=1.2;
    for(let i=0;i<3;i++)this.spawnPickup();
    this.phase='countdown';this.phaseT=3.2;this.winner=null;this.events.push({t:'round',n:this.round});}
  floorAt(x){
    let best=null;
    for(const t of this.solids){
      if(x+PW/2>t.x&&x-PW/2<t.x+t.w){
        if(best===null||t.y<best)best=t.y;}}
    if(best!==null)return best;
    const wide=this.solids.find(t=>t.w>=WW*0.8);
    return wide?wide.y:820;}
  resolveSolids(p,preferUp){
    /* True minimum-penetration AABB depenetration — NEVER teleports player sideways off a ground floor */
    for(let iter=0;iter<3;iter++){
      let moved=false;
      for(const t of this.solids){
        if(p.x+PW/2<=t.x||p.x-PW/2>=t.x+t.w||p.y<=t.y||p.y-PH>=t.y+t.h)continue;
        const penTop=p.y-t.y;
        const penBot=(t.y+t.h)-(p.y-PH);
        const penL=(p.x+PW/2)-t.x;
        const penR=(t.x+t.w)-(p.x-PW/2);
        const minX=Math.min(penL,penR);
        /* Full-width main floors & shallow top overlaps ALWAYS push UP cleanly (never down beneath the arena) */
        if((t.w>=WW*0.8&&p.y>t.y)||(t.w>=240&&penTop<=Math.max(48,t.h*0.6))||(preferUp&&penTop<=minX+20)){
          p.y=t.y;if(p.vy>0)p.vy=0;p.onGround=true;p.onOneWay=false;moved=true;continue;}
        const minPen=Math.min(penTop,penBot,penL,penR);
        if(minPen===penTop){
          p.y=t.y;if(p.vy>0)p.vy=0;p.onGround=true;p.onOneWay=false;
        }else if(minPen===penBot){
          p.y=t.y+t.h+PH;if(p.vy<0)p.vy=0;
        }else if(minPen===penL){
          p.x=t.x-PW/2;if(p.vx>0)p.vx=0;
        }else{
          p.x=t.x+t.w+PW/2;if(p.vx<0)p.vx=0;}
        moved=true;}
      if(!moved)break;}
    /* If sandwiched between stacked solid tiles (e.g. METRO deck on ground), snap cleanly onto top floor */
    for(const t of this.solids){
      if(p.x+PW/2>t.x&&p.x-PW/2<t.x+t.w&&p.y>t.y+1&&p.y-PH<t.y+t.h-1){
        p.y=this.floorAt(p.x);if(p.vy>0)p.vy=0;p.onGround=true;p.onOneWay=false;break;}}}
  spawnPickup(){
    if(this.pickups.length>=7)return;
    const free=this.map.wspawn.filter(s=>!this.pickups.some(k=>Math.abs(k.x-s[0])<40&&Math.abs(k.y-s[1])<40));
    if(!free.length)return;
    const s=U.pick(free),health=Math.random()<0.17,wk=U.pick(DROP_WEIGHTS);
    this.pickups.push({id:this.pkId++,x:s[0],y:s[1]-18,vx:0,vy:0,kind:health?'health':'weapon',
      w:wk,ammo:health?0:WEAPONS[wk].ammo,life:34,bob:U.rand(0,6)});
    this.events.push({t:'spawn',x:s[0],y:s[1]-18,c:health?'#9dff3c':WEAPONS[wk].c});}
  setInput(id,inp){const p=this.byId(id);if(p&&inp){p.input=inp;p.inputAt=performance.now();}}
  los(x1,y1,x2,y2){const d=Math.hypot(x2-x1,y2-y1),n=Math.max(2,Math.ceil(d/24));
    for(let i=1;i<n;i++){const x=U.lerp(x1,x2,i/n),y=U.lerp(y1,y2,i/n);
      for(const t of this.solids){if(x>t.x&&x<t.x+t.w&&y>t.y&&y<t.y+t.h)return false;}}
    return true;}
  muzzlePos(x,y,ang,len){
    const steps=8;let lx=x,ly=y;
    for(let i=1;i<=steps;i++){
      const nx=x+Math.cos(ang)*(len*i/steps),ny=y+Math.sin(ang)*(len*i/steps);
      let blocked=false;
      for(const t of this.solids){if(nx>t.x&&nx<t.x+t.w&&ny>t.y&&ny<t.y+t.h){blocked=true;break;}}
      if(blocked)return{x:lx,y:ly,blocked:true};
      lx=nx;ly=ny;}
    return{x:lx,y:ly,blocked:false};}
  step(dt){
    if(!Number.isFinite(dt)||dt<=0)return;
    if(this.phase==='countdown'){
      const b=Math.ceil(this.phaseT);this.phaseT-=dt;const a=Math.ceil(this.phaseT);
      if(a!==b&&a>0)this.events.push({t:'tick'});
      if(this.phaseT<=0){this.phase='playing';this.events.push({t:'go'});}
    }else if(this.phase==='playing'){
      if(this.roundTime>0){this.roundTime-=dt;
        if(this.roundTime<=0&&!this.sudden){this.sudden=true;this.roundTime=0;this.events.push({t:'sudden'});}}
      else{this.freeT+=dt;
        if(this.freeT>120&&!this.sudden){this.sudden=true;this.events.push({t:'sudden'});}}
      this.spawnT-=dt;
      if(this.spawnT<=0){const rate={slow:11,normal:7,fast:4}[this.settings.rate]||7;
        this.spawnT=rate*U.rand(0.75,1.25);this.spawnPickup();}
    }else if(this.phase==='roundend'){this.phaseT-=dt;if(this.phaseT<=0)this.nextRound();}
    const active=this.phase==='playing',now=performance.now();
    for(const p of this.players){
      if(!p.alive)continue;
      p.fireCd-=dt;p.punchCd-=dt;p.rollCd-=dt;p.invT-=dt;p.hurtT-=dt;p.dropT-=dt;p.punchT-=dt;p.regrabT-=dt;
      if(p.rollT>0)p.rollT-=dt;
      if(p.bot)this.botThink(p,dt,active);
      else if(p.id!==this.localId&&now-p.inputAt>600){
        const i=p.input;i.mx=0;i.fire=false;i.jump=false;i.punch=false;i.pick=false;i.roll=false;i.down=false;}
      if(!active||p.pending){
        p.vx=U.approach(p.vx,0,1800*dt);
        p.input.jump=false;p.input.punch=false;p.input.pick=false;p.input.roll=false;
      }else{
        this.control(p,p.input,dt);
        p.input.jump=false;p.input.punch=false;p.input.pick=false;p.input.roll=false;}
      this.physics(p,dt);
      if(this.sudden&&active){p.hp-=7*dt;if(p.hp<=0)this.kill(p,null,'sudden');}
      if(this.map.pit&&p.y>WH+180)this.kill(p,null,'pit');}
    this.stepBullets(dt);this.stepPickups(dt);this.stepBarrels(dt);
    if(active){const alive=this.players.filter(p=>p.alive&&!p.pending);
      if(this.players.length>1&&alive.length<=1)this.endRound(alive[0]||null);}}
  control(p,inp,dt){
    const rolling=p.rollT>0;
    const mx=Number.isFinite(inp.mx)?U.clamp(inp.mx,-1,1):0;
    if(!rolling){
      const acc=p.onGround?3400:2150;
      const dec=p.onGround?2900:820;
      if(mx!==0)p.vx=U.approach(p.vx,mx*MOVE,acc*dt);
      else p.vx=U.approach(p.vx,0,dec*dt);}
    if(inp.roll&&p.rollCd<=0&&p.onGround){
      p.rollT=ROLLD;p.rollCd=0.95;p.invT=0.24;
      const dir=mx!==0?Math.sign(mx):p.facing;
      p.facing=dir;p.vx=dir*ROLLV;
      this.events.push({t:'roll',x:p.x,y:p.y,c:p.color});}
    if(inp.jump)p.jbuf=0.15;else p.jbuf-=dt;
    if(p.onGround)p.coyote=0.13;else p.coyote-=dt;
    const canCancelRoll=!rolling||p.rollT<0.14;
    if(p.jbuf>0&&p.coyote>0&&canCancelRoll){
      const onSolidHere=this.solids.some(t=>p.x+PW/2>t.x&&p.x-PW/2<t.x+t.w&&Math.abs(p.y-t.y)<=4);
      const dropHitsSolid=this.solids.some(t=>p.x+PW/2>t.x&&p.x-PW/2<t.x+t.w&&p.y+4>t.y&&p.y+4-PH<t.y+t.h);
      if(inp.down&&p.onOneWay&&!onSolidHere&&!dropHitsSolid){
        p.dropT=0.24;p.coyote=0;p.jbuf=0;p.onGround=false;p.onOneWay=false;p.y+=4;
      }else{
        p.rollT=0;p.vy=-JUMPV;p.onGround=false;p.onOneWay=false;p.coyote=0;p.jbuf=0;
        if(mx!==0&&Math.abs(p.vx)<Math.abs(mx*MOVE*0.78))p.vx=mx*MOVE*0.86;
        this.events.push({t:'jump',x:p.x,y:p.y});}}
    if(inp.aimMode==='mouse'&&Number.isFinite(inp.ax)&&Number.isFinite(inp.ay)&&(inp.ax||inp.ay))
      p.aim=Math.atan2(inp.ay-(p.y-AIM_Y),inp.ax-p.x);
    else if(inp.aimMode==='stick'&&Number.isFinite(inp.aim))
      p.aim=inp.aim;
    else{let best=null,bd=600;
      for(const o of this.players){if(o===p||!o.alive)continue;
        const d=Math.hypot(o.x-p.x,o.y-p.y);
        if(d<bd&&this.los(p.x,p.y-AIM_Y,o.x,o.y-AIM_Y)){bd=d;best=o;}}
      p.aim=best?U.ang(p.x,p.y-AIM_Y,best.x,best.y-28):(p.facing>0?0:Math.PI);}
    if(!Number.isFinite(p.aim))p.aim=p.facing>0?0:Math.PI;
    if(Math.abs(Math.cos(p.aim))>0.15)p.facing=Math.cos(p.aim)>0?1:-1;
    else if(mx!==0)p.facing=mx>0?1:-1;
    if(inp.punch&&p.punchCd<=0)this.punch(p);
    if(inp.fire&&p.regrabT<=0){
      if(p.weapon&&p.ammo>0){if(p.fireCd<=0)this.shoot(p);}
      else if(p.weapon&&p.ammo<=0){if(p.fireCd<=0){p.fireCd=0.3;this.events.push({t:'empty',x:p.x,y:p.y});}}
      else if(p.punchCd<=0)this.punch(p);}
    if(inp.pick)this.pickAction(p);}
  physics(p,dt){
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(p.vx)||!Number.isFinite(p.vy)){
      p.x=Number.isFinite(p.safeX)?p.safeX:WW/2;p.y=Number.isFinite(p.safeY)?p.safeY:600;
      p.vx=0;p.vy=0;}
    const g=p.vy>0?FALL_GRAV:GRAV;
    p.vy+=g*dt;if(p.vy>1550)p.vy=1550;
    if(p.vy<-1200)p.vy=-1200;
    const prevX=p.x,prevY=p.y,prevVy=p.vy;
    /* Horizontal pass — only resolve side collisions when player approached from outside the tile */
    p.x+=p.vx*dt;
    for(const t of this.solids){
      if(p.x+PW/2<=t.x||p.x-PW/2>=t.x+t.w)continue;
      if(p.y<=t.y+2||p.y-PH>=t.y+t.h-2)continue;
      const fromLeft=prevX+PW/2<=t.x+2;
      const fromRight=prevX-PW/2>=t.x+t.w-2;
      if(!fromLeft&&!fromRight)continue;
      /* Ledge forgiveness: running-jump clipping just below top edge snaps cleanly onto platform */
      if(p.y-t.y<=12&&p.vy>=-160&&p.vx!==0){p.y=t.y;p.vy=0;continue;}
      if(fromLeft){p.x=t.x-PW/2;if(p.vx>0)p.vx=0;}
      else if(fromRight){p.x=t.x+t.w+PW/2;if(p.vx<0)p.vx=0;}}
    p.x=U.clamp(p.x,PW/2,WW-PW/2);
    /* Vertical pass */
    p.y+=p.vy*dt;
    const wasAir=!p.onGround;let onSolid=false;p.onGround=false;p.onOneWay=false;
    for(const t of this.tiles){
      if(t.solid){
        if(p.x+PW/2<=t.x||p.x-PW/2>=t.x+t.w)continue;
        if(p.vy>=0&&prevY<=t.y+8&&p.y>=t.y){
          p.y=t.y;p.vy=0;p.onGround=true;onSolid=true;p.onOneWay=false;}
        else if(p.vy<0&&prevY-PH>=t.y+t.h-8&&p.y-PH<=t.y+t.h){
          p.y=t.y+t.h+PH;p.vy=0;}
      }else{
        if(p.x+PW/2-3<=t.x||p.x-PW/2+3>=t.x+t.w)continue;
        if(p.vy>=0&&prevY<=t.y+8&&p.y>=t.y&&p.dropT<=0&&!onSolid){
          p.y=t.y;p.vy=0;p.onGround=true;p.onOneWay=true;}}}
    /* Guaranteed safe depenetration: resolves any remaining overlap cleanly without side-teleport */
    this.resolveSolids(p,false);
    p.x=U.clamp(p.x,PW/2,WW-PW/2);
    /* Sky ceiling cap so chain explosions can never launch players permanently off-screen */
    if(p.y<-180){p.y=-180;if(p.vy<0)p.vy=0;}
    /* Hard floor invariant: on non-pit maps (FABRİKA, METRO), player can NEVER exist below the main floor */
    if(this.groundY!==null&&p.y>this.groundY){
      p.y=this.groundY;if(p.vy>0)p.vy=0;p.onGround=true;p.onOneWay=false;}
    else if(!this.map.pit&&p.y>WH-4){
      p.y=this.floorAt(p.x);p.vy=0;p.onGround=true;p.onOneWay=false;}
    if(p.onGround&&Number.isFinite(p.x)&&Number.isFinite(p.y)){p.safeX=p.x;p.safeY=p.y;}
    if(p.onGround&&wasAir&&prevVy>180)this.events.push({t:'land',x:p.x,y:p.y});}
  shoot(p){
    const w=WEAPONS[p.weapon];if(!w)return;
    p.fireCd=w.rof;p.ammo--;
    const sx=p.x,sy=p.y-AIM_Y;
    const muz=this.muzzlePos(sx,sy,p.aim,24);
    const ox=muz.x,oy=muz.y;
    if(muz.blocked){
      if(w.rocket){this.explode(ox,oy,118,58,p,'#ff5a3c');}
      else{this.events.push({t:'spark',x:ox,y:oy,c:w.c});}
    }else{
      for(let i=0;i<w.pel;i++){const a=p.aim+U.rand(-w.spread,w.spread);
        this.bullets.push({x:ox,y:oy,vx:Math.cos(a)*w.spd,vy:Math.sin(a)*w.spd,dmg:w.dmg,own:p.id,
          life:w.life||1.3,type:w.rocket?'rocket':'bullet',c:w.c,ci:p.ci});}}
    const recScale=p.onGround?0.8:0.65;
    p.vx-=Math.cos(p.aim)*w.rec*recScale;
    if(!p.onGround)p.vy-=Math.sin(p.aim)*w.rec*0.32;
    this.events.push({t:'shot',x:ox,y:oy,a:p.aim,w:p.weapon,c:p.color,ci:p.ci});
    if(p.ammo<=0)this.events.push({t:'empty',x:p.x,y:p.y});}
  punch(p){
    p.punchCd=0.34;p.punchT=0.18;
    const px=p.x+p.facing*25,py=p.y-28;let hit=false;
    for(const o of this.players){
      if(o===p||!o.alive||o.invT>0)continue;
      if(Math.abs(o.x-px)<32&&Math.abs((o.y-26)-py)<36){
        hit=true;this.damage(o,12,p,U.ang(p.x,p.y,o.x,o.y),'punch');
        o.vx+=p.facing*300;o.vy=-220;o.regrabT=REGRAB;
        if(o.weapon&&Math.random()<DISARM_CHANCE){
          this.dropWeapon(o,p.facing*260,-260);this.events.push({t:'disarm',x:o.x,y:o.y-30});}}}
    for(const b of this.barrels){if(b.alive&&Math.abs(b.x-px)<34&&Math.abs(b.y-22-py)<40){hit=true;this.hitBarrel(b,14,p);}}
    this.events.push({t:'punch',x:px,y:py,hit:hit,c:p.color,f:p.facing});}
  dropWeapon(p,vx,vy){if(!p.weapon)return;
    this.pickups.push({id:this.pkId++,x:p.x,y:p.y-26,vx:vx||U.rand(-90,90),vy:vy||-220,kind:'weapon',
      w:p.weapon,ammo:p.ammo,life:26,bob:0});p.weapon=null;p.ammo=0;}
  pickAction(p){
    let best=null,bd=58;
    for(const k of this.pickups){if(k.kind==='weapon'&&k.ammo<=0)continue;
      const d=Math.hypot(k.x-p.x,k.y-(p.y-26));if(d<bd){bd=d;best=k;}}
    if(best){
      if(best.kind==='health'){p.hp=Math.min(100,p.hp+38);this.events.push({t:'heal',x:p.x,y:p.y-34});}
      else{if(p.weapon)this.dropWeapon(p,p.facing*200,-240);
        p.weapon=best.w;p.ammo=best.ammo;p.regrabT=REGRAB;
        this.events.push({t:'pick',x:p.x,y:p.y-34,c:WEAPONS[best.w].c,w:best.w});}
      this.pickups.splice(this.pickups.indexOf(best),1);
    }else if(p.weapon){this.dropWeapon(p,p.facing*430,-200);this.events.push({t:'throw',x:p.x,y:p.y-28});}}
  damage(o,amount,src,dir,kind){
    if(!o.alive||o.invT>0)return;
    let dmg=amount;if(!Number.isFinite(dmg)||dmg<=0)return;
    const now=performance.now();
    if(kind==='boom'){
      if(now-o.boomAt>BOOM_WINDOW){o.boomAt=now;o.boomSum=0;}
      const room=Math.max(0,BOOM_CAP-o.boomSum);
      dmg=Math.min(dmg,room);o.boomSum+=dmg;
      if(dmg<=0.5)return;}
    o.hp-=dmg;o.hurtT=0.18;
    if(src&&src!==o)src.dmg+=Math.min(dmg,o.hp+dmg);
    this.events.push({t:'hit',x:o.x,y:o.y-28,d:Math.round(dmg),c:o.color,dir:dir,kind:kind});
    if(o.hp<=0)this.kill(o,src,kind);}
  kill(o,src,kind){
    if(!o.alive)return;
    o.alive=false;o.hp=0;o.deaths++;
    const kb=src?U.ang(src.x,src.y,o.x,o.y):U.rand(-3,-0.2);
    if(kind!=='pit')this.dropWeapon(o,Math.cos(kb)*180,-300);
    else{o.weapon=null;o.ammo=0;}
    if(src&&src!==o)src.kills++;
    this.events.push({t:'kill',k:src?src.id:null,kn:src?src.name:null,kc:src?src.color:'#ff3b30',
      v:o.id,vn:o.name,vc:o.color,x:o.x,y:o.y-26,kind:kind,kb:kb});}
  hitBarrel(b,dmg,src){if(!b.alive)return;b.hp-=dmg;if(b.hp<=0){b.alive=false;b.fuse=0.15;b.src=src;}}
  explode(x,y,radius,dmg,src,col){
    if(!Number.isFinite(x)||!Number.isFinite(y))return;
    this.events.push({t:'boom',x:x,y:y,r:radius,c:col||'#ff7a18'});
    for(const o of this.players){if(!o.alive)continue;
      const d=Math.hypot(o.x-x,(o.y-26)-y);
      if(d<radius){const f=1-d/radius,a=U.ang(x,y,o.x,o.y-26);
        this.damage(o,dmg*f,src,a,'boom');o.vx+=Math.cos(a)*430*f;o.vy+=Math.sin(a)*380*f-160*f;}}
    for(const b of this.barrels){if(b.alive&&Math.hypot(b.x-x,b.y-22-y)<radius*1.05)this.hitBarrel(b,40,src);}}
  stepBullets(dt){
    for(let i=this.bullets.length-1;i>=0;i--){
      const b=this.bullets[i];b.life-=dt;
      if(b.life<=0||!Number.isFinite(b.x)||!Number.isFinite(b.y)){this.bullets.splice(i,1);continue;}
      const owner=this.byId(b.own);
      const pad=owner&&!owner.bot&&owner.id!==this.localId?U.clamp((owner.rtt/2)/1000*300,0,14):0;
      const sp=Math.hypot(b.vx,b.vy),steps=Math.max(1,Math.ceil(sp*dt/12));
      let dead=false,exploded=false;
      for(let s=0;s<steps&&!dead;s++){
        b.x+=b.vx*dt/steps;b.y+=b.vy*dt/steps;
        if(b.type==='rocket')b.vy+=260*dt/steps;
        if(b.x<-40||b.x>WW+40||b.y>WH+200||b.y<-260){dead=true;exploded=true;break;}
        for(const t of this.solids){if(b.x>t.x&&b.x<t.x+t.w&&b.y>t.y&&b.y<t.y+t.h){
          dead=true;this.events.push({t:'spark',x:b.x,y:b.y,c:b.c});break;}}
        if(dead)break;
        for(const p of this.players){
          if(!p.alive||p.id===b.own||p.invT>0)continue;
          if(b.x>p.x-PW/2-2-pad&&b.x<p.x+PW/2+2+pad&&b.y>p.y-HIT_H-2-pad&&b.y<p.y+2+pad){
            if(b.type==='rocket'){this.explode(b.x,b.y,118,58,owner,'#ff5a3c');exploded=true;}
            else{this.damage(p,b.dmg,owner,U.ang(b.x-b.vx,b.y-b.vy,b.x,b.y),'gun');p.vx+=Math.sign(b.vx)*72;}
            dead=true;break;}}
        if(dead)break;
        for(const br of this.barrels){
          if(!br.alive)continue;
          if(b.x>br.x-16&&b.x<br.x+16&&b.y>br.y-44&&b.y<br.y){
            if(b.type==='rocket'){this.explode(b.x,b.y,118,58,owner,'#ff5a3c');exploded=true;}
            else this.hitBarrel(br,b.dmg,owner);
            this.events.push({t:'spark',x:b.x,y:b.y,c:'#ffb020'});dead=true;break;}}}
      if(dead){if(b.type==='rocket'&&!exploded)this.explode(b.x,b.y,118,58,owner,'#ff5a3c');
        this.bullets.splice(i,1);}}}
  stepPickups(dt){
    for(let i=this.pickups.length-1;i>=0;i--){
      const k=this.pickups[i];k.life-=dt;k.bob+=dt;
      if(k.life<=0){this.pickups.splice(i,1);continue;}
      k.vy+=GRAV*0.7*dt;const prevX=k.x,prevY=k.y;k.x+=k.vx*dt;k.y+=k.vy*dt;
      k.vx*=Math.pow(0.96,dt*60);k.x=U.clamp(k.x,14,WW-14);
      for(const t of this.solids){
        if(k.x+8>t.x&&k.x-8<t.x+t.w&&k.y>t.y+4&&k.y-20<t.y+t.h){
          if(prevX+8<=t.x+2){k.x=t.x-8;k.vx*=-0.3;}
          else if(prevX-8>=t.x+t.w-2){k.x=t.x+t.w+8;k.vx*=-0.3;}
          else if(k.y-t.y<=28){k.y=t.y;k.vy=0;k.vx*=0.6;}}}
      for(const t of this.tiles){if(k.x<t.x-6||k.x>t.x+t.w+6)continue;
        if(k.vy>=0&&prevY<=t.y+6&&k.y>=t.y){k.y=t.y;k.vy=0;k.vx*=0.6;}}
      if(k.y>WH+200)this.pickups.splice(i,1);}}
  stepBarrels(dt){for(const b of this.barrels){if(!b.alive&&b.fuse>0){b.fuse-=dt;
    if(b.fuse<=0){b.fuse=-1;this.explode(b.x,b.y-22,140,62,b.src,'#ffb020');}}}}
  endRound(winner){this.phase='roundend';this.phaseT=4;this.winner=winner?winner.id:null;
    if(winner){winner.score++;this.events.push({t:'roundwin',id:winner.id,n:winner.name,c:winner.color});}
    else this.events.push({t:'draw'});}
  nextRound(){const champ=this.players.find(p=>p.score>=this.settings.wins);
    if(champ){this.phase='matchend';this.matchWinner=champ.id;this.events.push({t:'matchend'});}
    else{this.round++;this.resetRound();}}
  botThink(p,dt,active){
    const D=BOTDIFF[this.settings.botLevel]||BOTDIFF.normal,inp=p.input;
    inp.jump=false;inp.punch=false;inp.pick=false;inp.roll=false;inp.down=false;
    if(!active){inp.mx=0;inp.fire=false;return;}
    p.ai.t-=dt;p.ai.fireT-=dt;p.ai.jumpT-=dt;if(p.ai.turnT>0)p.ai.turnT-=dt;
    const needsGun=!p.weapon||p.ammo<=0;
    if(p.ai.t<=0){
      p.ai.t=0.2+Math.random()*0.18;
      let en=null,ed=1e9;
      for(const o of this.players){if(o===p||!o.alive)continue;
        const d=Math.hypot(o.x-p.x,o.y-p.y);if(d<ed){ed=d;en=o;}}
      p.ai.target=en;
      let pk=null,pd=1e9;
      for(const k of this.pickups){
        if(k.kind==='weapon'&&k.ammo<=0)continue;
        if(k.kind==='health'&&p.hp>62)continue;
        const d=Math.hypot(k.x-p.x,k.y-p.y);if(d<pd){pd=d;pk=k;}}
      p.ai.goal=(needsGun&&pk)?pk:(p.hp<40&&pk&&pk.kind==='health'&&pd<320?pk:(en||pk));
      if(Math.random()<0.3)p.ai.strafe=Math.random()<0.5?-1:1;}
    const goal=p.ai.goal,en=p.ai.target;
    if(!goal){inp.mx=0;inp.fire=false;return;}
    const dx=goal.x-p.x,dy=goal.y-p.y,dist=Math.hypot(dx,dy),isPick=(goal.kind!==undefined);
    const w=p.weapon&&p.ammo>0?WEAPONS[p.weapon]:null,want=w?w.range*0.72:34;
    let mx=0;
    if(isPick)mx=Math.abs(dx)>14?Math.sign(dx):0;
    else{if(dist>want*1.15)mx=Math.sign(dx);
      else if(dist<want*0.55)mx=-Math.sign(dx);
      else mx=p.ai.strafe*(Math.random()<0.6?1:0);
      if(Math.abs(dx)<12)mx=0;}
    if(p.ai.turnT>0)mx=p.ai.strafe;
    if(this.map.pit&&mx!==0&&p.onGround){
      const gx=p.x+mx*62;let ground=false;
      for(const t of this.tiles){if(gx>t.x&&gx<t.x+t.w&&t.y>=p.y-120&&t.y<p.y+210){ground=true;break;}}
      if(!ground){
        if(p.ai.jumpT<=0&&dx*mx>0){inp.jump=true;p.ai.jumpT=0.45;}
        else if(p.ai.turnT<=0){mx=-mx;p.ai.strafe=mx;p.ai.turnT=0.45;}}}
    inp.mx=mx;
    if(p.onGround&&p.ai.jumpT<=0){
      let jump=false;
      if(dy<-44&&Math.abs(dx)<340)jump=true;
      const aheadX=p.x+Math.sign(mx||p.facing)*36;
      for(const t of this.solids){if(aheadX>t.x-8&&aheadX<t.x+t.w+8&&p.y>t.y+6&&p.y-PH<t.y+t.h)jump=true;}
      if(en&&Math.random()<0.012*D.aggr)jump=true;
      if(jump){inp.jump=true;p.ai.jumpT=0.42;}}
    if(isPick){
      if(dist<50&&(!p.weapon||p.ammo<=0||goal.kind==='health'))inp.pick=true;
      inp.fire=false;inp.aimMode='auto';
      if(en)p.aim=U.ang(p.x,p.y-AIM_Y,en.x,en.y-28);return;}
    if(en){
      const ex=en.x,ey=en.y-28,err=(Math.random()-0.5)*D.err*(1+(dist/700)),lead=w?dist/w.spd:0;
      inp.aimMode='stick';inp.aim=U.ang(p.x,p.y-AIM_Y,ex+en.vx*lead,ey+en.vy*lead*0.5)+err;
      const clear=this.los(p.x,p.y-AIM_Y,ex,ey);
      if(p.weapon&&p.ammo>0){
        if(clear&&dist<w.range*1.5&&p.ai.fireT<=0){inp.fire=true;
          if(Math.random()<0.25)p.ai.fireT=D.react*U.rand(0.4,1.2);}else inp.fire=false;
      }else if(!p.weapon){inp.fire=false;if(dist<46&&p.punchCd<=0&&Math.random()<0.5)inp.punch=true;}
      else{inp.fire=false;inp.pick=true;}
      if(dist<300&&en.input&&en.input.fire&&Math.random()<0.02*D.aggr&&p.rollCd<=0)inp.roll=true;
    }else{inp.fire=false;inp.aimMode='auto';}}
  snapshot(force){
    this._snapN++;
    const full=force||(this._snapN%15===0);
    const out={t:'s',v:1,ph:this.phase,pt:+this.phaseT.toFixed(2),rt:+this.roundTime.toFixed(1),rn:this.round,
      sd:this.sudden?1:0,wn:this.winner,mw:this.matchWinner,hi:this.localId,
      p:this.players.map(p=>{
        const px=Number.isFinite(p.x)?p.x:(Number.isFinite(p.safeX)?p.safeX:WW/2);
        const py=Number.isFinite(p.y)?p.y:(Number.isFinite(p.safeY)?p.safeY:600);
        const pa=Number.isFinite(p.aim)?p.aim:0;
        return{i:p.id,x:Math.round(px),y:Math.round(py),vx:Math.round(U.num(p.vx)),vy:Math.round(U.num(p.vy)),
          hp:Math.max(0,Math.round(U.num(p.hp))),a:+pa.toFixed(3),f:p.facing,al:p.alive?1:0,
          w:p.weapon?WKEYS.indexOf(p.weapon):-1,am:p.ammo,rl:+Math.max(0,p.rollT).toFixed(2),
          hu:+Math.max(0,p.hurtT).toFixed(2),pu:+Math.max(0,p.punchT).toFixed(2),og:p.onGround?1:0,
          k:p.kills,d:p.deaths,sc:p.score,dm:Math.round(p.dmg)};}),
      b:this.bullets.map(b=>[Math.round(b.x),Math.round(b.y),Math.round(b.vx),Math.round(b.vy),b.type==='rocket'?1:0,b.ci,b.c||''])};
    const ks=this.pickups.map(k=>k.id+':'+Math.round(k.x)+':'+Math.round(k.y)+':'+k.ammo).join('|');
    const rs=this.barrels.map(b=>Math.round(b.hp)+(b.alive?1:0)).join('');
    if(full||ks!==this._ks){this._ks=ks;
      out.k=this.pickups.map(k=>({i:k.id,x:Math.round(k.x),y:Math.round(k.y),kd:k.kind==='health'?1:0,w:WKEYS.indexOf(k.w),am:k.ammo}));}
    if(full||rs!==this._rs){this._rs=rs;out.r=this.barrels.map(b=>[b.id,Math.round(b.hp),b.alive?1:0]);}
    return out;}
  rosterMeta(){return this.players.map(p=>({id:p.id,name:p.name,color:p.color,ci:p.ci,bot:p.bot,host:p.id===this.localId}));}
}
