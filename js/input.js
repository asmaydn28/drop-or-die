"use strict";
/* ============================ GİRDİ ============================ */
const Input={
  keys:{},codes:{},mouseDown:false,mouseActive:false,mx:0,my:0,lastTouchAt:0,
  edges:{jump:false,punch:false,pick:false,roll:false},
  touch:{move:{x:0,y:0,on:false},aim:{x:0,y:0,on:false}},
  flush(){if(Net.mode==='online'&&!Net.isHost)App.inputAcc=1;},
  isTyping(){const a=document.activeElement;return !!(a&&(a.tagName==='INPUT'||a.tagName==='TEXTAREA'||a.isContentEditable));},
  init(){
    window.addEventListener('keydown',e=>{
      const k=e.key.toLowerCase(),c=e.code||'';
      if(this.isTyping())return;
      if(['arrowup','arrowdown','arrowleft','arrowright',' '].indexOf(k)>=0&&App.screen==='game')e.preventDefault();
      if(c==='Space'&&App.screen==='game')e.preventDefault();
      if(e.repeat)return;
      this.keys[k]=true;if(c)this.codes[c]=true;
      if(App.screen!=='game')return;
      if(k==='w'||k===' '||c==='Space'||k==='arrowup'||c==='KeyW'||c==='ArrowUp')this.edges.jump=true;
      if(k==='f'||c==='KeyF')this.edges.punch=true;
      if(k==='e'||c==='KeyE')this.edges.pick=true;
      if(k==='shift'||c==='ShiftLeft'||c==='ShiftRight')this.edges.roll=true;
      if(k==='q'||c==='KeyQ')App.cycleSpec(1);
      if(k==='escape'||c==='Escape')App.togglePause();
      if(k==='j'||c==='KeyJ')this.keys['fire']=true;
      this.flush();});
    window.addEventListener('keyup',e=>{
      const k=e.key.toLowerCase(),c=e.code||'';
      this.keys[k]=false;if(c)this.codes[c]=false;
      if(k==='j'||c==='KeyJ')this.keys['fire']=false;
      this.flush();});
    window.addEventListener('blur',()=>{this.keys={};this.codes={};this.mouseDown=false;this.flush();});
    const cv=$('game');
    cv.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch'){this.lastTouchAt=performance.now();this.mouseDown=false;}});
    cv.addEventListener('mousemove',e=>{
      if(performance.now()-this.lastTouchAt<600)return;
      const r=cv.getBoundingClientRect();this.mx=e.clientX-r.left;this.my=e.clientY-r.top;this.mouseActive=true;});
    cv.addEventListener('mousedown',e=>{
      if(App.touch||performance.now()-this.lastTouchAt<600)return;
      if(App.screen==='game'&&!App.paused){
        const r=cv.getBoundingClientRect();this.mx=e.clientX-r.left;this.my=e.clientY-r.top;}
      if(e.button===0){this.mouseDown=true;this.mouseActive=true;}
      if(e.button===2)this.edges.punch=true;Sound.resume();this.flush();});
    window.addEventListener('mouseup',e=>{if(e.button===0)this.mouseDown=false;this.flush();});
    window.addEventListener('pointercancel',()=>{this.mouseDown=false;this.flush();});
    cv.addEventListener('contextmenu',e=>e.preventDefault());
    this.stick($('stickMove'),'move');this.stick($('stickAim'),'aim');
    this.btn($('tJump'),'jump');this.btn($('tPunch'),'punch');this.btn($('tPick'),'pick');this.btn($('tRoll'),'roll');},
  stick(el,which){
    if(!el)return;
    const knob=el.querySelector('.knob');let pid=null;
    const set=(e,doFlush)=>{const r=el.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
      let dx=e.clientX-cx,dy=e.clientY-cy;const max=Math.max(16,r.width/2-18),d=Math.hypot(dx,dy);
      if(d>max){dx=dx/d*max;dy=dy/d*max;}
      knob.style.transform='translate('+dx+'px,'+dy+'px)';
      this.touch[which].x=dx/max;this.touch[which].y=dy/max;this.touch[which].on=true;
      el.classList.add('active');if(doFlush)this.flush();};
    el.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch')this.lastTouchAt=performance.now();
      if(pid!==null)return;
      pid=e.pointerId;try{el.setPointerCapture(pid);}catch(err){}
      set(e,true);Sound.resume();e.preventDefault();});
    el.addEventListener('pointermove',e=>{if(pid===e.pointerId)set(e,false);});
    const end=e=>{if(pid!==e.pointerId)return;pid=null;knob.style.transform='';
      this.touch[which].x=0;this.touch[which].y=0;this.touch[which].on=false;
      el.classList.remove('active');this.flush();};
    el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);},
  btn(el,which){
    if(!el)return;
    const active=new Set();
    el.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch')this.lastTouchAt=performance.now();
      e.preventDefault();active.add(e.pointerId);
      try{el.setPointerCapture(e.pointerId);}catch(err){}
      el.classList.add('press');this.edges[which]=true;Sound.resume();this.flush();});
    const up=e=>{active.delete(e.pointerId);if(!active.size)el.classList.remove('press');};
    el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);},
  build(scene,view,cw,ch,myId){
    const me=scene.byId?scene.byId(myId):null,k=this.keys,c=this.codes;
    let mx=((k['a']||c['KeyA']||k['arrowleft']||c['ArrowLeft'])?-1:0)+((k['d']||c['KeyD']||k['arrowright']||c['ArrowRight'])?1:0);
    if(Math.abs(this.touch.move.x)>0.16)mx=U.clamp(this.touch.move.x*1.45,-1,1);
    const keyDown=!!(k['s']||c['KeyS']||k['arrowdown']||c['ArrowDown']);
    const stickDown=this.touch.move.y>0.78&&Math.abs(this.touch.move.x)<0.55;
    const down=keyDown||stickDown;
    const aimMag=Math.hypot(this.touch.aim.x,this.touch.aim.y);
    const stickFire=this.touch.aim.on&&(aimMag>0.30||aimMag<=0.16);
    const fire=(!App.touch&&this.mouseDown)||!!k['fire']||stickFire;
    let aim=0,ax=0,ay=0,mode='auto';
    if(this.touch.aim.on&&aimMag>0.16){mode='stick';aim=Math.atan2(this.touch.aim.y,this.touch.aim.x);}
    else if(this.touch.aim.on){mode='auto';}
    else if(this.mouseActive&&me&&!App.touch&&view.scale>0){
      ax=(this.mx-cw/2)/view.scale+view.x;ay=(this.my-ch/2)/view.scale+view.y;
      mode='mouse';aim=Math.atan2(ay-(me.y-AIM_Y),ax-me.x);}
    if(!Number.isFinite(aim))aim=0;
    if(!Number.isFinite(ax))ax=0;
    if(!Number.isFinite(ay))ay=0;
    return{mx:mx,fire:fire,down:down,aim:aim,ax:ax,ay:ay,aimMode:mode,
      jump:this.edges.jump,punch:this.edges.punch,pick:this.edges.pick,roll:this.edges.roll};},
  clearEdges(){this.edges.jump=false;this.edges.punch=false;this.edges.pick=false;this.edges.roll=false;},
  release(){this.keys={};this.codes={};this.mouseDown=false;this.clearEdges();
    this.touch.move.x=0;this.touch.move.y=0;this.touch.move.on=false;
    this.touch.aim.x=0;this.touch.aim.y=0;this.touch.aim.on=false;
    ['stickMove','stickAim'].forEach(id=>{const el=$(id);if(el){el.classList.remove('active');const kn=el.querySelector('.knob');if(kn)kn.style.transform='';}});
    ['tJump','tPunch','tPick','tRoll'].forEach(id=>{const el=$(id);if(el)el.classList.remove('press');});}
};
