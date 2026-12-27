/* Community map — local boundary and village data, Leaflet + OpenStreetMap tiles. */
(() => {
  'use strict';
  const data = window.OryninCommunityGeo;
  const villages = data.villages;
  const lang = () => document.documentElement.lang === 'en' ? 'en' : 'uk';
  const t = (uk, en) => lang() === 'en' ? en : uk;
  const name = village => village[lang()];
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normal = s => s.toLocaleLowerCase().normalize('NFKC').replace(/[’'ʼ\-\s]/g, '');
  let active = null;
  function villageButton(v) {
    return '<button class="gm-village" type="button" data-gm-village="'+v.id+'" aria-pressed="false"><span class="gm-list-dot'+(v.id==='orynin'?' gm-centre':'')+'" aria-hidden="true"></span><span>'+esc(name(v))+(v.id==='orynin'?'<small>'+t('Адміністративний центр','Community centre')+'</small>':'')+'</span><span class="gm-arrow" aria-hidden="true">›</span></button>';
  }
  function render(){
    return '<section id="community-map" class="gm-panel" data-no-translate aria-labelledby="gm-heading">'+
      '<div class="gm-header"><div><h2 id="gm-heading">'+t('Мапа Оринінської громади','Map of the Orynin community')+'</h2><p>'+t('17 сіл · 231,3 км² · Кам’янець-Подільський район','17 villages · 231.3 km² · Kamianets-Podilskyi district')+'</p></div>'+
      '<div class="gm-actions"><button class="gm-tool" id="gm-reset" type="button" title="'+t('Показати межі громади','Fit the whole community')+'">⌖ '+t('Уся громада','Whole community')+'</button><button class="gm-tool" id="gm-fullscreen" type="button" aria-pressed="false">⛶ '+t('На весь екран','Fullscreen')+'</button></div></div>'+
      '<div class="gm-layout"><div class="gm-mapwrap"><div class="gm-map" id="gm-map" aria-label="'+t('Інтерактивна мапа 17 сіл Оринінської громади','Interactive map of the 17 villages of the Orynin community')+'"></div><p id="gm-loading" class="gm-loading" role="status">'+t('Завантажуємо мапу громади…','Loading the community map…')+'</p><div class="gm-map-status" id="gm-status" role="status" hidden></div></div>'+
      '<aside class="gm-sidebar"><label for="gm-search" class="gm-searchlabel">'+t('Знайти село','Find a village')+'</label><input type="search" id="gm-search" class="gm-search" placeholder="'+t('Введіть назву…','Enter a name…')+'" autocomplete="off">'+
      '<div class="gm-villages" id="gm-villages" aria-label="'+t('Усі 17 сіл','All 17 villages')+'">'+villages.map(villageButton).join('')+'</div><p class="gm-empty" id="gm-empty" hidden>'+t('Село не знайдено.','No villages found.')+'</p><div class="gm-selection" id="gm-selection" aria-live="polite">'+t('Натисніть на мітку або назву села.','Select a marker or village name.')+'</div></aside></div>'+
      '<div class="gm-footer"><div class="gm-legend"><span><i class="gm-legend-boundary"></i>'+t('Межа громади','Community boundary')+'</span><span><i class="gm-legend-center"></i>'+t('Оринін — центр','Orynin — centre')+'</span><span><i class="gm-legend-marker"></i>'+t('Села громади','Member villages')+'</span></div>'+
      '<div class="gm-sources">'+t('Межі й підкладка: ','Boundary and base map: ')+'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a> · <a href="https://www.openstreetmap.org/relation/12334237" target="_blank" rel="noopener">'+t('контур OSM','OSM boundary')+'</a> · <a href="https://decentralization.gov.ua/newgromada/4777" target="_blank" rel="noopener">'+t('офіційний склад','official directory')+'</a> · <a href="community-map-data.js" target="_blank" rel="noopener">'+t('геодані (ODbL)','geodata (ODbL)')+'</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">'+t('Виправити мапу','Report map issue')+'</a><br>'+t('Межі довідкові, не кадастрові. Назви й центри сіл звірені з відкритими джерелами.','Boundaries are for reference, not cadastral use. Village names and centre points are drawn from public sources.')+'</div></div></section>';
  }
  const villageLink = v => '#villages/'+v.id;
  function directions(v){return 'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(v.lat+','+v.lon);}
  function popup(v){
    return '<div class="gm-popup"><strong>'+esc(name(v))+'</strong><span>'+t(v.id==='orynin'?'Адміністративний центр':'Оринінська територіальна громада',v.id==='orynin'?'Community centre':'Orynin territorial community')+'</span><a class="gm-popup-link" href="'+villageLink(v)+'">'+t('Сторінка села','Village page')+' →</a><a class="gm-popup-route" href="'+directions(v)+'" target="_blank" rel="noopener">'+t('Прокласти маршрут','Get directions')+' ↗</a></div>';
  }
  function choose(st,v,zoom){
    if(active!==st)return;
    st.selected=v.id;
    st.root.querySelectorAll('[data-gm-village]').forEach(b=>{
      const chosen=b.dataset.gmVillage===v.id;b.setAttribute('aria-pressed',String(chosen));b.classList.toggle('gm-selected',chosen);
    });
    const info=st.root.querySelector('#gm-selection');
    info.innerHTML='<strong>'+esc(name(v))+'</strong><a href="'+villageLink(v)+'">'+t('Відкрити сторінку села','Open village page')+' →</a>';
    if(!st.map){st.pending=v;start(st);return;}
    st.markers.forEach((m,key)=>{const el=m.getElement();if(el)el.classList.toggle('gm-pin-selected',key===v.id);m.setZIndexOffset(key===v.id?800:key==='orynin'?300:0);});
    const marker=st.markers.get(v.id);
    if(zoom){st.map.setView([v.lat,v.lon],14,{animate:false});}
    marker.openPopup();
    scheduleLabels(st);
  }
  // Place permanent settlement labels around the actual map points while avoiding
  // overlapping names, markers and viewport edges. All 17 markers remain clickable.
  function labels(st){
    if(active!==st||!st.map)return;
    const size=st.map.getSize(), points=villages.map(v=>({v,p:st.map.latLngToContainerPoint([v.lat,v.lon])}));
    const boxes=points.map(({p})=>({x:p.x-9,y:p.y-9,w:18,h:18}));
    const overlap=(a,b)=>a.x<b.x+b.w+3&&a.x+a.w+3>b.x&&a.y<b.y+b.h+3&&a.y+a.h+3>b.y;
    const order=[...points].sort((a,b)=>Number(b.v.id===st.selected)-Number(a.v.id===st.selected)||Number(b.v.id==='orynin')-Number(a.v.id==='orynin')||a.v.uk.length-b.v.uk.length);
    order.forEach(({v,p})=>{
      const el=st.markers.get(v.id).getElement();if(!el)return;
      const label=el.querySelector('.gm-pin-label');if(!label)return;
      label.style.visibility='hidden';
      if(p.x<4||p.x>size.x-4||p.y<4||p.y>size.y-4)return;
      const w=label.offsetWidth,h=label.offsetHeight;
      const options=[[12,-h/2],[-w-12,-h/2],[-w/2,-h-12],[-w/2,12],[10,-h-9],[-w-10,9],[10,9],[-w-10,-h-9]];
      for(const [x,y] of options){
        const b={x:p.x+x,y:p.y+y,w,h};
        if(b.x<7||b.y<7||b.x+b.w>size.x-7||b.y+b.h>size.y-22||boxes.some(a=>overlap(b,a)))continue;
        label.style.left=(x+9)+'px';label.style.top=(y+9)+'px';label.style.visibility='visible';boxes.push(b);break;
      }
    });
  }
  function scheduleLabels(st){if(st.labelFrame)cancelAnimationFrame(st.labelFrame);st.labelFrame=requestAnimationFrame(()=>{st.labelFrame=0;labels(st);});}
  function fit(st){if(!st.map)return;st.map.closePopup();st.selected=null;st.markers.forEach((m,key)=>{m.getElement()?.classList.remove('gm-pin-selected');m.setZIndexOffset(key==='orynin'?300:0);});st.root.querySelectorAll('[data-gm-village]').forEach(b=>{b.classList.remove('gm-selected');b.setAttribute('aria-pressed','false');});st.root.querySelector('#gm-selection').textContent=t('Натисніть на мітку або назву села.','Select a marker or village name.');st.map.fitBounds(st.boundary.getBounds(),{padding:[42,42],maxZoom:13,animate:false});scheduleLabels(st);}
  function start(st){
    if(active!==st||st.map||st.started)return;
    st.started=true;st.observer?.disconnect();
    const L=window.L;
    const el=st.root.querySelector('#gm-map'), loading=st.root.querySelector('#gm-loading'),status=st.root.querySelector('#gm-status');
    if(!L){loading.textContent=t('Мапа тимчасово недоступна. Відкрийте потрібне село зі списку.','Map temporarily unavailable. Open a village from the list.');st.started=false;return;}
    try {
      const map=st.map=L.map(el,{zoomSnap:0.25,zoomDelta:0.5,minZoom:9,maxZoom:19,scrollWheelZoom:false,zoomControl:false,attributionControl:true,keyboard:true});
      map.attributionControl.setPrefix(false);
      L.control.zoom({position:'topleft',zoomInTitle:t('Збільшити','Zoom in'),zoomOutTitle:t('Зменшити','Zoom out')}).addTo(map);
      L.control.scale({position:'bottomleft',imperial:false,metric:true,maxWidth:125}).addTo(map);
      let loaded=0,errors=0;
      const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',referrerPolicy:'strict-origin-when-cross-origin',updateWhenIdle:true,keepBuffer:1});
      tiles.on('loading',()=>{loaded=0;errors=0;});
      tiles.on('tileload',()=>{loaded++;status.hidden=true;});
      tiles.on('tileerror',()=>{errors++;});
      tiles.on('load',()=>{if(errors&&!loaded){status.textContent=t('Картографічна підкладка тимчасово недоступна. Межі та села залишаються на мапі.','Base map temporarily unavailable. Boundaries and villages remain visible.');status.hidden=false;}});
      tiles.addTo(map);
      st.boundary=L.geoJSON(data.boundary,{interactive:false,style:()=>({color:'#22684c',weight:3,opacity:.98,fillColor:'#4c9d69',fillOpacity:.10,lineJoin:'round'})}).addTo(map);
      villages.forEach(v=>{
        const marker=L.marker([v.lat,v.lon],{title:name(v),alt:name(v),keyboard:true,riseOnHover:true,zIndexOffset:v.id==='orynin'?300:0,icon:L.divIcon({className:'gm-pin'+(v.id==='orynin'?' gm-pin-centre':''),html:'<span class="gm-pin-dot"></span><span class="gm-pin-label">'+esc(name(v))+'</span>',iconSize:[18,18],iconAnchor:[9,9],popupAnchor:[0,-13]})}).addTo(map);
        marker.bindPopup(popup(v),{maxWidth:230,minWidth:148,closeButton:true,autoPanPadding:[18,18]});
        marker.on('click',()=>choose(st,v,false));st.markers.set(v.id,marker);
      });
      map.on('moveend zoomend resize',()=>scheduleLabels(st));
      loading.hidden=true;
      fit(st);
      if(st.pending){const p=st.pending;st.pending=null;choose(st,p,true);}
      if(window.ResizeObserver){st.sizer=new ResizeObserver(()=>{if(active===st&&st.map){st.map.invalidateSize({pan:false,debounceMoveend:true});scheduleLabels(st);}});st.sizer.observe(el);}
    }catch(e){if(st.map){try{st.map.remove();}catch{}st.map=null;}loading.hidden=false;loading.textContent=t('Не вдалося завантажити мапу. Скористайтеся списком сіл.','Could not load the map. Use the village list.');st.started=false;}
  }
  function mount(){
    const root=document.getElementById('community-map');if(!root)return;
    if(active&&active.root===root)return;
    unmount();
    const st=active={root,map:null,started:false,markers:new Map(),selected:null,pending:null,observer:null,sizer:null,labelFrame:0};
    const search=root.querySelector('#gm-search');
    search.addEventListener('input',()=>{const q=normal(search.value.trim());let count=0;root.querySelectorAll('[data-gm-village]').forEach(b=>{const v=villages.find(x=>x.id===b.dataset.gmVillage);const visible=normal(v.uk+' '+v.en).includes(q);b.hidden=!visible;if(visible)count++;});root.querySelector('#gm-empty').hidden=count!==0;});
    root.querySelector('#gm-villages').addEventListener('click',ev=>{const btn=ev.target.closest('[data-gm-village]');if(!btn)return;const v=villages.find(x=>x.id===btn.dataset.gmVillage);if(v)choose(st,v,true);});
    root.querySelector('#gm-reset').addEventListener('click',()=>{st.pending=null;if(st.map)fit(st);else start(st);});
    const fs=root.querySelector('#gm-fullscreen');
    fs.hidden=!document.fullscreenEnabled||!root.requestFullscreen;
    fs.addEventListener('click',async()=>{try{if(document.fullscreenElement===root)await document.exitFullscreen();else await root.requestFullscreen();}catch{}});
    st.fullscreenChange=()=>{const full=document.fullscreenElement===root;fs.textContent=full?'✕ '+t('Вийти з повного екрана','Exit fullscreen'):'⛶ '+t('На весь екран','Fullscreen');fs.setAttribute('aria-pressed',String(full));if(st.map){st.map.invalidateSize({pan:false});scheduleLabels(st);}};
    document.addEventListener('fullscreenchange',st.fullscreenChange);
    if('IntersectionObserver' in window){st.observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))start(st);},{rootMargin:'150px 0px',threshold:0.01});st.observer.observe(root.querySelector('.gm-mapwrap'));}
    else start(st);
  }
  function unmount(){const st=active;if(!st)return;active=null;st.observer?.disconnect();st.sizer?.disconnect();if(st.labelFrame)cancelAnimationFrame(st.labelFrame);document.removeEventListener('fullscreenchange',st.fullscreenChange);if(st.map)try{st.map.remove();}catch{};}
  window.OryninCommunityMap={render,mount,unmount};
})();
