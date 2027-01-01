(() => {
  'use strict';
  const root=document.documentElement;
  let generation=0;
  function watch(client){
    async function check(){
      const ticket=++generation;
      root.classList.remove('orynin-club-open');
      try {
        const {data,error}=await client.auth.getSession();
        if(error||!data.session?.user||ticket!==generation)return;
        const r=await client.rpc('orynin_club_access');
        if(ticket===generation&&!r.error&&r.data===true)root.classList.add('orynin-club-open');
      } catch {} // Fail closed even when the migration has yet to be applied.
    }
    client.auth.onAuthStateChange(event=>{
      if(event==='INITIAL_SESSION')return;
      ++generation;root.classList.remove('orynin-club-open');
      if(event!=='SIGNED_OUT')setTimeout(check,0);
    });
    window.addEventListener('pageshow',e=>{if(e.persisted)check()});
    check();
  }
  window.OryninClubNav={watch};
  // Reuse the existing client. Avoid loading the SDK just for signed-out visitors.
  if(window.OryninInitiatives){
    const key='orynin-community-auth-v1';
    let started=false;
    function maybeStart(){
      if(started)return;
      try{if(!localStorage.getItem(key))return}catch{return}
      started=true;
      window.OryninInitiatives.getClient().then(watch).catch(()=>{started=false});
    }
    window.addEventListener('storage',e=>{if(e.key===key)maybeStart()});
    window.addEventListener('pageshow',maybeStart);
    maybeStart();
  }
})();
