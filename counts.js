// Aggregate categories only. No cookies, identifiers or query parameters.
(() => {
  if (!['https://nthplace.com','https://www.nthplace.com'].includes(location.origin) ||
      !['/', '/index.html','/ai-slop-detector/','/ai-slop-detector/index.html'].includes(location.pathname) ||
      navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;
  const groups = {
    github:['github.com'], google:['google.com'], bing:['bing.com'], perplexity:['perplexity.ai'],
    reddit:['reddit.com','redd.it'], x:['x.com','twitter.com','t.co'],
    youtube:['youtube.com','youtu.be'], meta:['instagram.com','facebook.com','meta.com']
  };
  let source = 'direct';
  if (document.referrer) {
    try {
      const host = new URL(document.referrer).hostname;
      source = ['nthplace.com','www.nthplace.com'].includes(host)?'internal':Object.keys(groups).find(key => groups[key].some(d => host === d || host.endsWith('.' + d))) || 'other';
    } catch { source = 'other'; }
  }
  function count(event) {
    fetch('https://nthplace-counts.dancinggiraffe256.chatgpt.site/v1/count', {
      method:'POST', body:'web|' + event + '|' + source, mode:'no-cors', credentials:'omit',
      keepalive:true, referrerPolicy:'origin'
    }).catch(() => {});
  }
  if(location.pathname.startsWith('/ai-slop-detector/')){
    const allowed=new Set(['tool_view','tool_sample','tool_scan','tool_copy','tool_demo','tool_download','tool_error']);
    const sent=new Set();
    window.countTool=event=>{
      if(!allowed.has(event)||sent.has(event))return;
      if(['tool_copy','tool_demo','tool_download'].includes(event)&&!sent.has('tool_scan'))return;
      sent.add(event);count(event)
    };
    window.countTool('tool_view');
  }else count('visit');
  document.addEventListener('click', e => {
    const link = e.target.closest('a[href]');
    if (link?.pathname === '/download/Nthplace-Circuit-Studio-0.1.0-x64.exe') count('windows');
  });
})();
