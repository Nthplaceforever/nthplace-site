// Aggregate categories only. No cookies, identifiers or query parameters.
(() => {
  if (!['https://nthplace.com','https://www.nthplace.com'].includes(location.origin) ||
      !['/', '/index.html'].includes(location.pathname) ||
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
      source = Object.keys(groups).find(key => groups[key].some(d => host === d || host.endsWith('.' + d))) || 'other';
    } catch { source = 'other'; }
  }
  function count(event) {
    fetch('https://nthplace-counts.dancinggiraffe256.chatgpt.site/v1/count', {
      method:'POST', body:'web|' + event + '|' + source, mode:'no-cors', credentials:'omit',
      keepalive:true, redirect:'error', referrerPolicy:'origin'
    }).catch(() => {});
  }
  count('visit');
  document.addEventListener('click', e => {
    const link = e.target.closest('a[href]');
    const base = 'https://github.com/Nthplaceforever/nthplace/releases/latest/download/';
    if (link?.href === base + 'Nthplace-windows.zip') count('windows');
    if (link?.href === base + 'Nthplace-quest3.apk') count('quest');
  });
})();
