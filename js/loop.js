"use strict";
/* ============================ ANA DÖNGÜ ============================ */
let last=performance.now(),acc=0;
const STEP=1/60;
function frame(now){
  requestAnimationFrame(frame);
  let dt=(now-last)/1000;last=now;if(!Number.isFinite(dt)||dt<0)dt=0;if(dt>0.25)dt=0.25;
  const inGame=App.screen==='game'&&App.scene;
  acc+=dt;let steps=0,localInput=null;
  const hostSim=inGame&&(Net.mode!=='online'||Net.isHost)&&App.match&&!App.paused&&!document.hidden;
  if(hostSim){const cv=$('game');localInput=Input.build(App.match,App.gameView,cv.__cw||1,cv.__ch||1,App.myId);}
  const attStep=COARSE?1/30:STEP;
  App.attAcc+=dt;
  const attDue=App.attAcc>=attStep;
  const maxSteps=COARSE?3:5;
  while(acc>=STEP&&steps<maxSteps){
    if(hostSim){App.match.setInput(App.myId,localInput);App.match.step(STEP);}
    if(!inGame&&App.attract&&!document.hidden&&attDue)App.attract.step(attStep);
    acc-=STEP;steps++;}
  if(attDue)App.attAcc=0;
  if(acc>STEP*maxSteps)acc=0;
  if(hostSim)Input.clearEdges();
  if(inGame&&Net.mode==='online'&&!Net.isHost){
    App.inputAcc+=dt;
    if(App.inputAcc>=0.033){App.inputAcc=0;const cv=$('game');
      Net.send({t:'input',i:Input.build(App.scene,App.gameView,cv.__cw||1,cv.__ch||1,App.myId)});Input.clearEdges();}
    App.pingAcc+=dt;
    if(App.pingAcc>2){App.pingAcc=0;Net._sent++;Net.send({t:'ping',ts:performance.now()});}
    if(App.view){App.view.sample();
      if(!App._stall&&performance.now()-App.view.lastRecv>2500){App.showStall();App.handleStall();}}}
  if(inGame&&Net.isHost&&App.match&&!document.hidden){
    if(Net.conns.length){
      for(const ev of App.match.events)App.netOut.push(ev);
      if(App.netOut.length>240)App.netOut.splice(0,App.netOut.length-240);}
    App.hpingAcc+=dt;
    if(App.hpingAcc>2){App.hpingAcc=0;Net.send({t:'hping',ts:performance.now()});}
    App.snapAcc+=dt;
    if(App.snapAcc>=0.066){App.snapAcc=0;const s=App.match.snapshot();s.e=App.netOut;App.netOut=[];Net.send(s);}}
  const dpr=App.dpr();
  if(inGame){
    const sc=App.scene,cv=$('game'),ctx=cv.getContext('2d');
    const r=cv.getBoundingClientRect();
    const cw=Math.max(1,r.width||cv.__cw||window.innerWidth);
    const ch=Math.max(1,r.height||cv.__ch||window.innerHeight);
    if(Math.abs((cv.__cw||0)-cw)>0.5||Math.abs((cv.__ch||0)-ch)>0.5||cv.width!==Math.max(1,Math.floor(cw*dpr))||cv.height!==Math.max(1,Math.floor(ch*dpr)))App.resize();
    App.updateCamera(App.gameView,sc,cw,ch,dt,App.myId);
    App.handleEvents(sc,true);sc.fx.update(dt,sc.tiles);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const me=sc.byId(App.myId);
    let cross=null;
    if(me&&me.alive&&Input.mouseActive&&!App.touch)
      cross={x:(Input.mx-cw/2)/App.gameView.scale+App.gameView.x,y:(Input.my-ch/2)/App.gameView.scale+App.gameView.y};
    Render.draw(ctx,cw,ch,sc,App.gameView,dt,{myId:App.myId,crosshair:cross,myColor:me?safeColor(me.color):'#ffb020'});
    App.hudAcc+=dt;
    if(App.hudAcc>0.07){App.hudAcc=0;App.syncHud();}
    App.updateOverlays();
  }else if(App.attract&&!document.hidden&&attDue){
    const cv=$('attract'),ctx=cv.getContext('2d');
    const cw=Math.max(1,window.innerWidth),ch=Math.max(1,window.innerHeight);
    if(cv.width!==Math.max(1,Math.floor(cw*dpr))||cv.height!==Math.max(1,Math.floor(ch*dpr)))App.resize();
    App.updateCamera(App.attView,App.attract,cw,ch,dt,null);
    App.attract.fx.update(dt,App.attract.tiles);App.attract.events.length=0;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    Render.draw(ctx,cw,ch,App.attract,App.attView,dt,{myId:null,crosshair:null});
    if(App.attract.phase==='matchend')App.startAttract();}
  if(App.screen==='lobby')App.syncHud();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>App.init());
else App.init();
