"use strict";
/* ============================ AĞ ============================ */
const PROTO=1;
const PREFIX='dropordie-v1-';
const NET_CFG={
  broker:null,
  ice:[{urls:['stun:stun.l.google.com:19302','stun:global.stun.twilio.com:3478']},
       {urls:'turn:openrelay.metered.ca:80',username:'openrelayproject',credential:'openrelayproject'},
       {urls:'turn:openrelay.metered.ca:443',username:'openrelayproject',credential:'openrelayproject'}]
};
function peerOpts(){const o={debug:0,config:{iceServers:NET_CFG.ice}};if(NET_CFG.broker)Object.assign(o,NET_CFG.broker);return o;}
const Net={peer:null,conns:[],hostConn:null,isHost:false,mode:'offline',code:null,alive:false,ping:0,loss:0,
  onData:null,onClose:null,_sent:0,_recv:0,
  available(){return typeof window.Peer==='function';},
  makePeer(id,ms){return new Promise((res,rej)=>{
    let p;try{p=id?new Peer(PREFIX+id,peerOpts()):new Peer(peerOpts());}catch(e){rej(e);return;}
    const to=setTimeout(()=>{try{p.destroy();}catch(e){}rej(new Error('timeout'));},ms||10000);
    p.on('open',()=>{clearTimeout(to);res(p);});
    p.on('error',err=>{clearTimeout(to);rej(err);});});},
  async host(code,ms){
    const p=await this.makePeer(code,ms);
    this.peer=p;this.isHost=true;this.mode='online';this.code=code;this.alive=true;this.conns=[];
    p.on('connection',c=>{
      c.on('open',()=>this.conns.push(c));
      c.on('data',d=>{if(this.onData)this.onData(d,c);});
      c.on('close',()=>{this.conns=this.conns.filter(x=>x!==c);if(this.onClose)this.onClose(c);});
      c.on('error',()=>{this.conns=this.conns.filter(x=>x!==c);if(this.onClose)this.onClose(c);});});
    p.on('disconnected',()=>{try{p.reconnect();}catch(e){}});
    return p;},
  async join(code,ms){
    const wait=ms||10000;
    const p=await this.makePeer(null,wait);
    const c=p.connect(PREFIX+code,{serialization:'json',reliable:true});
    await new Promise((res,rej)=>{
      const to=setTimeout(()=>rej(new Error('timeout')),wait);
      c.on('open',()=>{clearTimeout(to);res();});
      c.on('error',e=>{clearTimeout(to);rej(e);});
      p.on('error',e=>{if(e&&e.type==='peer-unavailable'){clearTimeout(to);rej(new Error('notfound'));}});});
    this.peer=p;this.hostConn=c;this.isHost=false;this.mode='online';this.code=code;this.alive=true;
    this._sent=0;this._recv=0;this.loss=0;
    c.on('data',d=>{if(this.onData)this.onData(d,c);});
    c.on('close',()=>{this.alive=false;if(this.onClose)this.onClose(c);});
    p.on('disconnected',()=>{try{p.reconnect();}catch(e){}});
    return c;},
  send(obj){if(this.mode!=='online'||!this.alive)return;
    if(this.isHost){for(const c of this.conns){try{if(c.open)c.send(obj);}catch(e){}}}
    else if(this.hostConn&&this.hostConn.open){try{this.hostConn.send(obj);}catch(e){}}},
  close(){this.alive=false;
    try{if(this.hostConn)this.hostConn.close();}catch(e){}
    for(const c of this.conns){try{c.close();}catch(e){}}
    try{if(this.peer)this.peer.destroy();}catch(e){}
    this.peer=null;this.conns=[];this.hostConn=null;this.isHost=false;this.mode='offline';this.code=null;
    this.onData=null;this.onClose=null;}
};
function newCode(){const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let s='';
  for(let i=0;i<5;i++)s+=A[U.ri(0,A.length-1)];return s;}
function inviteLink(code){return location.origin+location.pathname+'?oda='+encodeURIComponent(code);}
