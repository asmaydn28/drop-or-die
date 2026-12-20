"use strict";
/* ============================ UYGULAMA ============================ */
const App={
  screen:'home',settings:null,myId:'me',nick:'',ci:0,touch:false,
  match:null,view:null,scene:null,attract:null,specTarget:null,lobby:null,chat:[],netOut:[],
  paused:false,searching:false,searchCancel:false,streak:0,_hostId:null,
  _autoT:null,_searchT:null,_bgT:null,_bgTick:0,_bgLast:0,_wake:null,_errAt:0,
  _stall:false,_migrating:false,_reconnecting:false,_lobbyAt:0,_lobbyWarned:false,_booted:false,
  gameView:{x:WW/2,y:WH/2,scale:0.7},attView:{x:WW/2,y:WH/2,scale:0.55},attAcc:0,
  lastPhase:'',inputAcc:0,snapAcc:0,pingAcc:0,hudAcc:0,hpingAcc:0,
  dpr(){const raw=window.devicePixelRatio||1;
    if(!COARSE)return Math.min(raw,2);
    const lowMem=(navigator.deviceMemory||8)<=4;
    const cap=(this.settings&&this.settings.fx==='low')||lowMem?1.25:1.5;
    return Math.min(raw,cap);},
  init(){
    if(this._booted)return;this._booted=true;
    this.settings=safeSettings(Object.assign({wins:3,roundTime:90,maxPlayers:6,botCount:3,botLevel:'normal',
      rate:'normal',barrels:true,shake:true,fx:COARSE?'low':'high',map:0},STORE.get('settings',{})));
    this.nick=safeName(STORE.get('nick',''));if(this.nick==='Oyuncu')this.nick='';
    this.ci=U.clamp(Math.round(U.num(STORE.get('ci',U.ri(0,5)))),0,5);
    Sound.on=STORE.get('sound',true)!==false;
    Sound.vol=U.clamp(U.num(STORE.get('vol',0.8))||0.8,0,1);
    this.touch=STORE.get('touch',TOUCHY)===true;
    document.body.dataset.touch=this.touch?'1':'0';
    document.body.dataset.fx=this.settings.fx;
    this.buildSwatches();this.buildMapCards();this.bindUI();Input.init();
    $('nick').value=this.nick;
    this.syncSettingsUI();this.syncStats();this.syncSound();this.syncVol();
    this.resize();
    let rz=0;
    const onResize=()=>{if(rz)return;rz=requestAnimationFrame(()=>{rz=0;this.resize();});};
    window.addEventListener('resize',onResize);
    window.addEventListener('orientationchange',()=>setTimeout(()=>this.resize(),250));
    if(window.visualViewport)window.visualViewport.addEventListener('resize',onResize);
    document.addEventListener('visibilitychange',()=>{
      last=performance.now();
      if(document.hidden){
        if(Net.mode==='online'&&!Net.isHost)
          Net.send({t:'input',i:{mx:0,fire:false,jump:false,punch:false,pick:false,roll:false,down:false,aim:0,ax:0,ay:0,aimMode:'auto'}});
        Input.release();this.startBg();
      }else{this.stopBg();Sound.resume();if(this.screen==='game')this.acquireWake();}});
    const onExit=()=>{Input.release();if(Net.alive){if(Net.isHost)Net.send({t:'closed'});else Net.send({t:'leave'});}};
    window.addEventListener('beforeunload',onExit);
    window.addEventListener('pagehide',onExit);
    window.addEventListener('error',e=>this.reportError(e&&e.message));
    window.addEventListener('unhandledrejection',e=>this.reportError(e&&e.reason&&e.reason.message));
    this.startAttract();
    const wake=()=>{Sound.init();Sound.resume();Sound.setIntensity(this.screen==='game'?1:0);
      window.removeEventListener('pointerdown',wake);window.removeEventListener('keydown',wake);};
    window.addEventListener('pointerdown',wake);window.addEventListener('keydown',wake);
    if(!Net.available())this.loadPeerFallback();
    if(this.touch&&innerHeight>innerWidth)
      setTimeout(()=>toast('İpucu: telefonunu yatay çevirirsen arena daha geniş görünür.','info'),1500);
    const q=new URLSearchParams(location.search);
    const oda=(q.get('oda')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
    if(oda.length===5){$('joinCode').value=oda;
      setTimeout(()=>{this.ensureNick();toast('Davet linki: '+oda+' odasına bağlanılıyor…','info');this.joinRoom(oda);},800);}
    requestAnimationFrame(frame);},
  reportError(m){
    const now=performance.now();if(now-this._errAt<8000)return;this._errAt=now;
    if(m&&/ResizeObserver|Script error/i.test(String(m)))return;
    toast('Beklenmeyen bir hata oluştu. Sorun sürerse sayfayı yenile.','err',5000);},
  loadPeerFallback(){
    const s=document.createElement('script');
    s.src='https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
    s.onload=()=>{this.setNet('off','HAZIR');};
    s.onerror=()=>{};
    document.head.appendChild(s);},
  buildSwatches(){
    const box=$('swatches');box.innerHTML='';
    PCOLORS.forEach((c,i)=>{const b=document.createElement('button');
      b.className='sw'+(i===this.ci?' sel':'');
      b.style.background='linear-gradient(150deg,'+c.c+','+c.c+'99)';b.style.color=c.c;b.title=c.n;
      b.onclick=()=>{this.ci=i;STORE.set('ci',i);this.buildSwatches();Sound.play('ui');};
      box.appendChild(b);});},
  buildMapCards(){
    [['mapCards',false],['lMapCards',true]].forEach(pair=>{
      const box=$(pair[0]),lobby=pair[1];box.innerHTML='';
      MAPS.forEach((m,i)=>{
        const b=document.createElement('button');b.className='mapcard'+(this.settings.map===i?' sel':'');
        const cv=document.createElement('canvas');cv.width=300;cv.height=170;
        const c=cv.getContext('2d');
        const g=c.createLinearGradient(0,0,0,170);g.addColorStop(0,m.theme.sky[0]);g.addColorStop(1,m.theme.sky[1]);
        c.fillStyle=g;c.fillRect(0,0,300,170);
        const sx=300/WW,sy=170/WH;
        for(const t of m.tiles){c.fillStyle=t.solid?'#28313f':'#3a4658';
          c.fillRect(t.x*sx,t.y*sy,Math.max(2,t.w*sx),Math.max(2,t.h*sy));
          c.fillStyle=m.theme.accent;c.fillRect(t.x*sx,t.y*sy,Math.max(2,t.w*sx),1.4);}
        m.spawns.forEach(s=>{c.fillStyle=m.theme.glow;c.beginPath();c.arc(s[0]*sx,s[1]*sy-4,2.6,0,7);c.fill();});
        b.appendChild(cv);
        const lab=document.createElement('b');lab.textContent=m.name;b.appendChild(lab);
        b.onclick=()=>{if(lobby&&!Net.isHost)return;
          this.settings.map=i;STORE.set('settings',this.settings);this.buildMapCards();Sound.play('ui');
          if(lobby&&this.lobby){this.lobby.settings.map=i;this.broadcastLobby();this.renderLobby();}};
        box.appendChild(b);});});},
  syncSettingsUI(){
    const s=this.settings;
    $('setWins').value=s.wins;$('setTime').value=s.roundTime;$('setBotLvl').value=s.botLevel;$('setRate').value=s.rate;
    $('valMax').textContent=s.maxPlayers;$('valBots').textContent=s.botCount;
    $('tglBarrels').classList.toggle('on',s.barrels);$('tglShake').classList.toggle('on',s.shake);
    $('tglFx').classList.toggle('on',s.fx==='high');
    $('lWins').value=s.wins;$('lTime').value=s.roundTime;$('lBotLvl').value=s.botLevel;$('lRate').value=s.rate;
    $('lValMax').textContent=s.maxPlayers;$('lValBots').textContent=s.botCount;
    $('lBarrels').classList.toggle('on',s.barrels);
    $('pShake').classList.toggle('on',s.shake);$('pFx').classList.toggle('on',s.fx==='high');
    $('pTouch').classList.toggle('on',this.touch);$('pSound').classList.toggle('on',Sound.on);
    $('hudTouch').classList.toggle('on',this.touch);},
  syncStats(){const raw=STORE.get('stats',{});
    const st={m:U.num(raw.m),w:U.num(raw.w),k:U.num(raw.k),b:U.num(raw.b)};
    $('stMatches').textContent=st.m;$('stWins').textContent=st.w;$('stKills').textContent=st.k;$('stBest').textContent=st.b;},
  syncSound(){$('btnSound').classList.toggle('on',Sound.on&&Sound.vol>0);
    $('sndWave').style.opacity=Sound.on?'1':'0.15';
    $('hudSound').classList.toggle('on',Sound.on);$('hudSound').textContent=Sound.on?'🔊':'🔇';
    $('pSound').classList.toggle('on',Sound.on);STORE.set('sound',Sound.on);},
  syncVol(){const v=Math.round(Sound.vol*100);
    $('setVol').value=v;$('pVol').value=v;$('setVolVal').textContent=v+'%';$('pVolVal').textContent=v+'%';
    STORE.set('vol',Sound.vol);this.syncSound();},
  setNet(state,txt){const p=$('netPill');p.dataset.s=state;p.querySelector('span').textContent=txt;},
  ctrlToast(){
    toast(this.touch?'Sol analog: hareket · Sağ analog: nişan + ateş · ZIPLA / YUMRUK / AL / TAKLA'
      :'A/D hareket · W zıpla · FARE nişan+ateş · F yumruk · E silah al · SHIFT takla','info',5200);},
  async acquireWake(){try{if('wakeLock' in navigator&&!this._wake){
    this._wake=await navigator.wakeLock.request('screen');
    this._wake.addEventListener('release',()=>{this._wake=null;});}}catch(e){}},
  releaseWake(){try{if(this._wake)this._wake.release();}catch(e){}this._wake=null;},
  bindUI(){
    const S=this.settings;
    $('nick').addEventListener('input',e=>{this.nick=e.target.value;STORE.set('nick',this.nick);});
    $('btnDice').onclick=()=>{const n=U.pick(NAMES_A)+U.pick(NAMES_B);$('nick').value=n;this.nick=n;STORE.set('nick',n);Sound.play('ui');};
    $('btnSearch').onclick=()=>this.matchmake();
    $('btnCreate').onclick=()=>this.createRoom();
    $('btnOffline').onclick=()=>{this.searchCancel=true;this.endSearch();this.startOffline();};
    $('btnJoin').onclick=()=>this.joinRoom($('joinCode').value.trim().toUpperCase());
    $('joinCode').addEventListener('input',e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'');});
    $('joinCode').addEventListener('keydown',e=>{if(e.key==='Enter')$('btnJoin').click();});
    $('btnSound').onclick=()=>{Sound.init();Sound.setOn(!Sound.on);this.syncSound();Sound.play('ui');};
    $('hudSound').onclick=()=>{Sound.init();Sound.setOn(!Sound.on);this.syncSound();};
    const volHandler=e=>{Sound.init();Sound.setVol(parseInt(e.target.value,10)/100);this.syncVol();};
    $('setVol').addEventListener('input',volHandler);$('pVol').addEventListener('input',volHandler);
    $('btnResetStats').onclick=()=>{STORE.set('stats',{m:0,w:0,k:0,b:0});this.streak=0;this.syncStats();
      toast('İstatistikler sıfırlandı.','info');Sound.play('ui');};
    $('btnHelp').onclick=()=>{$('helpModal').classList.add('show');Sound.play('ui');};
    $('btnCloseHelp').onclick=()=>$('helpModal').classList.remove('show');
    $('btnPauseHelp').onclick=()=>$('helpModal').classList.add('show');
    $('helpModal').addEventListener('click',e=>{if(e.target===$('helpModal'))$('helpModal').classList.remove('show');});
    $('btnFull').onclick=()=>{
      if(!document.fullscreenElement){const el=document.documentElement;
        if(el.requestFullscreen)el.requestFullscreen().then(()=>{
          if(this.touch&&screen.orientation&&screen.orientation.lock)screen.orientation.lock('landscape').catch(()=>{});
        }).catch(()=>toast('Tam ekran desteklenmiyor.','info'));
        else toast('Bu tarayıcıda tam ekran yok; ana ekrana ekleyip açabilirsin.','info');}
      else document.exitFullscreen();};
    document.querySelectorAll('[data-step]').forEach(b=>{b.onclick=()=>{
      const p=b.dataset.step.split(':');this.changeSetting(p[0],parseInt(p[1],10),false);};});
    document.querySelectorAll('[data-lstep]').forEach(b=>{b.onclick=()=>{
      if(!Net.isHost)return;const p=b.dataset.lstep.split(':');this.changeSetting(p[0],parseInt(p[1],10),true);};});
    [['setWins','wins'],['setTime','roundTime'],['setBotLvl','botLevel'],['setRate','rate']].forEach(p=>{
      $(p[0]).onchange=e=>{const v=e.target.value;S[p[1]]=(p[1]==='botLevel'||p[1]==='rate')?v:parseInt(v,10);this.saveSettings();};});
    [['lWins','wins'],['lTime','roundTime'],['lBotLvl','botLevel'],['lRate','rate']].forEach(p=>{
      $(p[0]).onchange=e=>{if(!Net.isHost)return;const v=e.target.value;
        S[p[1]]=(p[1]==='botLevel'||p[1]==='rate')?v:parseInt(v,10);this.saveSettings();};});
    $('tglBarrels').onclick=()=>{S.barrels=!S.barrels;this.saveSettings();};
    $('lBarrels').onclick=()=>{if(!Net.isHost)return;S.barrels=!S.barrels;this.saveSettings();};
    $('tglShake').onclick=()=>{S.shake=!S.shake;this.saveSettings();};
    $('pShake').onclick=()=>{S.shake=!S.shake;this.saveSettings();};
    $('tglFx').onclick=()=>{S.fx=S.fx==='high'?'low':'high';this.saveSettings();};
    $('pFx').onclick=()=>{S.fx=S.fx==='high'?'low':'high';this.saveSettings();};
    $('pSound').onclick=()=>{Sound.init();Sound.setOn(!Sound.on);this.syncSound();};
    $('pTouch').onclick=()=>this.setTouch(!this.touch);
    $('hudTouch').onclick=()=>this.setTouch(!this.touch);
    document.querySelectorAll('[data-ctrl]').forEach(b=>{b.onclick=()=>{
      document.querySelectorAll('[data-ctrl]').forEach(x=>x.classList.remove('on'));b.classList.add('on');
      $('ctrlPc').style.display=b.dataset.ctrl==='pc'?'flex':'none';
      $('ctrlMob').style.display=b.dataset.ctrl==='mob'?'flex':'none';};});
    $('btnCopy').onclick=e=>{const c=this.lobby?this.lobby.code:'';copyText(c,e.target);};
    $('btnShare').onclick=async()=>{
      if(!this.lobby)return;
      const link=inviteLink(this.lobby.code),txt='DROP OR DIE odama gel! Kod: '+this.lobby.code+' — '+link;
      if(navigator.share){try{await navigator.share({title:'DROP OR DIE',text:txt,url:link});return;}catch(e){}}
      copyText(link);};
    $('btnLeaveLobby').onclick=()=>this.leaveAll(true);
    $('btnStart').onclick=()=>this.hostStart();
    $('btnReady').onclick=()=>{const me=this.lobby.players.find(p=>p.id===this.myId);if(!me)return;
      me.ready=!me.ready;Net.send({t:'ready',v:me.ready});this.renderLobby();Sound.play('ui');};
    $('btnChat').onclick=()=>this.sendChat();
    $('chatInput').addEventListener('keydown',e=>{if(e.key==='Enter')this.sendChat();});
    $('btnSearchSkip').onclick=()=>{this.searchCancel=true;this.endSearch();Net.close();this.startOffline();};
    $('btnCancelSearch').onclick=()=>{this.searchCancel=true;this.endSearch();Net.close();
      this.setNet('off','HAZIR');toast('Arama iptal edildi.','info');};
    $('btnStallRetry').onclick=()=>{this._migrating=false;this.handleStall(true);};
    $('btnStallHome').onclick=()=>this.leaveAll(true);
    $('hudMenu').onclick=()=>this.togglePause();
    $('btnResume').onclick=()=>this.togglePause();
    $('btnQuit').onclick=()=>this.leaveAll(true);
    $('btnHome').onclick=()=>this.leaveAll(true);
    $('btnRematch').onclick=()=>{
      if(Net.mode==='online'&&!Net.isHost)return;
      if(Net.mode==='online')this.backToLobby();else this.startOffline();};
    $('specPrev').onclick=()=>this.cycleSpec(-1);
    $('specNext').onclick=()=>this.cycleSpec(1);},
  changeSetting(k,d,lobby){const S=this.settings;
    if(k==='maxPlayers')S.maxPlayers=U.clamp(S.maxPlayers+d,2,6);
    if(k==='botCount')S.botCount=U.clamp(S.botCount+d,0,5);
    this.saveSettings();if(lobby)Sound.play('ui');},
  saveSettings(){this.settings=safeSettings(this.settings);
    STORE.set('settings',this.settings);this.syncSettingsUI();this.buildMapCards();
    document.body.dataset.fx=this.settings.fx;
    if(this.lobby&&Net.isHost){this.lobby.settings=Object.assign({},this.settings);this.broadcastLobby();this.renderLobby();}},
  setTouch(v){this.touch=v;STORE.set('touch',v);document.body.dataset.touch=v?'1':'0';this.syncSettingsUI();
    toast(v?'Dokunmatik kontroller açık.':'Dokunmatik kontroller kapalı.','info');},
  show(name){this.screen=name;document.body.dataset.screen=name;
    ['scHome','scLobby','scGame'].forEach(id=>$(id).classList.remove('active'));
    $(name==='home'?'scHome':name==='lobby'?'scLobby':'scGame').classList.add('active');
    $('scGame').classList.toggle('playing',name==='game');
    Sound.setIntensity(name==='game'?1:0);
    if(name==='game'){this.acquireWake();}
    else{Input.release();this.paused=false;$('pauseOverlay').classList.remove('show');this.stopBg();this.releaseWake();}
    if(name==='lobby'){this._lobbyAt=performance.now();this._lobbyWarned=false;}
    this.resize();},
  startAttract(){
    const roster=[];const n=COARSE?3:4;
    for(let i=0;i<n;i++)roster.push({id:'a'+i,name:BOTNAMES[i],color:PCOLORS[i].c,ci:i,bot:true});
    const st=Object.assign({},this.settings,{wins:9,roundTime:60,botCount:0,botLevel:'normal'});
    this.attract=new Match(U.ri(0,2),st,roster,true);this.attract.phaseT=1.2;},
  ensureNick(){let n=safeName($('nick').value);
    if(n==='Oyuncu'){n=U.pick(NAMES_A)+U.pick(NAMES_B);$('nick').value=n;}
    this.nick=n;STORE.set('nick',n);return n;},
  endSearch(){if(this._searchT){clearInterval(this._searchT);this._searchT=null;}
    this.searching=false;$('searchModal').classList.remove('show');},
  resetMatchState(){this.netOut=[];this.specTarget=null;this.lastPhase='';Render.anim.clear();
    this._stall=false;this._migrating=false;this._reconnecting=false;
    $('resultOverlay').classList.remove('show');$('roundOverlay').classList.remove('show');$('stallOverlay').classList.remove('show');},
  startOffline(){
    this.ensureNick();Net.close();this.stopBg();this.setNet('off','ANTRENMAN');
    const roster=[{id:'me',name:this.nick,color:PCOLORS[this.ci].c,ci:this.ci,bot:false}];
    const used=[this.nick],n=U.clamp(this.settings.botCount,1,5);
    for(let i=0;i<n;i++){let nm=U.pick(BOTNAMES),g=0;
      while(used.indexOf(nm)>=0&&g++<30)nm=U.pick(BOTNAMES)+U.ri(1,99);
      used.push(nm);const ci=(this.ci+i+1)%6;
      roster.push({id:'b'+i,name:nm,color:PCOLORS[ci].c,ci:ci,bot:true});}
    this.myId='me';this._hostId='me';
    this.match=new Match(this.settings.map,this.settings,roster,false);
    this.match.localId='me';this.scene=this.match;this.view=null;this.resetMatchState();
    this.buildChips();this.clearFeed();this.show('game');
    toast('Arena hazır — '+roster.length+' dövüşçü.','ok');this.ctrlToast();},
  async createRoom(){
    this.ensureNick();
    if(!Net.available()){toast('Çevrimiçi modül yüklenemedi. Botlarla antrenman yapabilirsin.','err');return;}
    Net.close();this.setNet('connecting','BAĞLANIYOR');
    const code=newCode();
    try{
      await Net.host(code,COARSE?13000:10000);this.myId='host';this._hostId='host';
      this.lobby={code:code,isPublic:false,settings:Object.assign({},this.settings),auto:0,
        players:[{id:'host',name:this.nick,color:PCOLORS[this.ci].c,ci:this.ci,bot:false,host:true,ready:true}]};
      this.chat=[];this.pushChat(null,'Oda kuruldu. Kodu arkadaşlarına gönder: '+code,true);
      this.wireHost();this.setNet('online','ODA · '+code);this.show('lobby');this.renderLobby();
      Sound.play('ui');toast('Oda oluşturuldu: '+code,'ok');
    }catch(e){Net.close();this.setNet('off','HAZIR');
      toast('Oda kurulamadı. İnternetini kontrol edip tekrar dene.','err');}},
  async joinRoom(code){
    this.ensureNick();
    if(!code||code.length<4){toast('Geçerli bir oda kodu gir.','err');return;}
    if(!Net.available()){toast('Çevrimiçi modül yüklenemedi.','err');return;}
    Net.close();this.setNet('connecting','BAĞLANIYOR');
    try{
      await Net.join(code,COARSE?13000:10000);this.wireClient();
      Net.send({t:'join',v:PROTO,name:this.nick,ci:this.ci});
      this.setNet('online','ODA · '+code);toast('Odaya bağlanıldı: '+code,'ok');
    }catch(e){Net.close();this.setNet('off','HAZIR');
      toast(e&&e.message==='notfound'?'Bu kodla açık bir oda bulunamadı.':'Odaya bağlanılamadı. Kodu kontrol et.','err');}},
  async matchmake(){
    if(this.searching)return;
    this.ensureNick();
    if(!Net.available()){toast('Çevrimiçi sunucuya ulaşılamadı — botlarla maç başlatılıyor.','info');this.startOffline();return;}
    this.searching=true;this.searchCancel=false;
    $('searchModal').classList.add('show');$('searchLog').innerHTML='';$('blips').innerHTML='';
    $('searchStatus').textContent='HAVUZ TARANIYOR…';
    const t0=performance.now(),deadline=t0+11000;
    $('searchElapsed').textContent='0.0 sn';
    if(this._searchT)clearInterval(this._searchT);
    this._searchT=setInterval(()=>{$('searchElapsed').textContent=((performance.now()-t0)/1000).toFixed(1)+' sn';},100);
    const log=t=>{const d=document.createElement('div');d.textContent='› '+t;$('searchLog').appendChild(d);};
    const blip=i=>{const b=document.createElement('div');b.className='blip';
      const a=U.rand(0,6.28),r=U.rand(24,84);
      b.style.left=(100+Math.cos(a)*r)+'px';b.style.top=(100+Math.sin(a)*r)+'px';
      b.style.background=PCOLORS[i%6].c;b.style.color=PCOLORS[i%6].c;$('blips').appendChild(b);};
    log('Açık arenalar taranıyor…');this.setNet('connecting','ARANIYOR');
    const slots=[];for(let i=1;i<=12;i++)slots.push('PUB'+i);
    for(let i=slots.length-1;i>0;i--){const j=U.ri(0,i),t=slots[i];slots[i]=slots[j];slots[j]=t;}
    const probe=slots.slice(0,4);
    let joined=false;
    for(let i=0;i<probe.length;i++){
      if(this.searchCancel)return;
      if(performance.now()>deadline)break;
      $('searchStatus').textContent=probe[i]+' KONTROL EDİLİYOR…';
      try{await Net.join(probe[i],3000);
        if(this.searchCancel){Net.close();return;}
        this.wireClient();Net.send({t:'join',v:PROTO,name:this.nick,ci:this.ci});
        log(probe[i]+' bulundu, bağlanıldı.');blip(i);joined=true;break;
      }catch(e){Net.close();log(probe[i]+' boş.');}}
    if(this.searchCancel)return;
    if(!joined&&performance.now()<deadline){
      for(let i=0;i<probe.length;i++){
        if(this.searchCancel)return;
        if(performance.now()>deadline)break;
        try{await Net.host(probe[i],3600);this.myId='host';this._hostId='host';
          this.lobby={code:probe[i],isPublic:true,settings:Object.assign({},this.settings),auto:12,
            players:[{id:'host',name:this.nick,color:PCOLORS[this.ci].c,ci:this.ci,bot:false,host:true,ready:true}]};
          this.chat=[];this.wireHost();log('Yeni arena açıldı.');blip(0);
          this.setNet('online','HAVUZ');this.endSearch();
          this.show('lobby');this.renderLobby();this.startAutoTick();
          toast('Herkese açık arena açıldı. Botlar boş yerleri dolduracak.','info');return;
        }catch(e){Net.close();log(probe[i]+' alınamadı.');}}}
    if(this.searchCancel)return;
    if(joined){this.endSearch();this.setNet('online','HAVUZ');return;}
    this.endSearch();
    toast('Rakip bulunamadı — botlarla arena açılıyor.','info');
    this.startOffline();},
  startAutoTick(){
    if(this._autoT)clearInterval(this._autoT);
    this._autoT=setInterval(()=>{
      if(!this.lobby||!this.lobby.isPublic||!Net.isHost||this.screen!=='lobby'){
        clearInterval(this._autoT);this._autoT=null;return;}
      this.lobby.auto--;this.renderLobby();
      if(this.lobby.auto<=0){clearInterval(this._autoT);this._autoT=null;this.hostStart();}},1000);},
  startBg(){
    if(this._bgT)return;
    if(!(Net.mode==='online'&&Net.isHost&&this.match))return;
    this._bgTick=0;this._bgLast=performance.now();
    this._bgT=setInterval(()=>{
      if(!document.hidden||!this.match||this.screen!=='game'){this.stopBg();return;}
      const now=performance.now();
      const el=Math.min(0.25,(now-this._bgLast)/1000);this._bgLast=now;
      const n=Math.min(15,Math.max(1,Math.round(el/(1/60))));
      for(let i=0;i<n;i++)this.match.step(1/60);
      if(Net.conns.length){for(const ev of this.match.events)this.netOut.push(ev);
        if(this.netOut.length>240)this.netOut.splice(0,this.netOut.length-240);}
      this.handleEvents(this.match,false);
      this.match.fx.update(el,this.match.tiles);
      this._bgTick++;
      if(this._bgTick%2===0){const s=this.match.snapshot();s.e=this.netOut;this.netOut=[];Net.send(s);}
    },50);},
  stopBg(){if(this._bgT){clearInterval(this._bgT);this._bgT=null;}},
  showStall(){this._stall=true;$('stallOverlay').classList.add('show');this.setStallStatus('Deneniyor…');},
  hideStall(){this._stall=false;this._migrating=false;$('stallOverlay').classList.remove('show');
    this.setNet('online','ODA · '+(Net.code||''));},
  setStallStatus(t){$('stallStatus').textContent=t;},
  async handleStall(manual){
    if(this._migrating||this._reconnecting)return;
    this.showStall();
    const ok=await this.tryReconnect();
    if(!ok)this.onHostLost();},
  async tryReconnect(){
    if(this._reconnecting)return false;
    this._reconnecting=true;
    const code=(this.lobby&&this.lobby.code)||Net.code;
    if(!code){this._reconnecting=false;return false;}
    for(let i=0;i<3;i++){
      this.setStallStatus('Yeniden bağlanılıyor… ('+(i+1)+'/3)');
      try{
        const prev=this.myId;
        Net.close();await Net.join(code,4000);this.wireClient();
        Net.send({t:'join',v:PROTO,name:this.nick,ci:this.ci,prevId:prev});
        this._reconnecting=false;this.setStallStatus('Bağlandı, veri bekleniyor…');
        return true;
      }catch(e){await new Promise(r=>setTimeout(r,600));}}
    this._reconnecting=false;return false;},
  onHostLost(){
    if(this._migrating)return;this._migrating=true;
    const view=this.view;
    if(!view||!view.players.length){this._migrating=false;this.leaveAll(false);
      toast('Oda kapandı.','info');return;}
    const old=this._hostId;
    const cands=view.players.filter(p=>!p.bot&&p.id!==old).map(p=>p.id).sort();
    if(cands[0]===this.myId){this.setStallStatus('Oda sahibi devrediliyor…');this.becomeHost();}
    else{this.setStallStatus('Yeni oda sahibi bekleniyor…');this.rejoinAfterHandover();}},
  async becomeHost(){
    const view=this.view;if(!view){this._migrating=false;this.leaveAll(false);return;}
    const old=this._hostId;
    const roster=view.players.map(p=>({id:p.id,name:p.name,color:p.color,ci:p.ci,bot:p.bot||p.id===old}));
    const settings=safeSettings(this.settings);
    const code=(this.lobby&&this.lobby.code)||Net.code;
    Net.close();
    let ok=false;
    for(let i=0;i<5&&!ok;i++){
      this.setStallStatus('Oda devralınıyor… ('+(i+1)+'/5)');
      try{await Net.host(code,6000);ok=true;}catch(e){await new Promise(r=>setTimeout(r,700));}}
    if(!ok){this._migrating=false;toast('Oda devralınamadı.','err');this.leaveAll(false);return;}
    this.match=Match.fromView(view,settings,roster,this.myId);
    this.scene=this.match;this.view=null;this._hostId=this.myId;
    this.lobby={code:code,isPublic:code.indexOf('PUB')===0,settings:settings,auto:0,
      players:roster.filter(r=>!r.bot).map(r=>({id:r.id,name:r.name,color:r.color,ci:r.ci,bot:false,host:r.id===this.myId,ready:true}))};
    this.wireHost();this.buildChips();this.hideStall();this._migrating=false;
    this.setNet('online','ODA · '+code);this.startBg();
    toast('Oda sahibi artık sensin. Kod aynı: '+code,'ok',4500);
    const s=this.match.snapshot(true);s.e=[];Net.send(s);},
  async rejoinAfterHandover(){
    const code=(this.lobby&&this.lobby.code)||Net.code;
    await new Promise(r=>setTimeout(r,1600));
    for(let i=0;i<5;i++){
      this.setStallStatus('Yeni oda sahibine bağlanılıyor… ('+(i+1)+'/5)');
      try{
        const prev=this.myId;
        Net.close();await Net.join(code,4500);this.wireClient();
        Net.send({t:'join',v:PROTO,name:this.nick,ci:this.ci,prevId:prev});
        this._migrating=false;this.setStallStatus('Bağlandı, veri bekleniyor…');return;
      }catch(e){await new Promise(r=>setTimeout(r,900));}}
    this._migrating=false;toast('Odaya yeniden bağlanılamadı.','err');this.leaveAll(false);},
  wireHost(){
    Net.onData=(d,c)=>{
      if(!d||!d.t)return;
      if(d.t==='join'){
        if(!allow(c,'join',4,10000))return;
        if(d.v!==PROTO){try{c.send({t:'reject',msg:'Sürüm farklı — sayfayı yenile (Ctrl+F5).'});}catch(e){}
          setTimeout(()=>{try{c.close();}catch(e){}},300);return;}
        if(!this.lobby){try{c.send({t:'reject',msg:'Oda kapalı.'});}catch(e){}return;}
        const nm=safeName(d.name),ci=U.clamp(Math.round(U.num(d.ci)),0,5);
        const prevId=String(d.prevId||'').slice(0,24);
        const existing=prevId&&this.match&&this.match.byId(prevId);
        if(existing){
          c.__pid=prevId;existing.bot=false;existing.dc=false;existing.name=nm;existing.inputAt=performance.now();
          let lp=this.lobby.players.find(p=>p.id===prevId);
          if(!lp){lp={id:prevId,name:nm,color:existing.color,ci:existing.ci,bot:false,host:false,ready:true,conn:c};this.lobby.players.push(lp);}
          lp.conn=c;lp.name=nm;
          try{c.send({t:'welcome',v:PROTO,you:prevId,code:this.lobby.code,settings:this.lobby.settings,
            map:this.match.mapIdx,hostId:this.myId,roster:this.match.rosterMeta(),chat:this.chat.slice(-30),inMatch:true});}catch(e){}
          const s=this.match.snapshot(true);s.e=[];try{c.send(s);}catch(e){}
          Net.send({t:'roster',roster:this.match.rosterMeta()});
          this.pushChat(null,nm+' yeniden bağlandı.',true);this.broadcastLobby();
          if(this.screen==='lobby')this.renderLobby();return;}
        const humans=this.lobby.players.filter(p=>!p.bot).length;
        if(humans>=this.lobby.settings.maxPlayers){
          try{c.send({t:'reject',msg:'Oda dolu.'});}catch(e){}
          setTimeout(()=>{try{c.close();}catch(e){}},300);return;}
        const id='p'+U.uid(),free=this.pickFreeColor();
        const pl={id:id,name:nm,color:PCOLORS[free].c,ci:free,bot:false,host:false,ready:false,conn:c};
        c.__pid=id;
        if(this.match&&this.match.phase!=='matchend'){
          pl.ready=true;this.lobby.players.push(pl);
          const np=this.match.addPlayer({id:id,name:nm,color:pl.color,ci:free,bot:false});
          np.alive=false;np.pending=true;np.hp=0;
          try{c.send({t:'welcome',v:PROTO,you:id,code:this.lobby.code,settings:this.lobby.settings,map:this.match.mapIdx,
            hostId:this.myId,roster:this.match.rosterMeta(),chat:this.chat.slice(-30),inMatch:true});}catch(e){}
          this.pushChat(null,nm+' katıldı (sonraki turda girecek).',true);
          Net.send({t:'roster',roster:this.match.rosterMeta()});
        }else{
          this.lobby.players.push(pl);
          try{c.send({t:'welcome',v:PROTO,you:id,code:this.lobby.code,settings:this.lobby.settings,
            map:this.lobby.settings.map,hostId:this.myId,roster:this.roster(),chat:this.chat.slice(-30),inMatch:false});}catch(e){}
          this.pushChat(null,nm+' odaya katıldı.',true);}
        this.broadcastLobby();this.renderLobby();Sound.play('ui');
      }
      else if(d.t==='input'){
        if(!allow(c,'in',160,1000))return;
        const p=this.match&&this.match.byId(c.__pid);if(!p)return;
        const si=safeInput(d.i);if(!si)return;
        p.input=si;p.inputAt=performance.now();}
      else if(d.t==='chat'){
        if(!allow(c,'chat',4,5000))return;
        const pl=this.lobby&&this.lobby.players.find(x=>x.id===c.__pid);
        if(pl)this.pushChat(pl,String(d.text||'').replace(/[\u0000-\u001f]/g,'').slice(0,120),false);}
      else if(d.t==='ready'){const pl=this.lobby&&this.lobby.players.find(x=>x.id===c.__pid);
        if(pl){pl.ready=!!d.v;this.broadcastLobby();this.renderLobby();}}
      else if(d.t==='ping'){if(!allow(c,'ping',12,5000))return;try{c.send({t:'pong',ts:U.num(d.ts)});}catch(e){}}
      else if(d.t==='hpong'){const p=this.match&&this.match.byId(c.__pid);
        if(p)p.rtt=U.clamp(performance.now()-U.num(d.ts),0,600);}
      else if(d.t==='leave'){this.dropConn(c);}};
    Net.onClose=c=>this.dropConn(c);},
  pickFreeColor(){const used=(this.lobby?this.lobby.players:[]).map(p=>p.ci);
    for(let i=0;i<6;i++)if(used.indexOf(i)<0)return i;return U.ri(0,5);},
  dropConn(c){
    if(!this.lobby)return;const id=c.__pid;if(!id)return;
    if(c.__closed)return;c.__closed=true;
    const pl=this.lobby.players.find(p=>p.id===id);
    this.lobby.players=this.lobby.players.filter(p=>p.id!==id);
    if(this.match){const mp=this.match.byId(id);
      if(mp){mp.bot=true;mp.dc=true;mp.name=safeName(mp.name).slice(0,12)+' ⚠';}
      Net.send({t:'roster',roster:this.match.rosterMeta()});}
    if(pl)this.pushChat(null,pl.name+' ayrıldı.',true);
    this.broadcastLobby();if(this.screen==='lobby')this.renderLobby();},
  wireClient(){
    Net.onData=d=>{
      if(!d||!d.t)return;
      if(d.t==='welcome'){
        if(d.v!==PROTO){toast('Sunucu sürümü farklı — sayfayı yenile.','err');this.leaveAll(false);return;}
        this.myId=String(d.you||this.myId);this._hostId=String(d.hostId||'');
        this.settings=safeSettings(Object.assign({},this.settings,d.settings));
        const roster=safeRoster(d.roster);
        this.lobby={code:String(d.code||Net.code),isPublic:String(d.code||'').indexOf('PUB')===0,
          settings:this.settings,auto:0,players:roster};
        this.chat=Array.isArray(d.chat)?d.chat.slice(-40):[];this.renderChat();
        if(d.inMatch)this.enterClientMatch(U.clamp(d.map|0,0,2),this.settings,roster);
        else{this.show('lobby');this.renderLobby();}}
      else if(d.t==='lobby'){
        this.lobby=this.lobby||{code:Net.code};
        this.lobby.players=safeRoster(d.roster);
        this.lobby.settings=safeSettings(d.settings);
        this.lobby.auto=U.clamp(U.num(d.auto),0,60);
        this.settings=safeSettings(Object.assign({},this.settings,d.settings));
        const h=this.lobby.players.find(p=>p.host);if(h)this._hostId=h.id;
        if(this.screen==='lobby')this.renderLobby();
        this.syncSettingsUI();this.buildMapCards();}
      else if(d.t==='roster'){if(this.view){this.view.syncRoster(d.roster);this.buildChips();}
        const r=safeRoster(d.roster),h=r.find(p=>p.host);if(h)this._hostId=h.id;}
      else if(d.t==='chat'){if(d.m)this.chat.push(d.m);this.renderChat();}
      else if(d.t==='start'){this._hostId=String(d.hostId||this._hostId);
        this.enterClientMatch(U.clamp(d.map|0,0,2),safeSettings(d.settings),safeRoster(d.roster));}
      else if(d.t==='s'){if(this.view)this.view.push(d);}
      else if(d.t==='hping'){Net.send({t:'hpong',ts:U.num(d.ts)});}
      else if(d.t==='tolobby'){this.view=null;this.match=null;this.scene=null;
        this.lobby=this.lobby||{code:Net.code,isPublic:String(Net.code||'').indexOf('PUB')===0,settings:this.settings,auto:0,players:[]};
        this.lobby.players=safeRoster(d.roster);this.lobby.settings=safeSettings(d.settings);
        const h=this.lobby.players.find(p=>p.host);if(h)this._hostId=h.id;
        $('resultOverlay').classList.remove('show');this.hideStall();this.show('lobby');this.renderLobby();}
      else if(d.t==='pong'){Net.ping=Math.round(performance.now()-U.num(d.ts));Net._recv++;
        if(Net._sent>4)Net.loss=U.clamp((Net._sent-Net._recv)/Net._sent*100,0,100);}
      else if(d.t==='reject'){toast(d.msg||'Odaya girilemedi.','err');this.leaveAll(false);}
      else if(d.t==='closed'){this.showStall();this.onHostLost();}};
    Net.onClose=()=>{
      if(this.screen==='game'&&this.view){this.showStall();this.handleStall();}
      else if(this.screen!=='home'){toast('Bağlantı koptu.','err');this.leaveAll(false);}};},
  roster(){return this.lobby.players.map(p=>({id:p.id,name:p.name,color:p.color,ci:p.ci,bot:p.bot,host:p.host,ready:p.ready}));},
  broadcastLobby(){if(!Net.isHost||!this.lobby)return;
    Net.send({t:'lobby',roster:this.roster(),settings:this.lobby.settings,auto:this.lobby.auto});},
  hostStart(){
    if(!Net.isHost||!this.lobby)return;
    const S=safeSettings(this.lobby.settings),roster=this.roster(),humans=roster.length;
    let bots=Math.min(S.botCount,S.maxPlayers-humans);
    if(humans+bots<2)bots=Math.min(2-humans,S.maxPlayers-humans);
    const used=roster.map(r=>r.name);
    for(let i=0;i<bots;i++){
      let nm=U.pick(BOTNAMES),g=0;
      while(used.indexOf(nm)>=0&&g++<30)nm=U.pick(BOTNAMES)+U.ri(1,99);
      used.push(nm);
      let ci=0;const usedCi=roster.map(r=>r.ci);
      while(usedCi.indexOf(ci)>=0&&ci<5)ci++;
      roster.push({id:'b'+i,name:nm,color:PCOLORS[ci%6].c,ci:ci%6,bot:true,host:false,ready:true});}
    if(roster.length<2){toast('En az 2 dövüşçü gerekli. Bot sayısını artır.','err');return;}
    this.match=new Match(S.map,S,roster,false);this.match.localId=this.myId;this._hostId=this.myId;
    this.scene=this.match;this.view=null;this.resetMatchState();
    Net.send({t:'start',map:S.map,settings:S,hostId:this.myId,
      roster:roster.map(r=>({id:r.id,name:r.name,color:r.color,ci:r.ci,bot:r.bot}))});
    this.buildChips();this.clearFeed();this.show('game');
    if(this._autoT){clearInterval(this._autoT);this._autoT=null;}
    Sound.play('round');this.ctrlToast();
    if(this.touch)toast('Maç boyunca sekmeyi açık tut — oda sahibi sensin.','info',4200);},
  enterClientMatch(mapIdx,settings,roster){
    this.settings=safeSettings(Object.assign({},this.settings,settings));
    this.view=new ClientView(mapIdx,this.settings,roster);
    this.match=null;this.scene=this.view;this.resetMatchState();
    this.buildChips();this.clearFeed();this.show('game');this.ctrlToast();},
  backToLobby(){if(!Net.isHost)return;
    this.stopBg();this.match=null;this.scene=null;this.netOut=[];
    this.lobby.players=this.lobby.players.filter(p=>!p.dc);
    this.lobby.players.forEach(p=>{if(!p.bot)p.ready=p.host?true:false;});
    Net.send({t:'tolobby',roster:this.roster(),settings:this.lobby.settings});
    $('resultOverlay').classList.remove('show');this.show('lobby');this.renderLobby();},
  leaveAll(notify){
    if(Net.isHost&&Net.alive)Net.send({t:'closed'});
    if(!Net.isHost&&Net.alive)Net.send({t:'leave'});
    Net.close();this.stopBg();this.releaseWake();
    if(this._autoT){clearInterval(this._autoT);this._autoT=null;}
    this.endSearch();
    this.match=null;this.view=null;this.scene=null;this.lobby=null;this.paused=false;this.netOut=[];
    this._stall=false;this._migrating=false;this._reconnecting=false;
    $('resultOverlay').classList.remove('show');$('pauseOverlay').classList.remove('show');
    $('roundOverlay').classList.remove('show');$('stallOverlay').classList.remove('show');
    this.setNet('off','HAZIR');this.show('home');this.syncStats();
    if(notify)toast('Ana menüye dönüldü.','info');},
  renderLobby(){
    if(!this.lobby)return;
    const L=this.lobby,host=Net.isHost,S=L.settings,pub=L.code.indexOf('PUB')===0;
    $('lobbyCode').textContent=pub?'HAVUZ':L.code;
    $('btnCopy').style.display=pub?'none':'';$('btnShare').style.display=pub?'none':'';
    const box=$('slots');box.innerHTML='';
    const total=Math.max(S.maxPlayers,L.players.length);
    for(let i=0;i<total;i++){
      const p=L.players[i],d=document.createElement('div');
      d.className='slot'+(p?'':' empty');d.style.animationDelay=(i*0.04)+'s';
      if(p){
        const av=document.createElement('div');av.className='av';
        av.style.background='linear-gradient(150deg,'+safeColor(p.color)+','+safeColor(p.color)+'aa)';
        av.textContent=p.name.slice(0,1).toUpperCase();d.appendChild(av);
        const info=document.createElement('div');info.style.minWidth='0';info.style.flex='1';
        const nm=document.createElement('div');nm.className='nm';nm.textContent=p.name;info.appendChild(nm);
        const rl=document.createElement('div');rl.className='rl';
        rl.textContent=p.host?'ODA SAHİBİ':(p.id===this.myId?'SEN':(p.bot?'BOT':'OYUNCU'));
        info.appendChild(rl);d.appendChild(info);
        if(p.host){const b=document.createElement('span');b.className='badge b-host';b.textContent='HOST';d.appendChild(b);}
        else if(p.ready){const b=document.createElement('span');b.className='badge b-rdy';b.textContent='HAZIR';d.appendChild(b);}
        if(host&&!p.host){const k=document.createElement('button');k.className='kick';k.textContent='✕';
          k.onclick=()=>{if(p.conn){try{p.conn.send({t:'reject',msg:'Odadan çıkarıldın.'});
            setTimeout(()=>{try{p.conn.close();}catch(e){}},250);}catch(e){}}
            L.players=L.players.filter(x=>x!==p);this.broadcastLobby();this.renderLobby();};
          d.appendChild(k);}
      }else{
        const av=document.createElement('div');av.className='av';av.style.background='#182233';av.style.color='#4d5a70';
        av.textContent='+';d.appendChild(av);
        const info=document.createElement('div');
        info.innerHTML='<div class="nm" style="color:#66748c">Boş yuva</div><div class="rl">'+
          (i<L.players.length+S.botCount?'BOT DOLDURACAK':'BEKLENİYOR')+'</div>';
        d.appendChild(info);}
      box.appendChild(d);}
    const inMatch=this.match?this.match.players.length:L.players.length;
    $('slotCount').textContent='('+inMatch+'/'+S.maxPlayers+')';
    $('btnStart').style.display=host?'flex':'none';
    $('clientWait').style.display=host?'none':'block';
    $('hostOnlyNote').style.display=host?'none':'block';
    const me=L.players.find(p=>p.id===this.myId);
    if(me&&!host)$('btnReady').textContent=me.ready?'HAZIRIM ✓':'HAZIRIM';
    $('autoRow').style.display=(pub&&host)?'flex':'none';
    if(pub&&host){$('autoSec').textContent=Math.max(0,L.auto)+'s';
      $('autoBar').style.width=U.clamp(L.auto/12,0,1)*100+'%';
      $('startLabel').textContent='HEMEN BAŞLAT';}
    else $('startLabel').textContent='MAÇI BAŞLAT';
    $('lobbySettings').style.opacity=host?'1':'.6';
    $('lobbySettings').style.pointerEvents=host?'auto':'none';
    this.syncSettingsUI();},
  pushChat(p,text,sys){const m={n:p?p.name:null,c:p?safeColor(p.color):'#93a0b8',x:String(text).slice(0,160),s:!!sys};
    this.chat.push(m);if(this.chat.length>60)this.chat.shift();this.renderChat();
    if(Net.isHost)Net.send({t:'chat',m:m});},
  renderChat(){const log=$('chatLog');if(!log)return;log.innerHTML='';
    this.chat.slice(-40).forEach(m=>{const d=document.createElement('div');d.className='msg'+(m.s?' sys':'');
      if(m.s)d.textContent='· '+m.x;
      else{const b=document.createElement('b');b.style.color=safeColor(m.c);b.textContent=m.n+': ';
        d.appendChild(b);d.appendChild(document.createTextNode(m.x));}
      log.appendChild(d);});
    log.scrollTop=log.scrollHeight;},
  sendChat(){const v=$('chatInput').value.trim();if(!v)return;$('chatInput').value='';
    if(Net.isHost){const me=this.lobby.players.find(p=>p.id===this.myId);this.pushChat(me,v,false);}
    else Net.send({t:'chat',text:v});},
  buildChips(){const box=$('hudChips');box.innerHTML='';const sc=this.scene;if(!sc)return;
    sc.players.forEach(p=>{const d=document.createElement('div');
      d.className='pchip'+(p.id===this.myId?' me':'');d.dataset.pid=p.id;
      d.innerHTML='<div class="sq" style="background:'+safeColor(p.color)+'"></div><div class="info"><div class="n">'+esc(p.name)+
        '</div><div class="hpb"><i style="width:100%;background:'+safeColor(p.color)+'"></i></div></div><div class="sc">0</div>';
      box.appendChild(d);});},
  clearFeed(){$('killfeed').innerHTML='';},
  feed(html,color){const d=document.createElement('div');d.className='kf';d.innerHTML=html;
    if(color)d.style.borderColor=safeColor(color)+'66';
    $('killfeed').appendChild(d);
    while($('killfeed').children.length>5)$('killfeed').firstChild.remove();
    setTimeout(()=>{d.style.transition='opacity .4s,transform .4s';d.style.opacity='0';d.style.transform='translateX(20px)';
      setTimeout(()=>d.remove(),420);},5200);},
  cycleSpec(dir){const sc=this.scene;if(!sc)return;
    const alive=sc.players.filter(p=>p.alive);if(!alive.length)return;
    let i=alive.findIndex(p=>p.id===this.specTarget);
    i=(i+dir+alive.length)%alive.length;this.specTarget=alive[i].id;Sound.play('ui');},
  togglePause(){if(this.screen!=='game')return;
    this.paused=!this.paused;if(this.paused)Input.release();$('pauseOverlay').classList.toggle('show',this.paused);
    $('pauseNote').textContent=Net.mode==='online'?'Çevrimiçi maç menü açıkken de devam eder.':'Maç duraklatıldı.';
    this.syncSettingsUI();this.syncVol();Sound.play('ui');},
  syncHud(){
    const sc=this.scene;if(!sc)return;
    const me=sc.byId(this.myId);
    $('hudRound').textContent='TUR '+sc.round+' · HEDEF '+this.settings.wins;
    const rt=Math.max(0,Math.ceil(sc.roundTime)),tEl=$('hudTimer');
    if(sc.sudden){tEl.textContent='ANİ ÖLÜM';tEl.classList.add('warn');}
    else if(this.settings.roundTime>0){
      tEl.textContent=Math.floor(rt/60)+':'+String(rt%60).padStart(2,'0');tEl.classList.toggle('warn',rt<=10);}
    else{tEl.textContent='∞';tEl.classList.remove('warn');}
    $('hudPing').textContent=Net.mode==='online'
      ?(Net.isHost?('HOST · '+Net.conns.length+' kişi')
        :(Net.ping?Net.ping+' ms'+(Net._sent>4?' · %'+Math.round(Net.loss):''):'…'))
      :'BOT MAÇI';
    document.querySelectorAll('.pchip').forEach(d=>{const p=sc.byId(d.dataset.pid);if(!p)return;
      d.classList.toggle('dead',!p.alive);
      d.querySelector('.hpb i').style.width=U.clamp(p.hp,0,100)+'%';
      d.querySelector('.sc').textContent=p.score;});
    if(me){
      $('selfHp').textContent=Math.max(0,Math.round(me.hp));
      $('selfHpBar').style.width=U.clamp(me.hp,0,100)+'%';
      $('selfHpBar').style.background=me.hp>55?'linear-gradient(90deg,#9dff3c,#4fd11a)':
        (me.hp>26?'linear-gradient(90deg,#ffb020,#ff7a18)':'linear-gradient(90deg,#ff3b30,#a01810)');
      const mw=me.weapon&&WEAPONS[me.weapon]?WEAPONS[me.weapon]:null;
      $('selfWpn').textContent=mw?mw.n:'YUMRUK';
      $('selfAmmo').textContent=mw?(me.ammo+' / '+mw.ammo):'∞';
      $('selfAmmo').style.color=mw&&me.ammo<=0?'#ff3b30':'#ffb020';}
    const dead=me&&!me.alive;
    $('specBar').classList.toggle('show',!!dead&&sc.phase!=='matchend');
    $('selfCard').style.display=dead?'none':'flex';
    if(dead){
      if(!sc.players.some(p=>p.id===this.specTarget&&p.alive)){
        const a=sc.players.find(p=>p.alive);this.specTarget=a?a.id:null;}
      const t=sc.byId(this.specTarget);
      $('specName').textContent=t?t.name:'—';$('specName').style.color=t?safeColor(t.color):'#fff';}
    let near=null;
    if(me&&me.alive){for(const k of sc.pickups){
      if(k.kind==='weapon'&&(k.ammo<=0||!WEAPONS[k.w]))continue;
      if(Math.hypot(k.x-me.x,k.y-(me.y-26))<58){near=k;break;}}}
    const isEmpty=!!(me&&me.alive&&me.weapon&&me.ammo<=0);
    const hint=$('hint'),key=this.touch?'AL':'E';
    if(near){hint.textContent=key+' · '+(near.kind==='health'?'CAN PAKETİ AL':WEAPONS[near.w].n+' AL');hint.classList.add('show');}
    else if(isEmpty){hint.textContent=key+' · SİLAHI FIRLAT';hint.classList.add('show');}
    else hint.classList.remove('show');
    const tPick=$('tPick');if(tPick)tPick.classList.toggle('lit',!!near||isEmpty);
    if(this.screen==='lobby'&&!Net.isHost&&!this._lobbyWarned&&performance.now()-this._lobbyAt>180000){
      this._lobbyWarned=true;$('waitText').textContent='Oda sahibi hâlâ başlatmadı — sohbete yazabilirsin.';}},
  updateOverlays(){
    const sc=this.scene;if(!sc)return;
    const ro=$('roundOverlay');
    if(sc.phase==='countdown'&&!this._stall){ro.classList.add('show');
      $('roundTitle').textContent='TUR '+sc.round;
      $('roundSub').textContent=sc.round===1?'HAZIR OL':'YENİ TUR';
      $('roundCd').textContent=Math.max(1,Math.ceil(sc.phaseT));}
    else if(sc.phase==='roundend'&&!this._stall){ro.classList.add('show');
      const w=sc.byId(sc.winner);
      $('roundTitle').textContent=w?(w.name.toUpperCase()+' KAZANDI'):'BERABERE';
      $('roundSub').textContent='SONRAKİ TUR';
      $('roundCd').textContent=Math.max(1,Math.ceil(sc.phaseT));}
    else ro.classList.remove('show');
    if(sc.phase==='matchend'&&this.lastPhase!=='matchend')this.showResults();
    this.lastPhase=sc.phase;},
  showResults(){
    const sc=this.scene;
    const list=sc.players.slice().sort((a,b)=>b.score-a.score||b.kills-a.kills||a.deaths-b.deaths);
    const win=sc.byId(sc.matchWinner)||list[0];
    $('resSub').textContent='MAÇ BİTTİ · '+sc.round+' TUR';
    $('resTitle').textContent=(win?win.name.toUpperCase():'—')+' KAZANDI';
    const box=$('resList');box.innerHTML='';
    list.forEach((p,i)=>{const d=document.createElement('div');
      d.className='rrow'+(win&&p.id===win.id?' win':'');
      d.innerHTML='<div class="pl">'+(i+1)+'</div><div class="nm"><span style="width:10px;height:10px;border-radius:3px;background:'+
        safeColor(p.color)+';display:inline-block"></span>'+esc(p.name)+(p.id===this.myId?' <span style="color:#9dff3c;font-size:10px">(SEN)</span>':'')+
        '</div><div class="vv" style="color:#ffb020">'+p.score+'<small>TUR</small></div>'+
        '<div class="vv" style="color:#9dff3c">'+p.kills+'<small>NAKAVT</small></div>'+
        '<div class="vv" style="color:#ff5a3c">'+p.deaths+'<small>ÖLÜM</small></div>'+
        '<div class="vv" style="color:#22e0ff">'+Math.round(p.dmg)+'<small>HASAR</small></div>';
      box.appendChild(d);});
    const client=Net.mode==='online'&&!Net.isHost;
    $('btnRematch').textContent=client?'ODAYI BEKLİYOR…':(Net.mode==='online'?'ODAYA DÖN / YENİ MAÇ':'TEKRAR OYNA');
    $('btnRematch').disabled=client;
    $('resultOverlay').classList.add('show');
    const me=sc.byId(this.myId);
    if(me){const raw=STORE.get('stats',{});
      const st={m:U.num(raw.m),w:U.num(raw.w),k:U.num(raw.k),b:U.num(raw.b)};
      st.m++;st.k+=me.kills;const won=win&&win.id===this.myId;
      if(won)st.w++;this.streak=won?this.streak+1:0;st.b=Math.max(st.b,this.streak);
      STORE.set('stats',st);this.syncStats();Sound.play(won?'win':'lose');}},
  handleEvents(sc,audible){
    const fx=sc.fx;
    for(const e of sc.events){
      if(!e||!e.t)continue;
      const dist=Math.hypot((e.x!==undefined?U.num(e.x):this.gameView.x)-this.gameView.x,
                            (e.y!==undefined?U.num(e.y):this.gameView.y)-this.gameView.y);
      const vol=audible?U.clamp(1-dist/1300,0.12,1):0;
      const pan=audible?U.clamp(((e.x!==undefined?U.num(e.x):this.gameView.x)-this.gameView.x)/700,-1,1):0;
      switch(e.t){
        case 'shot':{const w=WEAPONS[e.w];if(!w)break;
          fx.add({x:e.x,y:e.y,vx:0,vy:0,life:0.07,max:0.07,c:'#fff3c4',r:13,type:'flash',g:0,drag:1});
          for(let i=0;i<5;i++){const a=U.num(e.a)+U.rand(-0.4,0.4);
            fx.add({x:e.x,y:e.y,vx:Math.cos(a)*U.rand(120,340),vy:Math.sin(a)*U.rand(120,340),
              life:0.16,max:0.16,c:w.c,r:2.2,type:'spark',g:200,drag:0.9});}
          fx.smoke(e.x,e.y,2,'#8b8f99');
          if(audible){Sound.play(w.snd,vol,pan);
            fx.shake=Math.min(1,fx.shake+(e.w==='shotgun'?0.34:e.w==='rocket'?0.42:0.12));}
          break;}
        case 'hit':fx.burst(e.x,e.y,7,'#ff2e88',260,0.4,'spark',700);
          fx.text(e.x,e.y-10,'-'+e.d,e.kind==='boom'?'#ff7a18':'#ff5a3c',e.d>25?21:16);
          if(audible){Sound.play('hit',vol*0.9,pan);fx.shake=Math.min(1,fx.shake+0.08);}break;
        case 'punch':fx.burst(e.x,e.y,e.hit?10:4,e.hit?'#ffb020':'#6b7280',e.hit?280:120,0.28,'spark',400);
          if(e.hit)fx.ring(e.x,e.y,34,'#ffb020',0.24);
          if(audible)Sound.play('punch',vol*(e.hit?1:0.5),pan);break;
        case 'boom':fx.ring(e.x,e.y,U.num(e.r)*1.15,'#ffb020',0.5);fx.ring(e.x,e.y,U.num(e.r)*0.7,'#ff5a3c',0.34);
          fx.burst(e.x,e.y,34,'#ff7a18',560,0.7,'spark',600);fx.burst(e.x,e.y,16,'#ffd479',320,0.5,'spark',300);
          fx.smoke(e.x,e.y,16,'#4a4f5a');
          fx.add({x:e.x,y:e.y,vx:0,vy:0,life:0.14,max:0.14,c:'#ffd9a0',r:70,type:'flash',g:0,drag:1});
          if(audible){Sound.play('boom',vol,pan);fx.shake=Math.min(1.4,fx.shake+0.85);fx.flash=0.7;}break;
        case 'kill':{
          const vp=sc.byId(e.v),kb=(e.kb!==undefined)?U.num(e.kb):U.rand(-3,-0.2);
          if(vp)fx.corpse(vp,Math.cos(kb)*220,-320);
          fx.burst(e.x,e.y,22,'#ff2e88',420,0.7,'spark',800);fx.smoke(e.x,e.y,6,'#3a3f4a');
          if(audible){Sound.play('death',vol,pan);fx.shake=Math.min(1.2,fx.shake+0.3);}
          const kn=e.kn?('<span style="color:'+safeColor(e.kc)+'">'+esc(e.kn)+'</span>'):'<span style="color:#66748c">ARENA</span>';
          const icon=e.kind==='boom'?'💥':(e.kind==='punch'?'👊':(e.kind==='pit'?'🕳':'🔫'));
          this.feed(kn+'<span class="ar">'+icon+'</span><span style="color:'+safeColor(e.vc)+'">'+esc(e.vn)+'</span>',e.kc);
          if(e.v===this.myId)this.specTarget=(e.k&&e.k!==this.myId)?e.k:null;break;}
        case 'pick':if(WEAPONS[e.w]){fx.ring(e.x,e.y,30,safeColor(e.c),0.3);fx.text(e.x,e.y-16,WEAPONS[e.w].n,safeColor(e.c),14);}
          if(audible)Sound.play('pickup',vol,pan);break;
        case 'heal':fx.ring(e.x,e.y,30,'#9dff3c',0.34);fx.text(e.x,e.y-16,'+38','#9dff3c',18);
          if(audible)Sound.play('pickup',vol,pan);break;
        case 'disarm':fx.text(e.x,e.y,'SİLAH DÜŞTÜ!','#ffb020',14);break;
        case 'throw':if(audible)Sound.play('throw',vol,pan);break;
        case 'empty':if(audible)Sound.play('empty',vol*0.7,pan);break;
        case 'jump':fx.burst(e.x,e.y,4,'#8b96ad',90,0.22,'spark',300);if(audible)Sound.play('jump',vol*0.5,pan);break;
        case 'land':fx.burst(e.x,e.y,5,'#6b7280',110,0.24,'spark',400);if(audible)Sound.play('land',vol*0.5,pan);break;
        case 'roll':fx.smoke(e.x,e.y-10,4,'#8b96ad');if(audible)Sound.play('roll',vol*0.6,pan);break;
        case 'spark':fx.burst(e.x,e.y,4,safeColor(e.c),180,0.22,'spark',600);break;
        case 'spawn':fx.ring(e.x,e.y,26,safeColor(e.c),0.34);break;
        case 'tick':if(audible)Sound.play('tick',0.9,0);break;
        case 'go':if(audible)Sound.play('round',1,0);break;
        case 'round':if(audible&&e.n>1)Sound.play('round',0.8,0);break;
        case 'sudden':if(audible){Sound.play('lose',0.8,0);toast('Süre doldu — ANİ ÖLÜM!','err');}break;
        case 'roundwin':if(audible)toast(e.n+' turu kazandı.','ok');break;
        case 'draw':if(audible)toast('Tur berabere bitti.','info');break;}}
    sc.events.length=0;},
  updateCamera(view,sc,cw,ch,dt,followId){
    const alive=sc.players.filter(p=>p.alive);
    let tx=WW/2,ty=WH/2,needW=1000,needH=620;
    const landscapeMob=this.touch&&cw>ch&&ch<=540;
    const me=followId?sc.byId(followId):null;
    const focus=(me&&me.alive)?me:(this.specTarget?sc.byId(this.specTarget):null);
    if(focus&&focus.alive){
      let en=null,ed=1e9;
      for(const p of alive){if(p===focus)continue;const d=Math.hypot(p.x-focus.x,p.y-focus.y);if(d<ed){ed=d;en=p;}}
      tx=focus.x+(en?U.clamp((en.x-focus.x)*0.22,-170,170):0);
      ty=(focus.y-(landscapeMob?36:44))+(en?U.clamp((en.y-focus.y)*0.18,-110,110):0);
      needW=U.clamp((en?ed:400)+(landscapeMob?580:640),landscapeMob?780:860,1500);
      needH=U.clamp((en?Math.abs(en.y-focus.y):0)+(landscapeMob?440:520),landscapeMob?420:480,landscapeMob?780:900);
    }else if(alive.length){
      let x1=1e9,x2=-1e9,y1=1e9,y2=-1e9;
      for(const p of alive){x1=Math.min(x1,p.x);x2=Math.max(x2,p.x);y1=Math.min(y1,p.y);y2=Math.max(y2,p.y);}
      tx=(x1+x2)/2;ty=(y1+y2)/2-40;
      needW=U.clamp(x2-x1+620,900,1620);needH=U.clamp(y2-y1+480,520,940);}
    const minScale=this.touch?0.44:0.26;
    const scale=U.clamp(Math.min(cw/needW,ch/needH),minScale,1.5);
    const halfW=cw/(2*scale),halfH=ch/(2*scale),maxY=WH+(sc.map.pit?150:40);
    tx=(WW>halfW*2)?U.clamp(tx,halfW,WW-halfW):WW/2;
    ty=(maxY>halfH*2)?U.clamp(ty,halfH,maxY-halfH):maxY/2;
    if(!Number.isFinite(tx))tx=WW/2;
    if(!Number.isFinite(ty))ty=WH/2;
    if(!Number.isFinite(view.x))view.x=tx;
    if(!Number.isFinite(view.y))view.y=ty;
    if(!Number.isFinite(view.scale)||view.scale<=0)view.scale=scale;
    view.x=U.lerp(view.x,tx,1-Math.pow(0.0016,dt));
    view.y=U.lerp(view.y,ty,1-Math.pow(0.0016,dt));
    view.scale=U.lerp(view.scale,scale,1-Math.pow(0.02,dt));},
  resize(){
    const dpr=this.dpr();
    const ac=$('attract');let w=window.innerWidth,h=window.innerHeight;
    ac.width=Math.max(1,Math.floor(w*dpr));ac.height=Math.max(1,Math.floor(h*dpr));
    ac.__cw=w;ac.__ch=h;ac.__dpr=dpr;
    const gc=$('game'),r=gc.getBoundingClientRect();
    w=Math.max(1,r.width||window.innerWidth);h=Math.max(1,r.height||(window.innerHeight-44));
    gc.width=Math.max(1,Math.floor(w*dpr));gc.height=Math.max(1,Math.floor(h*dpr));
    gc.__cw=w;gc.__ch=h;gc.__dpr=dpr;}
};
