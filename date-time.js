/* Explicit Ukrainian date and 24-hour controls, independent of browser locale. */
(() => {
'use strict';
const t=(uk,en)=>window.OryninI18n?.lang==='en'?en:uk;
const E=(tag,cls='',txt)=>{const el=document.createElement(tag);el.className=cls;if(txt!==undefined)el.textContent=txt;return el};
const pad=n=>String(n).padStart(2,'0');
let serial=0;
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv'}).format(new Date());
function validISO(s){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||Number(s.slice(0,4))<1900)return '';
 const d=new Date(s+'T00:00:00Z');
 return !isNaN(d)&&d.toISOString().slice(0,10)===s?s:'';
}
function fromDisplay(s){
 const m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);
 return m?validISO(m[3]+'-'+m[2]+'-'+m[1]):'';
}
const toDisplay=s=>validISO(s)?s.slice(8)+'.'+s.slice(5,7)+'.'+s.slice(0,4):'';
function field(label,control,cls){
 if(!control.dataset.oryninDateTime){const l=E('label',cls,label);l.append(control);return l}
 const wrap=E('div',cls),l=E('label','',label);l.htmlFor=control.dataset.primaryId;l.id=control.dataset.primaryId+'-label';control.setAttribute('aria-labelledby',l.id);wrap.append(l,control);return wrap;
}
function date(options={}){
 let min=options.min||'',max=options.max||'',required=!!options.required,month='',opened=false;
 const root=E('div','orynin-date-control'),line=E('div','orynin-date-line'),input=E('input','orynin-date-text');
 root.dataset.oryninDateTime='date';root.setAttribute('role','group');input.id='orynin-date-'+(++serial);root.dataset.primaryId=input.id;
 input.type='text';input.inputMode='numeric';input.placeholder=t('ДД.ММ.РРРР','DD.MM.YYYY');input.maxLength=10;input.autocomplete='off';input.required=required;
 const toggle=E('button','orynin-date-toggle',t('Календар','Calendar'));toggle.type='button';toggle.setAttribute('aria-expanded','false');
 const panel=E('div','orynin-date-panel');panel.hidden=true;panel.id=input.id+'-calendar';toggle.setAttribute('aria-controls',panel.id);line.append(input,toggle);root.append(line,panel);
 function validate(){
   const value=fromDisplay(input.value);let msg='';
   if(input.value&&!value)msg=t('Вкажіть правильну дату у форматі ДД.ММ.РРРР.','Enter a valid date in DD.MM.YYYY format.');
   else if(value&&min&&value<min)msg=t('Дата не може бути раніше ','Date must not be before ')+toDisplay(min)+'.';
   else if(value&&max&&value>max)msg=t('Дата не може бути пізніше ','Date must not be after ')+toDisplay(max)+'.';
   input.setCustomValidity(msg);return value;
 }
 function setValue(value){input.value=toDisplay(value);validate();if(opened){month=(fromDisplay(input.value)||min||today()).slice(0,7);draw()}}
 function close(){opened=false;panel.hidden=true;toggle.setAttribute('aria-expanded','false')}
 function open(){
   opened=true;panel.hidden=false;toggle.setAttribute('aria-expanded','true');
   let date=fromDisplay(input.value)||today();if(min&&date<min)date=min;if(max&&date>max)date=max;month=date.slice(0,7);draw();
 }
 function button(text,fn,cls=''){let b=E('button',cls,text);b.type='button';b.addEventListener('click',fn);return b}
 function draw(){
   const [y,m]=month.split('-').map(Number),start=new Date(Date.UTC(y,m-1,1)),last=new Date(Date.UTC(y,m,0)).getUTCDate();
   const shift=delta=>{const d=new Date(Date.UTC(y,m-1+delta,1));month=d.toISOString().slice(0,7);draw()};
   const prev=button('‹',()=>shift(-1),'orynin-date-arrow'),next=button('›',()=>shift(1),'orynin-date-arrow');prev.setAttribute('aria-label',t('Попередній місяць','Previous month'));next.setAttribute('aria-label',t('Наступний місяць','Next month'));
   prev.disabled=min?month<=min.slice(0,7):month<='1900-01';next.disabled=max?month>=max.slice(0,7):month>='2099-12';
   const header=E('div','orynin-date-head');header.append(prev,E('strong','',new Intl.DateTimeFormat(t('uk-UA','en-GB'),{month:'long',year:'numeric',timeZone:'UTC'}).format(start)),next);
   const grid=E('div','orynin-date-grid');
   for(const d of t('Пн Вт Ср Чт Пт Сб Нд','Mo Tu We Th Fr Sa Su').split(' '))grid.append(E('span','orynin-date-weekday',d));
   for(let i=0;i<(start.getUTCDay()+6)%7;i++)grid.append(E('span'));
   const selected=fromDisplay(input.value);
   for(let n=1;n<=last;n++){
     const iso=month+'-'+pad(n),b=button(String(n),()=>{setValue(iso);close();input.dispatchEvent(new Event('change',{bubbles:true}));input.focus()},'orynin-date-day');
     b.disabled=!!((min&&iso<min)||(max&&iso>max));b.setAttribute('aria-label',toDisplay(iso));b.setAttribute('aria-pressed',String(iso===selected));if(iso===today())b.classList.add('orynin-date-today');grid.append(b)
   }
   panel.replaceChildren(header,grid);
 }
 input.addEventListener('input',()=>{
   const raw=input.value,caret=input.selectionStart??raw.length,at=raw.slice(0,caret).replace(/\D/g,'').length;
   let digits=raw.replace(/\D/g,'').slice(0,8);input.value=[digits.slice(0,2),digits.slice(2,4),digits.slice(4,8)].filter(Boolean).join('.');
   if(caret<raw.length){let pos=0,count=0;while(pos<input.value.length&&count<at){if(/\d/.test(input.value[pos]))count++;pos++}try{input.setSelectionRange(pos,pos)}catch{}}
   validate();
 });
 input.addEventListener('paste',ev=>{const raw=ev.clipboardData?.getData('text/plain')?.trim();if(validISO(raw||'')){ev.preventDefault();setValue(raw);input.dispatchEvent(new Event('change',{bubbles:true}))}});
 input.addEventListener('change',validate);
 toggle.addEventListener('click',()=>opened?close():open());
 root.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&opened){ev.preventDefault();close();toggle.focus()}});
 root.addEventListener('focusout',ev=>{if(opened&&ev.relatedTarget&&!root.contains(ev.relatedTarget))close()});
 Object.defineProperties(root,{
  value:{get:()=>fromDisplay(input.value),set:setValue},
  min:{get:()=>min,set:v=>{min=v||'';validate();if(opened)open()}},
  max:{get:()=>max,set:v=>{max=v||'';validate();if(opened)open()}},
  required:{get:()=>required,set:v=>{required=!!v;input.required=required;validate()}},
  name:{get:()=>input.name,set:v=>{input.name=v}},
 });
 root.focus=()=>input.focus();setValue(options.value||'');return root;
}
function time(options={}){
 let required=!!options.required;
 const root=E('div','orynin-time-control');root.dataset.oryninDateTime='time';root.setAttribute('role','group');
 const hour=E('select','orynin-time-hour'),minute=E('select','orynin-time-minute');
 hour.id='orynin-time-'+(++serial);root.dataset.primaryId=hour.id;
 hour.setAttribute('aria-label',t('Година (00–23)','Hour (00–23)'));minute.setAttribute('aria-label',t('Хвилини (00–59)','Minutes (00–59)'));
 function opts(el,n,label){const placeholder=E('option','',label);placeholder.value='';el.append(placeholder);for(let i=0;i<n;i++){const o=E('option','',pad(i));o.value=pad(i);el.append(o)}}
 opts(hour,24,t('Година','Hour'));opts(minute,60,t('Хвилини','Minute'));
 root.append(hour,E('span','orynin-time-colon',':'),minute);
 function validate(){hour.required=minute.required=required;hour.setCustomValidity(!hour.value&&minute.value?t('Оберіть годину.','Choose an hour.'):'');minute.setCustomValidity(hour.value&&!minute.value?t('Оберіть хвилини.','Choose minutes.'):'')}
 function get(){return hour.value&&minute.value?hour.value+':'+minute.value:''}
 function set(v){const m=/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(v||'');hour.value=m?m[1]:'';minute.value=m?m[2]:'';validate()}
 hour.addEventListener('change',()=>{if(hour.value&&!minute.value)minute.value='00';if(!hour.value&&!required)minute.value='';validate()});minute.addEventListener('change',validate);
 Object.defineProperties(root,{value:{get,set},required:{get:()=>required,set:v=>{required=!!v;validate()}},name:{get:()=>hour.name,set:v=>{hour.name=v?String(v)+'-hour':'';minute.name=v?String(v)+'-minute':''}}});
 root.focus=()=>hour.focus();set(options.value||'');return root;
}
window.OryninDateTime={date,time,field,fromDisplay,toDisplay};
})();