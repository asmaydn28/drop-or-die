"use strict";
/* ============================ EFEKT ============================ */
class FXSys{
  constructor(){this.p=[];this.t=[];this.rings=[];this.corpses=[];this.shake=0;this.flash=0;}
  add(o){const cap=COARSE||App.settings.fx==='low'?150:420;
    if(this.p.length>cap)this.p.splice(0,this.p.length-cap+20);this.p.push(o);}
  burst(x,y,n,col,spd,life,type,grav){const q=App.settings.fx==='high'?n:Math.ceil(n*0.4);
    for(let i=0;i<q;i++){const a=U.rand(0,Math.PI*2),s=U.rand(spd*0.3,spd);
      this.add({x:x,y:y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:U.rand(life*0.5,life),max:life,c:col,
        r:U.rand(1.4,3.4),type:type||'spark',g:grav===undefined?900:grav,drag:0.94});}}
  smoke(x,y,n,col){const q=App.settings.fx==='high'?n:Math.ceil(n*0.35);
    for(let i=0;i<q;i++)this.add({x:x+U.rand(-6,6),y:y+U.rand(-6,6),vx:U.rand(-40,40),vy:U.rand(-70,-20),
      life:U.rand(0.45,1.0),max:1.0,c:col||'#6b7280',r:U.rand(5,12),type:'smoke',g:-30,drag:0.96});}
  text(x,y,txt,col,size){const cap=COARSE?18:36;if(this.t.length>cap)this.t.shift();this.t.push({x:x,y:y,vy:-58,life:0.85,txt:txt,c:col,s:size||16});}
  ring(x,y,max,col,life){const cap=COARSE?14:36;if(this.rings.length>cap)this.rings.shift();this.rings.push({x:x,y:y,r:6,max:max,life:life||0.42,ml:life||0.42,c:col});}
  corpse(p,vx,vy){const cap=COARSE?5:10;if(this.corpses.length>cap)this.corpses.shift();
    this.corpses.push({x:p.x,y:p.y-22,vx:vx,vy:vy,rot:0,vr:U.rand(-7,7),c:p.color,skin:p.skin,life:7,ground:false});}
  update(dt,tiles){
    for(let i=this.p.length-1;i>=0;i--){const a=this.p[i];a.life-=dt;
      if(a.life<=0){this.p.splice(i,1);continue;}
      a.vy+=a.g*dt;a.vx*=Math.pow(a.drag,dt*60);a.vy*=Math.pow(a.drag,dt*60);a.x+=a.vx*dt;a.y+=a.vy*dt;
      if(a.type==='smoke')a.r+=dt*14;}
    for(let i=this.t.length-1;i>=0;i--){const a=this.t[i];a.life-=dt;a.y+=a.vy*dt;a.vy+=90*dt;if(a.life<=0)this.t.splice(i,1);}
    for(let i=this.rings.length-1;i>=0;i--){const a=this.rings[i];a.life-=dt;a.r=U.lerp(a.r,a.max,1-Math.pow(0.001,dt));
      if(a.life<=0)this.rings.splice(i,1);}
    for(let i=this.corpses.length-1;i>=0;i--){const c=this.corpses[i];c.life-=dt;
      if(c.life<=0){this.corpses.splice(i,1);continue;}
      if(!c.ground){c.vy+=1900*dt;c.x+=c.vx*dt;c.y+=c.vy*dt;c.rot+=c.vr*dt;
        for(const t of tiles){if(c.x>t.x&&c.x<t.x+t.w&&c.y>t.y&&c.y<t.y+26&&c.vy>0){
          c.y=t.y;c.ground=true;c.vr=0;c.rot=Math.PI/2*(c.vx>0?1:-1);break;}}
        if(c.y>WH+220)c.life=0;}}
    this.shake=Math.max(0,this.shake-dt*2.6);this.flash=Math.max(0,this.flash-dt*3.2);}
  draw(ctx){
    ctx.save();
    for(const c of this.corpses){const al=U.clamp(c.life/2,0,1);
      ctx.save();ctx.globalAlpha=al*0.9;ctx.translate(c.x,c.y);ctx.rotate(c.rot);
      ctx.fillStyle='#20262f';ctx.fillRect(-11,-9,22,18);ctx.fillStyle=c.c;ctx.fillRect(-9,-7,16,14);
      ctx.fillStyle=c.skin;ctx.beginPath();ctx.arc(12,0,6.5,0,7);ctx.fill();ctx.restore();}
    ctx.globalCompositeOperation='lighter';
    for(const a of this.p){const k=U.clamp(a.life/a.max,0,1);if(a.type==='smoke')continue;
      ctx.globalAlpha=k*(a.type==='flash'?1:0.9);ctx.fillStyle=a.c;
      ctx.beginPath();ctx.arc(a.x,a.y,a.r*(a.type==='flash'?k*2.4:k),0,7);ctx.fill();}
    for(const r of this.rings){const k=U.clamp(r.life/r.ml,0,1);
      ctx.globalAlpha=k*0.8;ctx.strokeStyle=r.c;ctx.lineWidth=3+k*7;ctx.beginPath();ctx.arc(r.x,r.y,r.r,0,7);ctx.stroke();}
    ctx.globalCompositeOperation='source-over';
    for(const a of this.p){if(a.type!=='smoke')continue;const k=U.clamp(a.life/a.max,0,1);
      ctx.globalAlpha=k*0.24;ctx.fillStyle=a.c;ctx.beginPath();ctx.arc(a.x,a.y,a.r,0,7);ctx.fill();}
    ctx.globalAlpha=1;ctx.font='700 17px "Chakra Petch",sans-serif';ctx.textAlign='center';
    for(const t of this.t){const k=U.clamp(t.life/0.85,0,1);ctx.globalAlpha=k;
      ctx.fillStyle='#05070c';ctx.fillText(t.txt,t.x+1.5,t.y+1.5);ctx.fillStyle=t.c;ctx.fillText(t.txt,t.x,t.y);}
    ctx.globalAlpha=1;ctx.restore();}
}
