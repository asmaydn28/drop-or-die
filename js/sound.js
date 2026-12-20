"use strict";
/* ============================ SES ============================ */
const Sound={ac:null,master:null,sfxBus:null,musBus:null,noise:null,on:true,vol:.8,ready:false,timer:null,next:0,step:0,intensity:0,last:{},
  init(){if(this.ac)return;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
    try{this.ac=new AC();}catch(e){return;}
    this.master=this.ac.createGain();this.master.gain.value=this.gain();this.master.connect(this.ac.destination);
    this.sfxBus=this.ac.createGain();this.sfxBus.gain.value=0.62;this.sfxBus.connect(this.master);
    this.musBus=this.ac.createGain();this.musBus.gain.value=0;this.musBus.connect(this.master);
    const len=Math.floor(this.ac.sampleRate),buf=this.ac.createBuffer(1,len,this.ac.sampleRate),d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
    this.noise=buf;this.ready=true;this.next=this.ac.currentTime+0.08;
    this.timer=setInterval(()=>this.sched(),45);this.setIntensity(this.intensity);},
  gain(){return this.on?0.9*this.vol:0;},
  resume(){if(this.ac&&this.ac.state==='suspended')this.ac.resume();},
  apply(){if(this.master)this.master.gain.setTargetAtTime(this.gain(),this.ac.currentTime,0.05);},
  setOn(v){this.on=v;this.apply();},
  setVol(v){this.vol=U.clamp(v,0,1);this.apply();},
  setIntensity(v){this.intensity=v;if(this.musBus)this.musBus.gain.setTargetAtTime(v>0.5?0.17:0.085,this.ac.currentTime,0.6);},
  bus(vol,pan){const g=this.ac.createGain();g.gain.value=vol;
    if(pan!==undefined&&this.ac.createStereoPanner){const p=this.ac.createStereoPanner();p.pan.value=U.clamp(pan,-1,1);g.connect(p);p.connect(this.sfxBus);}
    else g.connect(this.sfxBus);return g;},
  tone(f,f2,dur,type,vol,pan){if(!this.ready)return;const t=this.ac.currentTime;
    const o=this.ac.createOscillator();o.type=type||'square';o.frequency.setValueAtTime(f,t);
    if(f2)o.frequency.exponentialRampToValueAtTime(Math.max(20,f2),t+dur);
    const g=this.ac.createGain();g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(0.001,vol),t+0.008);
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);o.connect(g);g.connect(this.bus(1,pan));o.start(t);o.stop(t+dur+0.03);},
  nz(dur,vol,f,f2,type,pan,q){if(!this.ready)return;const t=this.ac.currentTime;
    const s=this.ac.createBufferSource();s.buffer=this.noise;s.loop=true;
    const bq=this.ac.createBiquadFilter();bq.type=type||'lowpass';bq.frequency.setValueAtTime(f,t);
    if(f2)bq.frequency.exponentialRampToValueAtTime(Math.max(30,f2),t+dur);bq.Q.value=q||1;
    const g=this.ac.createGain();g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    s.connect(bq);bq.connect(g);g.connect(this.bus(1,pan));s.start(t);s.stop(t+dur+0.03);},
  play(name,vol,pan){if(!this.ready||!this.on||this.vol<=0)return;
    const now=performance.now();if(now-(this.last[name]||0)<26)return;this.last[name]=now;
    const v=(vol===undefined?1:vol);if(v<=0.02)return;
    switch(name){
      case 'pistol':this.nz(0.09,0.30*v,2200,500,'lowpass',pan);this.tone(340,90,0.07,'square',0.16*v,pan);break;
      case 'uzi':this.nz(0.05,0.20*v,2600,900,'bandpass',pan,1.2);this.tone(520,220,0.04,'square',0.10*v,pan);break;
      case 'shotgun':this.nz(0.24,0.42*v,1500,220,'lowpass',pan);this.tone(130,45,0.18,'sine',0.28*v,pan);break;
      case 'rifle':this.nz(0.13,0.32*v,3000,600,'lowpass',pan);this.tone(240,70,0.10,'sawtooth',0.16*v,pan);break;
      case 'rocket':this.nz(0.42,0.30*v,900,220,'bandpass',pan,0.8);this.tone(180,60,0.35,'sawtooth',0.20*v,pan);break;
      case 'punch':this.nz(0.09,0.34*v,700,180,'lowpass',pan);this.tone(170,60,0.10,'sine',0.22*v,pan);break;
      case 'hit':this.tone(900,320,0.06,'square',0.15*v,pan);this.nz(0.05,0.16*v,2200,900,'highpass',pan);break;
      case 'boom':this.nz(0.75,0.55*v,1100,60,'lowpass',pan);this.tone(95,28,0.55,'sine',0.42*v,pan);break;
      case 'death':this.tone(420,70,0.42,'sawtooth',0.22*v,pan);this.nz(0.3,0.18*v,900,200,'lowpass',pan);break;
      case 'pickup':this.tone(620,980,0.09,'triangle',0.20*v,pan);setTimeout(()=>this.tone(980,1320,0.08,'triangle',0.16*v,pan),70);break;
      case 'jump':this.tone(300,640,0.08,'sine',0.11*v,pan);break;
      case 'land':this.nz(0.06,0.13*v,420,180,'lowpass',pan);break;
      case 'roll':this.nz(0.2,0.13*v,900,400,'bandpass',pan,1.4);break;
      case 'throw':this.nz(0.12,0.16*v,1400,600,'bandpass',pan,1.1);break;
      case 'empty':this.tone(200,150,0.03,'square',0.10*v,pan);break;
      case 'ui':this.tone(720,940,0.04,'square',0.07,0);break;
      case 'tick':this.tone(1150,1150,0.05,'square',0.10,0);break;
      case 'round':[440,660,880].forEach((f,i)=>setTimeout(()=>this.tone(f,f*1.5,0.16,'triangle',0.16,0),i*110));break;
      case 'win':[523,659,784,1046,1318].forEach((f,i)=>setTimeout(()=>this.tone(f,f,0.22,'triangle',0.18,0),i*105));break;
      case 'lose':[440,330,220].forEach((f,i)=>setTimeout(()=>this.tone(f,f*0.8,0.28,'sawtooth',0.14,0),i*150));break;
    }},
  sched(){if(!this.ready||document.hidden)return;const t=this.ac.currentTime,spb=60/112/2;
    if(this.next<t)this.next=t+0.05;
    while(this.next<t+0.25){this.note(this.step,this.next);this.step=(this.step+1)%16;this.next+=spb;}},
  note(i,t){const hot=this.intensity>0.5,seq=[0,0,7,0,3,0,5,0,0,0,7,0,3,0,-2,0];
    if(i%2===0){const f=55*Math.pow(2,seq[i]/12);
      const o=this.ac.createOscillator();o.type='sawtooth';o.frequency.value=f;
      const bq=this.ac.createBiquadFilter();bq.type='lowpass';bq.frequency.value=hot?520:300;bq.Q.value=6;
      const g=this.ac.createGain();g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.34,t+0.02);
      g.gain.exponentialRampToValueAtTime(0.0001,t+0.24);o.connect(bq);bq.connect(g);g.connect(this.musBus);o.start(t);o.stop(t+0.3);}
    if(i%8===0){const o=this.ac.createOscillator();o.type='sine';o.frequency.setValueAtTime(140,t);
      o.frequency.exponentialRampToValueAtTime(42,t+0.13);const g=this.ac.createGain();g.gain.setValueAtTime(0.5,t);
      g.gain.exponentialRampToValueAtTime(0.0001,t+0.17);o.connect(g);g.connect(this.musBus);o.start(t);o.stop(t+0.2);}
    if(hot&&i%2===1){const s=this.ac.createBufferSource();s.buffer=this.noise;s.loop=true;
      const bq=this.ac.createBiquadFilter();bq.type='highpass';bq.frequency.value=7000;
      const g=this.ac.createGain();g.gain.setValueAtTime(0.11,t);g.gain.exponentialRampToValueAtTime(0.0001,t+0.05);
      s.connect(bq);bq.connect(g);g.connect(this.musBus);s.start(t);s.stop(t+0.07);}
    if(hot&&i===8){const s=this.ac.createBufferSource();s.buffer=this.noise;s.loop=true;
      const bq=this.ac.createBiquadFilter();bq.type='bandpass';bq.frequency.value=1900;
      const g=this.ac.createGain();g.gain.setValueAtTime(0.26,t);g.gain.exponentialRampToValueAtTime(0.0001,t+0.14);
      s.connect(bq);bq.connect(g);g.connect(this.musBus);s.start(t);s.stop(t+0.16);}}
};
