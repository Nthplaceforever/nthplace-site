(() => {
  const panel=document.getElementById('analytics-choice');
  // Fail closed on outdated pages and on non-production origins.
  if(!panel||!['https://nthplace.com','https://www.nthplace.com'].includes(location.origin))return;
  const home=['/','/index.html'].includes(location.pathname);
  const tool=['/ai-slop-detector/','/ai-slop-detector/index.html'].includes(location.pathname);
  const answer=location.pathname.startsWith('/notes/');
  const key='nthplace.analytics.v1',day=()=>Math.floor(Date.now()/86400000);
  const signal=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1';
  const settings=[...document.querySelectorAll('[data-privacy]')];
  const allow=document.getElementById('analytics-allow');
  const decline=document.getElementById('analytics-decline');
  const status=document.getElementById('analytics-info');
  const live=document.getElementById('analytics-live');
  let memory='',opener;
  function choice(){
    let value;
    try{value=localStorage.getItem(key)}catch{value=memory}
    if(!value)return '';
    const [action,expiry]=value.split('|');
    return ['yes','no'].includes(action)&&Number(expiry)>day()&&Number(expiry)<=day()+180?action:'';
  }
  function save(value){
    memory=value+'|'+(day()+180);
    try{localStorage.setItem(key,memory);return true}catch{
      try{localStorage.removeItem(key)}catch{}
      return false
    }
  }
  const enabled=()=>!signal()&&choice()==='yes';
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
      if(ref){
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
  function count(event){
    if(!enabled()||(!home&&!tool&&!answer)||sent.has(event))return;
    if(event!=='windows')sent.add(event);
    fetch('https://nthplace-counts.dancinggiraffe256.chatgpt.site/v2/count',{
      method:'POST',body:'web|'+event+'|'+source(),mode:'no-cors',credentials:'omit',
      keepalive:true,referrerPolicy:'origin'
    }).catch(()=>{});
  }
  if(tool)window.countTool=event=>{
    if(!['tool_sample','tool_scan','tool_copy','tool_demo','tool_download','tool_error'].includes(event))return;
    if(['tool_copy','tool_demo','tool_download'].includes(event)&&!sent.has('tool_scan'))return;
    count(event);
  };
  document.addEventListener('click',e=>{
    if(answer&&e.target.closest('a[href="/ai-slop-detector/"]'))count('answer_tool');
    const link=e.target.closest('a[download]');
    if(link?.pathname==='/download/Nthplace-Circuit-Studio-0.1.0-x64.exe')count('windows');
  });
  function update(force=false){
    if(signal()&&choice()==='yes')save('no');
    const active=enabled();
    allow.disabled=signal();
    status.textContent=signal()?'Off because your browser sends a privacy signal.':active?'Analytics are on. Choose Decline to stop future counts.':'Analytics are off.';
    for(const b of settings){b.hidden=false;b.textContent='Privacy settings · '+(active?'on':'off')}
    panel.hidden=!force&&(!home&&!tool&&!answer||signal()||!!choice());
    if(!active){
      category=undefined;
      try{sessionStorage.removeItem(refKey)}catch{}
    }else if(home||tool||answer)count(tool?'tool_view':answer?'answer_view':'visit');
  }
  for(const b of settings)b.onclick=()=>{
    opener=b;update(true);panel.scrollIntoView({block:'nearest'});decline.focus({preventScroll:true});
  };
  function select(value){
    if(value==='yes'&&signal()){update(true);return}
    const stored=save(value);
    update();panel.hidden=true;
    live.textContent=(enabled()?'Analytics on.':'Analytics off.')+(stored?' Change this in Privacy settings.':' Your browser could not save this choice.');
    if(opener){opener.focus();opener=null}
  }
  allow.onclick=()=>select('yes');decline.onclick=()=>select('no');
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null){sent.clear();update()}});
  window.addEventListener('pageshow',e=>{if(e.persisted)update()});
  update();
})();
