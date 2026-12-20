"use strict";
/* ============================ ÇİZİM ============================ */
const Render={
  anim:new Map(),
  draw(ctx,cw,ch,scene,view,dt,opt){
    const th=scene.map.theme;
    const sky=ctx.createLinearGradient(0,0,0,ch);sky.addColorStop(0,th.sky[0]);sky.addColorStop(1,th.sky[1]);
    ctx.fillStyle=sky;ctx.fillRect(0,0,cw,ch);
    const sc=view.scale,dec=DECOR[scene.mapIdx],horizon=ch*0.72;
    ctx.save();ctx.globalAlpha=0.55;ctx.fillStyle=th.far;
    for(const b of dec.far){const x=(b.x-view.x*0.18)*sc*0.5+cw*0.5-((WW*0.5-view.x*0.18)*sc*0.5);
      ctx.fillRect(x,horizon-b.h*sc*0.5,b.w*sc*0.5,b.h*sc*0.5+ch);}
    ctx.globalAlpha=0.85;ctx.fillStyle=th.mid;
    for(const b of dec.mid){
      const x=(b.x-view.x*0.42)*sc*0.72+cw*0.5-((WW*0.5-view.x*0.42)*sc*0.72),bh=b.h*sc*0.72,bw=b.w*sc*0.72;
      ctx.fillRect(x,horizon-bh+40,bw,bh+ch);
      if(b.lit&&App.settings.fx==='high'){ctx.fillStyle=th.glow;ctx.globalAlpha=0.14;
        for(let wy=horizon-bh+58;wy<horizon+20;wy+=26)for(let wx=x+8;wx<x+bw-10;wx+=20)if((wx+wy)%3<1.4)ctx.fillRect(wx,wy,7,10);
        ctx.globalAlpha=0.85;ctx.fillStyle=th.mid;}}
    ctx.restore();
    if(App.settings.fx==='high'){
      ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha=0.06;
      const g=ctx.createLinearGradient(0,0,cw*0.5,ch);g.addColorStop(0,th.glow);g.addColorStop(1,'transparent');
      ctx.fillStyle=g;
      ctx.beginPath();ctx.moveTo(cw*0.12,0);ctx.lineTo(cw*0.34,0);ctx.lineTo(cw*0.62,ch);ctx.lineTo(cw*0.30,ch);ctx.closePath();ctx.fill();
      ctx.beginPath();ctx.moveTo(cw*0.66,0);ctx.lineTo(cw*0.78,0);ctx.lineTo(cw*0.98,ch);ctx.lineTo(cw*0.80,ch);ctx.closePath();ctx.fill();
      ctx.restore();}
    ctx.save();
    let sx=0,sy=0;
    if(App.settings.shake&&scene.fx.shake>0){const s=scene.fx.shake;sx=U.rand(-1,1)*s*11;sy=U.rand(-1,1)*s*11;}
    ctx.translate(cw/2+sx,ch/2+sy);ctx.scale(sc,sc);ctx.translate(-view.x,-view.y);
    ctx.fillStyle=th.fog;ctx.fillRect(0,0,WW,WH+200);
    if(scene.map.pit){
      const pg=ctx.createLinearGradient(0,WH-30,0,WH+180);
      pg.addColorStop(0,'rgba(255,46,136,0)');pg.addColorStop(1,'rgba(255,46,136,0.28)');
      ctx.fillStyle=pg;ctx.fillRect(0,WH-30,WW,220);}
    this.tiles(ctx,scene.map,th);this.barrels(ctx,scene);this.pickups(ctx,scene);
    scene.fx.draw(ctx);this.players(ctx,scene,dt,opt);this.bullets(ctx,scene);
    if(opt.crosshair){const m=opt.crosshair;
      ctx.save();ctx.strokeStyle=opt.myColor||'#ffb020';ctx.lineWidth=2;ctx.globalAlpha=0.92;
      ctx.beginPath();ctx.arc(m.x,m.y,11,0,7);ctx.stroke();ctx.beginPath();
      ctx.moveTo(m.x-18,m.y);ctx.lineTo(m.x-6,m.y);ctx.moveTo(m.x+6,m.y);ctx.lineTo(m.x+18,m.y);
      ctx.moveTo(m.x,m.y-18);ctx.lineTo(m.x,m.y-6);ctx.moveTo(m.x,m.y+6);ctx.lineTo(m.x,m.y+18);ctx.stroke();ctx.restore();}
    ctx.restore();
    const vg=ctx.createRadialGradient(cw/2,ch/2,Math.min(cw,ch)*0.32,cw/2,ch/2,Math.max(cw,ch)*0.78);
    vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(2,4,8,.74)');ctx.fillStyle=vg;ctx.fillRect(0,0,cw,ch);
    if(scene.fx.flash>0){ctx.fillStyle='rgba(255,180,90,'+(scene.fx.flash*0.28)+')';ctx.fillRect(0,0,cw,ch);}
    const me=scene.byId?scene.byId(opt.myId):null;
    if(me&&me.alive&&me.hp<34){
      const a=(1-me.hp/34)*0.3*(0.6+0.4*Math.sin(performance.now()/220));
      const rg=ctx.createRadialGradient(cw/2,ch/2,Math.min(cw,ch)*0.28,cw/2,ch/2,Math.max(cw,ch)*0.7);
      rg.addColorStop(0,'rgba(255,0,0,0)');rg.addColorStop(1,'rgba(255,30,30,'+a+')');ctx.fillStyle=rg;ctx.fillRect(0,0,cw,ch);}},
  sightLine(ctx,scene,p){
    const w=WEAPONS[p.weapon];if(!w||p.ammo<=0)return;
    const ox=p.x,oy=p.y-AIM_Y,maxL=Math.min(w.range*0.95,380);
    const solids=scene.solids||scene.map.tiles.filter(t=>t.solid);
    let endX=ox+Math.cos(p.aim)*maxL,endY=oy+Math.sin(p.aim)*maxL;
    const steps=App.settings.fx==='high'?24:14;
    for(let i=1;i<=steps;i++){
      const d=maxL*i/steps,nx=ox+Math.cos(p.aim)*d,ny=oy+Math.sin(p.aim)*d;
      let hit=false;
      for(const t of solids){if(nx>t.x&&nx<t.x+t.w&&ny>t.y&&ny<t.y+t.h){hit=true;break;}}
      if(hit){endX=nx;endY=ny;break;}}
    const sx=ox+Math.cos(p.aim)*24,sy=oy+Math.sin(p.aim)*24;
    if(Math.hypot(endX-ox,endY-oy)<26)return;
    ctx.save();
    ctx.strokeStyle=w.c;ctx.globalAlpha=0.28;ctx.lineWidth=1.8;ctx.setLineDash([7,6]);
    ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(endX,endY);ctx.stroke();
    ctx.restore();},
  tiles(ctx,map,th){
    for(const t of map.tiles){
      if(t.solid){
        const g=ctx.createLinearGradient(0,t.y,0,t.y+t.h);
        g.addColorStop(0,'#2b3444');g.addColorStop(0.12,'#1b2331');g.addColorStop(1,'#0e131c');
        ctx.fillStyle=g;ctx.fillRect(t.x,t.y,t.w,t.h);
        ctx.fillStyle=th.accent;ctx.globalAlpha=0.88;ctx.fillRect(t.x,t.y,t.w,3.5);ctx.globalAlpha=1;
        if(App.settings.fx==='high'){
          ctx.strokeStyle='rgba(255,255,255,.05)';ctx.lineWidth=1;
          for(let x=t.x+18;x<t.x+t.w;x+=36){ctx.beginPath();ctx.moveTo(x,t.y+6);ctx.lineTo(x,t.y+t.h);ctx.stroke();}
          for(let y=t.y+24;y<t.y+t.h;y+=28){ctx.beginPath();ctx.moveTo(t.x,y);ctx.lineTo(t.x+t.w,y);ctx.stroke();}}
      }else{
        ctx.fillStyle='#141b26';ctx.fillRect(t.x,t.y+4,t.w,t.h-4);
        ctx.fillStyle='#2a3444';ctx.fillRect(t.x,t.y,t.w,5);
        ctx.save();ctx.beginPath();ctx.rect(t.x,t.y,t.w,4);ctx.clip();
        for(let x=t.x-14;x<t.x+t.w+14;x+=16){ctx.fillStyle=((x/16)|0)%2?th.glow:'#0d121b';
          ctx.beginPath();ctx.moveTo(x,t.y);ctx.lineTo(x+8,t.y);ctx.lineTo(x+16,t.y+4);ctx.lineTo(x+8,t.y+4);ctx.closePath();ctx.fill();}
        ctx.restore();
        ctx.fillStyle='rgba(0,0,0,.4)';ctx.fillRect(t.x+8,t.y+t.h,5,12);ctx.fillRect(t.x+t.w-13,t.y+t.h,5,12);}}
    ctx.strokeStyle='rgba(255,255,255,.08)';ctx.lineWidth=3;ctx.strokeRect(0,0,WW,WH);},
  barrels(ctx,scene){
    for(const b of scene.barrels){if(!b.alive)continue;
      const dmg=1-U.clamp(b.hp/34,0,1);
      ctx.save();ctx.translate(b.x,b.y);
      ctx.fillStyle='rgba(0,0,0,.35)';ctx.beginPath();ctx.ellipse(0,0,18,5,0,0,7);ctx.fill();
      const g=ctx.createLinearGradient(-15,0,15,0);
      g.addColorStop(0,'#7a1f14');g.addColorStop(0.4,'#c93a22');g.addColorStop(1,'#6d1a10');
      ctx.fillStyle=g;ctx.fillRect(-15,-44,30,44);
      ctx.fillStyle='#ffb020';ctx.fillRect(-15,-32,30,5);ctx.fillRect(-15,-16,30,5);
      ctx.fillStyle='#2a1208';ctx.fillRect(-15,-44,30,4);
      if(dmg>0.3){ctx.globalAlpha=0.4+0.4*Math.sin(performance.now()/90);ctx.fillStyle='#ff5a3c';
        ctx.fillRect(-15,-44,30,44);ctx.globalAlpha=1;}
      ctx.restore();}},
  pickups(ctx,scene){
    for(const k of scene.pickups){
      if(k.kind!=='health'&&!WEAPONS[k.w])continue;
      const bob=Math.sin((k.bob||0)*2.4)*3,col=k.kind==='health'?'#9dff3c':WEAPONS[k.w].c,dead=(k.kind==='weapon'&&k.ammo<=0);
      ctx.save();ctx.translate(k.x,k.y+bob);
      ctx.globalAlpha=dead?0.32:(k.life<5?(0.4+0.6*Math.abs(Math.sin(k.life*8))):1);
      if(!dead&&App.settings.fx==='high'&&!COARSE){ctx.save();ctx.globalCompositeOperation='lighter';
        const g=ctx.createRadialGradient(0,0,2,0,0,38);g.addColorStop(0,col+'99');g.addColorStop(1,'transparent');
        ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,38,0,7);ctx.fill();ctx.restore();}
      ctx.strokeStyle=col;ctx.lineWidth=2.2;ctx.globalAlpha*=0.95;
      ctx.beginPath();ctx.ellipse(0,14,18,5.5,0,0,7);ctx.stroke();
      if(k.kind==='health'){ctx.fillStyle='#0f1a10';ctx.fillRect(-13,-13,26,24);
        ctx.strokeStyle='#9dff3c';ctx.strokeRect(-13,-13,26,24);
        ctx.fillStyle='#9dff3c';ctx.fillRect(-3,-8,6,14);ctx.fillRect(-8,-3,16,6);}
      else{ctx.save();ctx.translate(-11,-2);this.gun(ctx,k.w,1.12);ctx.restore();}
      ctx.restore();}},
  gun(ctx,key,s){const w=WEAPONS[key];if(!w)return;ctx.save();ctx.scale(s,s);ctx.fillStyle='#39424f';
    if(key==='pistol'){ctx.fillRect(0,-3,15,5);ctx.fillRect(2,1,5,8);ctx.fillStyle=w.c;ctx.fillRect(11,-3,4,2);}
    else if(key==='uzi'){ctx.fillRect(0,-4,19,7);ctx.fillRect(4,2,5,10);ctx.fillRect(-5,-3,6,5);ctx.fillStyle=w.c;ctx.fillRect(15,-3,4,2);}
    else if(key==='shotgun'){ctx.fillRect(0,-3,28,5);ctx.fillRect(6,2,10,4);ctx.fillRect(-6,-2,7,6);ctx.fillStyle=w.c;ctx.fillRect(9,2,7,3);}
    else if(key==='rifle'){ctx.fillRect(0,-3,32,5);ctx.fillRect(8,2,5,10);ctx.fillRect(-7,-3,8,6);ctx.fillStyle=w.c;ctx.fillRect(10,-7,9,3);}
    else{ctx.fillRect(-4,-5,36,10);ctx.fillRect(6,4,6,9);ctx.fillStyle=w.c;
      ctx.beginPath();ctx.moveTo(32,-5);ctx.lineTo(40,0);ctx.lineTo(32,5);ctx.closePath();ctx.fill();}
    ctx.restore();},
  bullets(ctx,scene){
    ctx.save();ctx.globalCompositeOperation='lighter';
    for(const b of scene.bullets){
      if(b.type==='rocket'){ctx.fillStyle='#ff5a3c';ctx.beginPath();ctx.arc(b.x,b.y,5.5,0,7);ctx.fill();
        ctx.fillStyle='rgba(255,176,32,.55)';ctx.beginPath();ctx.arc(b.x-b.vx*0.014,b.y-b.vy*0.014,8.5,0,7);ctx.fill();}
      else{ctx.strokeStyle=b.c;ctx.lineWidth=2.6;ctx.globalAlpha=0.95;
        ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-b.vx*0.02,b.y-b.vy*0.02);ctx.stroke();
        ctx.fillStyle='#fff';ctx.globalAlpha=0.85;ctx.beginPath();ctx.arc(b.x,b.y,1.8,0,7);ctx.fill();}}
    ctx.restore();},
  players(ctx,scene,dt,opt){
    for(const p of scene.players){
      if(!p.alive||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;
      const isMe=p.id===opt.myId;
      if(isMe&&p.weapon&&p.rollT<=0&&Number.isFinite(p.aim))this.sightLine(ctx,scene,p);
      let a=this.anim.get(p.id);if(!a){a={t:0};this.anim.set(p.id,a);}
      const moving=Math.abs(p.vx)>24&&p.onGround;a.t+=dt*(moving?Math.abs(p.vx)/38:5);
      const x=p.x,y=p.y,f=p.facing;
      ctx.save();
      ctx.fillStyle='rgba(0,0,0,.38)';ctx.beginPath();ctx.ellipse(x,y+1,15,5,0,0,7);ctx.fill();
      if(App.settings.fx==='high'&&!COARSE){ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha=0.3;
        const gg=ctx.createRadialGradient(x,y-22,2,x,y-22,42);gg.addColorStop(0,p.color);gg.addColorStop(1,'transparent');
        ctx.fillStyle=gg;ctx.beginPath();ctx.arc(x,y-22,42,0,7);ctx.fill();ctx.restore();}
      ctx.translate(x,y);
      if(p.rollT>0){const k=1-p.rollT/ROLLD;ctx.translate(0,-20);ctx.rotate(f*k*Math.PI*2);ctx.translate(0,20);}
      const hurt=p.hurtT>0,body=hurt?'#ffffff':p.color,legA=moving?Math.sin(a.t)*0.7:(p.onGround?0:0.42);
      ctx.strokeStyle='#141a24';ctx.lineWidth=7;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(-2,-22);ctx.lineTo(-2+Math.sin(legA)*11,-1);ctx.stroke();
      ctx.beginPath();ctx.moveTo(2,-22);ctx.lineTo(2-Math.sin(legA)*11,-1);ctx.stroke();
      ctx.strokeStyle=hurt?'#fff':'#232c3a';ctx.lineWidth=5;
      ctx.beginPath();ctx.moveTo(-2,-22);ctx.lineTo(-2+Math.sin(legA)*11,-2);ctx.stroke();
      ctx.beginPath();ctx.moveTo(2,-22);ctx.lineTo(2-Math.sin(legA)*11,-2);ctx.stroke();
      ctx.fillStyle='#10151f';ctx.fillRect(-11,-43,22,23);
      ctx.fillStyle=body;ctx.fillRect(-9,-41,18,19);
      ctx.fillStyle='rgba(0,0,0,.25)';ctx.fillRect(f>0?-9:3,-41,6,19);
      ctx.fillStyle='#0d121b';ctx.fillRect(-9,-30,18,3);
      ctx.fillStyle=hurt?'#fff':p.skin;ctx.beginPath();ctx.arc(f*1.5,-49,9,0,7);ctx.fill();
      ctx.fillStyle='#10151f';ctx.beginPath();ctx.arc(f*1.5,-51.5,9,Math.PI,0);ctx.fill();
      ctx.fillStyle=body;ctx.fillRect(f*1.5-9,-51,18,3.6);
      ctx.fillStyle='#0b0f17';ctx.fillRect(f*4,-48,4,2.4);
      ctx.save();ctx.translate(0,-AIM_Y);
      if(p.punchT>0){const ext=1-p.punchT/0.18,reach=10+Math.sin(ext*Math.PI)*20;
        ctx.strokeStyle='#232c3a';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(f*reach,0);ctx.stroke();
        ctx.fillStyle=hurt?'#fff':p.skin;ctx.beginPath();ctx.arc(f*reach,0,5.5,0,7);ctx.fill();}
      else if(p.weapon){ctx.rotate(p.aim);if(Math.cos(p.aim)<0)ctx.scale(1,-1);
        ctx.strokeStyle='#232c3a';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(15,0);ctx.stroke();
        ctx.save();ctx.translate(14,-1);this.gun(ctx,p.weapon,1);ctx.restore();}
      else{ctx.strokeStyle='#232c3a';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(f*10,7);ctx.stroke();
        ctx.fillStyle=hurt?'#fff':p.skin;ctx.beginPath();ctx.arc(f*11,8,4.5,0,7);ctx.fill();}
      ctx.restore();
      if(p.invT>0&&p.rollT>0){ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(0,-24,24,0,7);ctx.stroke();}
      ctx.restore();
      ctx.save();ctx.translate(x,y-68);
      ctx.font='600 12px "Chakra Petch",sans-serif';ctx.textAlign='center';
      const label=p.name.length>12?p.name.slice(0,12)+'…':p.name,tw=ctx.measureText(label).width;
      ctx.fillStyle='rgba(6,9,14,.72)';ctx.fillRect(-tw/2-7,-12,tw+14,16);
      ctx.fillStyle=isMe?'#9dff3c':p.color;ctx.fillText(label,0,0);
      ctx.fillStyle='rgba(6,9,14,.8)';ctx.fillRect(-20,6,40,4.5);
      ctx.fillStyle=p.hp>55?'#9dff3c':(p.hp>26?'#ffb020':'#ff3b30');
      ctx.fillRect(-20,6,40*U.clamp(p.hp/100,0,1),4.5);
      if(isMe){ctx.fillStyle='#9dff3c';ctx.beginPath();ctx.moveTo(0,-18);ctx.lineTo(-5,-25);ctx.lineTo(5,-25);ctx.closePath();ctx.fill();}
      ctx.restore();}}
};
