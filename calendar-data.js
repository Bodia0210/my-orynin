(() => {
  'use strict';
  const fixed = [
    [1,1,'holiday','Новий рік','New Year’s Day','New Year'],
    [3,8,'holiday','Міжнародний жіночий день','International Women’s Day'],
    [5,1,'holiday','День праці','Labour Day'],
    [5,8,'holiday','День пам’яті та перемоги над нацизмом у Другій світовій війні','Day of Remembrance and Victory over Nazism'],
    [6,28,'holiday','День Конституції України','Constitution Day of Ukraine'],
    [7,15,'holiday','День Української Державності','Ukrainian Statehood Day'],
    [8,24,'holiday','День незалежності України','Independence Day of Ukraine'],
    [10,1,'holiday','День захисників і захисниць України','Defenders of Ukraine Day'],
    [12,25,'holiday','Різдво Христове','Christmas Day'],
    [1,22,'memory','День Соборності України','Unity Day of Ukraine'],
    [1,27,'memory','День пам’яті жертв Голокосту','Holocaust Remembrance Day'],
    [1,29,'memory','День пам’яті Героїв Крут','Remembrance of the Heroes of Kruty'],
    [2,20,'memory','День Героїв Небесної Сотні','Heavenly Hundred Heroes Day'],
    [2,24,'memory','Річниця початку повномасштабного вторгнення Росії в Україну','Anniversary of Russia’s full-scale invasion of Ukraine'],
    [4,18,'culture','День пам’яток історії та культури','Day of Historical and Cultural Monuments'],
    [4,26,'memory','День пам’яті Чорнобильської катастрофи','Chornobyl Remembrance Day'],
    [5,9,'culture','День Європи','Europe Day'],
    [6,4,'memory','День вшанування пам’яті дітей, які загинули внаслідок збройної агресії РФ проти України','Remembrance of children killed in Russia’s war against Ukraine'],
    [8,23,'culture','День Державного Прапора України','National Flag Day'],
    [8,29,'memory','День пам’яті захисників України','Remembrance of Ukraine’s Defenders'],
    [10,27,'culture','День української писемності та мови','Ukrainian Writing and Language Day'],
    [11,9,'culture','День працівників культури та майстрів народного мистецтва','Culture Workers and Folk Artists Day'],
    [11,21,'memory','День Гідності та Свободи','Dignity and Freedom Day'],
    [12,6,'culture','День Збройних Сил України','Armed Forces Day'],
    [12,7,'culture','День місцевого самоврядування','Local Self-Government Day'],
    [12,14,'memory','День вшанування учасників ліквідації наслідків аварії на ЧАЕС','Remembrance of Chornobyl response workers']
  ];
  const iso = d => d.toISOString().slice(0,10);
  const utc = (y,m,d) => new Date(Date.UTC(y,m-1,d));
  const plus = (d,n) => new Date(d.getTime()+86400000*n);
  const eachDay = (start,end) => {const a=[];for(let d=new Date(start+'T00:00:00Z');iso(d)<=end;d=plus(d,1))a.push(iso(d));return a;};
  const today = () => {
    const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
    return p.year+'-'+p.month+'-'+p.day;
  };
  function nth(y,m,weekday,n){
    const d=utc(y,m,1);
    return plus(d,(weekday-d.getUTCDay()+7)%7+7*(n-1));
  }
  // Julian paschal calculation shifted to the Gregorian civil date (1900–2099).
  function easter(y){
    const a=y%4,b=y%7,c=y%19,d=(19*c+15)%30,e=(2*a+4*b-d+34)%7;
    return plus(utc(y,Math.floor((d+e+114)/31),(d+e+114)%31+1),13);
  }
  function year(y){
    const rows=fixed.map(([m,d,category,uk,en])=>({date:iso(utc(y,m,d)),category,uk,en,village:'all',official:true}));
    const add=(date,category,uk,en)=>rows.push({date:iso(date),category,uk,en,village:'all',official:true});
    const p=easter(y);
    add(p,'holiday','Великдень (східна пасхалія)','Easter (Eastern tradition)');
    add(plus(p,49),'holiday','Трійця (східна пасхалія)','Pentecost (Eastern tradition)');
    add(nth(y,5,0,2),'culture','День матері','Mother’s Day');
    add(nth(y,5,4,3),'culture','День вишиванки','Vyshyvanka Day');
    add(nth(y,11,6,4),'memory','День пам’яті жертв голодоморів','Holodomor Remembrance Day');
    return rows.sort((a,b)=>a.date.localeCompare(b.date));
  }
  function range(start,end){
    const result=[];
    for(let y=Number(start.slice(0,4));y<=Number(end.slice(0,4));y++)result.push(...year(y).filter(x=>x.date>=start&&x.date<=end));
    return result;
  }
  const weekend=date=>[0,6].includes(new Date(date+'T00:00:00Z').getUTCDay());
  window.OryninCalendarData={iso,utc,plus,today,eachDay,year,range,weekend};
})();
