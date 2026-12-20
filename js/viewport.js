(function(){
  var root=document.documentElement, busy=false;
  function viz(){
    if(busy) return;            /* kendi tetiklediği resize'ı tekrar işlemesin */
    busy=true;
    try{
      var vv=window.visualViewport;
      var h=vv?vv.height:window.innerHeight;
      var t=vv?vv.offsetTop:0;
      var w=vv?vv.width:window.innerWidth;
      root.style.setProperty('--vvh',Math.round(h)+'px');
      root.style.setProperty('--vvt',Math.round(t)+'px');
      root.style.setProperty('--vvw',Math.round(w)+'px');
      window.dispatchEvent(new Event('resize'));
    }catch(e){}
    busy=false;
  }
  if(window.visualViewport){
    visualViewport.addEventListener('resize',viz);
    visualViewport.addEventListener('scroll',viz);
  }
  window.addEventListener('resize',viz);
  window.addEventListener('orientationchange',function(){setTimeout(viz,250);});
  viz();
  try{
    var icon="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' fill='%23080b11'/%3E%3Cpath d='M20 4 34 12v16L20 36 6 28V12z' fill='none' stroke='%23ffb020' stroke-width='2.5'/%3E%3Cpath d='M13 24c0-6 3-9 7-9s7 2 7 7-3 8-7 8-7-2-7-6z' fill='%23ff7a18'/%3E%3C/svg%3E";
    var man={name:"DROP OR DIE",short_name:"DROP OR DIE",display:"standalone",orientation:"landscape",
      background_color:"#080b11",theme_color:"#080b11",start_url:".",
      icons:[{src:icon,sizes:"any",type:"image/svg+xml",purpose:"any"}]};
    var l=document.createElement('link');l.rel='manifest';
    l.href=URL.createObjectURL(new Blob([JSON.stringify(man)],{type:'application/manifest+json'}));
    document.head.appendChild(l);
  }catch(e){}
  window.addEventListener('load',function(){
    setTimeout(function(){
      var iOS=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
      var b=document.getElementById('btnFull');
      if(b&&iOS){ b.onclick=function(){ if(window.toast) toast('iPhone tam ekran: paylaş (□↑) → "Ana Ekrana Ekle", sonra ana ekran simgesinden aç.','info',6500); }; }
      viz();
    },400);
  });
})();
