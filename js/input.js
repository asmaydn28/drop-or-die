"use strict";
/* ============================ GİRDİ ============================ */
const Input={
  keys:{},mouseDown:false,mouseActive:false,mx:0,my:0,
  edges:{jump:false,punch:false,pick:false,roll:false},
  touch:{move:{x:0,y:0,on:false},aim:{x:0,y:0,on:false}},
  flush(){if(Net.mode==='online'&&!Net.isHost)App.inputAcc=1;},
  init(){
    window.addEventListener('keydown',e=>{
      const k=e.key.toLowerCase();
      if(['arrowup','arrowdown','arrowleft','arrowright',' '].indexOf(k)>=0&&App.screen==='game')e.preventDefault();
      if(e.repeat)return;this.keys[k]=true;
      if(App.screen!=='game')return;
      if(k==='w'||k===' '||k==='arrowup')this.edges.jump=true;
      if(k==='f')this.edges.punch=true;
      if(k==='e')this.edges.pick=true;
      if(k==='shift')this.edges.roll=true;
      if(k==='q')App.cycleSpec(1);
      if(k==='escape')App.togglePause();
      if(k==='j')this.keys['fire']=true;
      this.flush();});
    window.addEventListener('keyup',e=>{const k=e.key.toLowerCase();this.keys[k]=false;if(k==='j')this.keys['fire']=false;this.flush();});
    window.addEventListener('blur',()=>{this.keys={};this.mouseDown=false;this.flush();});
    const cv=$('game');
    cv.addEventListener('mousemove',e=>{const r=cv.getBoundingClientRect();this.mx=e.clientX-r.left;this.my=e.clientY-r.top;this.mouseActive=true;});
    cv.addEventListener('mousedown',e=>{if(e.button===0){this.mouseDown=true;this.mouseActive=true;}
      if(e.button===2)this.edges.punch=true;Sound.resume();this.flush();});
    window.addEventListener('mouseup',e=>{if(e.button===0)this.mouseDown=false;this.flush();});
    cv.addEventListener('contextmenu',e=>e.preventDefault());
    this.stick($('stickMove'),'move');this.stick($('stickAim'),'aim');
    this.btn($('tJump'),'jump');this.btn($('tPunch'),'punch');this.btn($('tPick'),'pick');this.btn($('tRoll'),'roll');},
  stick(el,which){
    const knob=el.querySelector('.knob');let pid=null;
    const set=e=>{const r=el.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
      let dx=e.clientX-cx,dy=e.clientY-cy;const max=r.width/2-14,d=Math.hypot(dx,dy);
      if(d>max){dx=dx/d*max;dy=dy/d*max;}
      knob.style.transform='translate('+dx+'px,'+dy+'px)';
      this.touch[which].x=dx/max;this.touch[which].y=dy/max;this.touch[which].on=true;this.flush();};
    el.addEventListener('pointerdown',e=>{pid=e.pointerId;try{el.setPointerCapture(pid);}catch(err){}set(e);Sound.resume();e.preventDefault();});
    el.addEventListener('pointermove',e=>{if(pid===e.pointerId)set(e);});
    const end=e=>{if(pid!==e.pointerId)return;pid=null;knob.style.transform='';
      this.touch[which].x=0;this.touch[which].y=0;this.touch[which].on=false;this.flush();};
    el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);},
  btn(el,which){
    el.addEventListener('pointerdown',e=>{e.preventDefault();el.classList.add('press');this.edges[which]=true;Sound.resume();this.flush();});
    const up=()=>el.classList.remove('press');
    el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);el.addEventListener('pointerleave',up);},
  build(scene,view,cw,ch,myId){
    const me=scene.byId?scene.byId(myId):null,k=this.keys;
    let mx=(k['a']||k['arrowleft']?-1:0)+(k['d']||k['arrowright']?1:0);
    if(Math.abs(this.touch.move.x)>0.22)mx=U.clamp(this.touch.move.x*1.6,-1,1);
    const down=!!(k['s']||k['arrowdown'])||this.touch.move.y>0.55;
    const aimMag=Math.hypot(this.touch.aim.x,this.touch.aim.y);
    const fire=this.mouseDown||!!k['fire']||(this.touch.aim.on&&aimMag>0.38);
    let aim=0,ax=0,ay=0,mode='auto';
    if(this.touch.aim.on&&aimMag>0.28){mode='stick';aim=Math.atan2(this.touch.aim.y,this.touch.aim.x);}
    else if(this.mouseActive&&me&&!App.touch){
      ax=(this.mx-cw/2)/view.scale+view.x;ay=(this.my-ch/2)/view.scale+view.y;
      mode='mouse';aim=Math.atan2(ay-(me.y-30),ax-me.x);}
    return{mx:mx,fire:fire,down:down,aim:aim,ax:ax,ay:ay,aimMode:mode,
      jump:this.edges.jump,punch:this.edges.punch,pick:this.edges.pick,roll:this.edges.roll};},
  clearEdges(){this.edges.jump=false;this.edges.punch=false;this.edges.pick=false;this.edges.roll=false;},
  release(){this.keys={};this.mouseDown=false;this.clearEdges();
    this.touch.move.x=0;this.touch.move.y=0;this.touch.move.on=false;
    this.touch.aim.x=0;this.touch.aim.y=0;this.touch.aim.on=false;}
};
