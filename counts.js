(() => {
  const panel=document.getElementById('analytics-choice');
  // Fail closed on outdated pages and on non-production origins.
  if(!panel||!['https://nthplace.com','https://www.nthplace.com'].includes(location.origin))return;
  const night=['/night-shift/','/night-shift/index.html'].includes(location.pathname);
  const home=['/','/index.html','/circuit-studio/','/circuit-studio/index.html'].includes(location.pathname);
  const tool=['/ai-slop-detector/','/ai-slop-detector/index.html'].includes(location.pathname);
  const study=location.pathname==='/review-test/';
  const answer=location.pathname.startsWith('/notes/');
  const key='nthplace.analytics.v1',day=()=>Math.floor(Date.now()/86400000);
  const signal=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1';
  const settings=[...document.querySelectorAll('[data-privacy]')];
  const allow=document.getElementById('analytics-allow');
  const decline=document.getElementById('analytics-decline');
  const status=document.getElementById('analytics-info');
  const live=document.getElementById('analytics-live');
  const share=document.getElementById('analytics-review');
  const exclude=document.getElementById('exclude-browser');
  const notice=document.getElementById('exclude-info');
  let memory='',opener,blocked=false;
  function excluded(){
    try{return blocked||localStorage.getItem(key)==='excluded'}catch{return blocked}
  }
  function choice(){
    let value;
    try{value=localStorage.getItem(key)}catch{value=memory}
    if(!value)return '';
    const [action,expiry]=value.split('|');
    return ['yes','no','stats'].includes(action)&&Number(expiry)>day()&&Number(expiry)<=day()+180?action:'';
  }
  function save(value){
    memory=value+'|'+(day()+180);
    try{localStorage.setItem(key,memory);return true}catch{
      try{localStorage.removeItem(key)}catch{}
      return false
    }
  }
  const enabled=()=>!excluded()&&!signal()&&['yes','stats'].includes(choice());
  const groups={
    chatgpt:['chatgpt.com','chat.openai.com'],claude:['claude.ai'],gemini:['gemini.google.com'],
    copilot:['copilot.microsoft.com'],grok:['grok.com'],
    github:['github.com'],google:['google.com'],bing:['bing.com'],perplexity:['perplexity.ai'],
    reddit:['reddit.com','redd.it'],x:['x.com','twitter.com','t.co'],
    youtube:['youtube.com','youtu.be'],meta:['instagram.com','facebook.com','meta.com']
  };
  const refKey='nthplace.ref.v1';
  let category;
  function source(){
    if(category)return category;
    category='direct';
    try{
      const ref=document.referrer;
      const utm=new URLSearchParams(location.search);
      if(utm.get('utm_source')==='x'&&['circuit01','nightshift'].includes(utm.get('utm_campaign')))category='x';
      else if(ref){
        const host=new URL(ref).hostname;
        if(['nthplace.com','www.nthplace.com'].includes(host)){
          category='internal';
          const prior=sessionStorage.getItem(refKey);
          if(Object.hasOwn(groups,prior)||['direct','other'].includes(prior))category=prior;
        }else{
          category=Object.keys(groups).find(k=>groups[k].some(d=>host===d||host.endsWith('.'+d)))||'other';
        }
      }else{
        const tag=new URLSearchParams(location.search).get('utm_source')?.toLowerCase();
        category=['chatgpt','claude','gemini','copilot','grok','perplexity'].find(k=>groups[k].includes(tag))||'direct';
      }
    }catch{}
    try{sessionStorage.setItem(refKey,category)}catch{}
    return category;
  }
  const sent=new Set();
  const marks=['first_scan','first_transfer','study1'];
  function fresh(k){
    try{return localStorage.getItem('nthplace.circuit01.'+k)!=='1'}catch{return false}
  }
  function mark(k){
    try{localStorage.setItem('nthplace.circuit01.'+k,'1');return true}catch{return false}
  }
  function first(k){if(enabled()&&fresh(k)&&mark(k))count(k)}
  if(study){
    window.studyEvent=event=>{if(['study_start','study_finish'].includes(event))count(event)};
    window.submitStudy=values=>{
      if(!enabled()||!fresh('study1')||values.length!==7||!values.every(Number.isInteger)||!mark('study1'))return false;
      fetch('https://nthplace-counts.dancinggiraffe256.chatgpt.site/v2/study',{
        method:'POST',body:'web|study1|'+values.join(','),mode:'no-cors',credentials:'omit',keepalive:true,referrerPolicy:'origin'
      }).catch(()=>{});
      return true;
    };
  }
  function count(event){
    if(!enabled()||(!night&&!home&&!tool&&!answer&&!study)||sent.has(event))return;
    if(event!=='windows')sent.add(event);
    fetch('https://nthplace-counts.dancinggiraffe256.chatgpt.site/v2/count',{
      method:'POST',body:'web|'+event+'|'+source(),mode:'no-cors',credentials:'omit',
      keepalive:true,referrerPolicy:'origin'
    }).catch(()=>{});
  }
  if(tool){
    // One contribution per page. Never pass the report or snippet to this function.
    let contributed=false;
    window.shareReview=(score,flags)=>{
      if(contributed||!enabled()||choice()!=='stats'||!Number.isInteger(score)||score<0||score>100)return;
      if(typeof flags!=='string'||flags.length!==4||!/^[01]{4}$/.test(flags))return;
      const band=score<50?'0_49':score<70?'50_69':score<85?'70_84':score<95?'85_94':'95_100';
      contributed=true;
      fetch('https://nthplace-counts.dancinggiraffe256.chatgpt.site/v2/review',{
        method:'POST',body:'web|range_'+band+'|'+flags,mode:'no-cors',credentials:'omit',
        keepalive:true,referrerPolicy:'origin'
      }).catch(()=>{});
    };
  }
  if(tool)window.countTool=event=>{
    if(!['tool_sample','tool_scan','tool_copy','tool_demo','tool_download','tool_error'].includes(event))return;
    if(['tool_copy','tool_demo','tool_download'].includes(event)&&!sent.has('tool_scan'))return;
    count(event);
    if(event==='tool_scan')first('first_scan');
  };
  let pending=false;
  document.addEventListener('click',async e=>{
    if(answer&&e.target.closest('a[href="/ai-slop-detector/"]'))count('answer_tool');
    const link=e.target.closest('a[download]');
    if(link?.pathname!=='/download/Nthplace-Circuit-Studio-0.1.0-x64.exe'||!enabled()||e.defaultPrevented||e.ctrlKey||e.shiftKey||e.metaKey||e.altKey)return;
    e.preventDefault();
    if(pending)return;
    pending=true;
    const fromScan=tool&&sent.has('tool_scan');
    count('windows');
    const original=Array.from(link.childNodes);
    link.textContent='Preparing installer…';
    try{
      const response=await fetch(link.href,{credentials:'omit',signal:AbortSignal.timeout(120000)});
      if(response.status!==200)throw Error();
      const data=await response.arrayBuffer();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
      if(hash!=='8256e78c2cd22bc82b1519aa72878427a5fa5685ed5a13d75871c2dcd86d38ab'){window.alert('Installer verification failed. Please reload and try again.');return}
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}));
      a.download=link.pathname.split('/').pop();
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      count('transfer');first('first_transfer');
      if(fromScan)count('scan_transfer');
    }catch{
      // Native link fallback stays unmeasured.
      const a=document.createElement('a');a.href=link.href;a.download='';a.click();
    }finally{pending=false;link.replaceChildren(...original)}
  });
  function update(force=false){
    if(signal()&&['yes','stats'].includes(choice()))save('no');
    const active=enabled();
    allow.disabled=signal()||excluded();
    if(share){share.checked=active&&choice()==='stats';share.disabled=allow.disabled}
    if(exclude){
      exclude.textContent=excluded()?'Remove browser exclusion':'Exclude this browser';
      notice.textContent=blocked?'This tab is excluded. Storage is unavailable.':excluded()?'This browser is excluded from website analytics.':'Browser exclusion is off.';
    }
    status.textContent=excluded()?'This browser is excluded. Change this on the Privacy Policy page.':signal()?'Off because your browser sends a privacy signal.':active?'Analytics are on. Choose Decline to stop future counts.':'Analytics are off.';
    for(const b of settings){b.hidden=false;b.textContent='Privacy settings · '+(active?'on':'off')}
    panel.hidden=!force&&(!night&&!home&&!tool&&!answer&&!study||excluded()||signal()||!!choice());
    if(!active){
      if(signal()||excluded()||!choice())for(const k of marks)try{localStorage.removeItem('nthplace.circuit01.'+k)}catch{}
      category=undefined;
      try{sessionStorage.removeItem(refKey)}catch{}
    }else if(night){count('ns_view');exposure()}else if(home||tool||answer||study)count(study?'study_view':tool?'tool_view':answer?'answer_view':'visit');
  }
  for(const b of settings)b.onclick=()=>{
    opener=b;update(true);panel.scrollIntoView({block:'nearest'});decline.focus({preventScroll:true});
  };
  function select(value){
    if(excluded()){panel.hidden=true;return}
    if(value!=='no'&&signal()){update(true);return}
    if(value==='no')for(const k of marks)try{localStorage.removeItem('nthplace.circuit01.'+k)}catch{}
    const stored=save(value);
    update();panel.hidden=true;
    live.textContent=(enabled()?'Analytics on.':'Analytics off.')+(stored?' Change this in Privacy settings.':' Your browser could not save this choice.');
    if(opener){opener.focus();opener=null}
  }
  allow.onclick=()=>select(share?.checked?'stats':'yes');decline.onclick=()=>select('no');
  if(exclude){
    function optOut(){
      memory='';
      try{localStorage.setItem(key,'excluded')}catch{blocked=true}
      sent.clear();update();
    }
    exclude.onclick=()=>{
      if(!excluded()){optOut();return}
      blocked=false;save('no');update();
    };
    if(location.hash==='#exclude-this-browser'){
      optOut();
      notice.scrollIntoView({block:'center'});
      history.replaceState(null,'',location.pathname+'#browser-exclusion');
    }
  }
  let visible=false,exposure=()=>{};
  if(night){
    const variant=document.querySelector('#email').dataset.variant;
    exposure=()=>{if(visible&&!document.hidden)count('ns_offer_'+variant)};
    const engage=()=>count('ns_play');
    document.querySelector('#strength').addEventListener('input',engage);
    document.addEventListener('click',e=>{
      if(e.target.closest('nav button,#again,#random,#play'))engage();
      if(e.target.closest('#issue'))count('ns_suggest');
      if(e.target.closest('#email')){
        count('ns_offer_'+variant);count('ns_mail_'+variant);
        if(sent.has('ns_play'))count('ns_play_mail');
      }
    });
    if('IntersectionObserver' in window)new IntersectionObserver(([v])=>{
      visible=v.intersectionRatio>=0.5;exposure();
    },{threshold:[0,0.5]}).observe(document.querySelector('#email'));
    document.addEventListener('visibilitychange',exposure);
  }
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null){sent.clear();update()}});
  window.addEventListener('pageshow',e=>{if(e.persisted)update()});
  update();
})();
