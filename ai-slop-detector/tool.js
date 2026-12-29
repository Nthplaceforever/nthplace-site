const $=id=>document.getElementById(id);
const code=$('source');
const sample=['checkOrder','checkCart'].map(name=>'function '+name+'(order) {\n'+
'  if (order) {\n    if (order.items.length) {\n      if (order.paid) {\n        if (order.address) {\n          if (order.stock > 0) {\n            return true;\n          }\n        }\n      }\n    }\n  }\n  return false;\n}').join('\n\n');
const count=event=>window.countTool?.(event);
let worker,timer,report=null,isDemo=false,version=0;
const add=(parent,tag,str)=>{const el=document.createElement(tag);el.textContent=str;parent.append(el);return el};
function jump(line){
 const lines=code.value.split('\n');
 const pos=lines.slice(0,line-1).reduce((v,s)=>v+s.length+1,0);
 code.focus();code.setSelectionRange(pos,pos+lines[line-1].length);code.scrollTop=Math.max(0,(line-3)*parseFloat(getComputedStyle(code).lineHeight))
}
function display(result){
 report=result;
 $('rules').replaceChildren();
 $('status').textContent=result?.error||'Paste code or try the sample to see where points come off.';
 $('score').textContent=result?.score??'—';$('type').textContent='';
 const ready=result?.score!=null;
 $('actions').hidden=$('next').hidden=!ready;
 $('copyState').textContent='';
 if(ready){
  $('status').textContent=result.flagged+' of '+result.total+(result.total===1?' function':' functions')+' flagged. '+(result.flagged?'Select a line to inspect the highest value for each flagged rule.':'No thresholds exceeded. Review behavior separately.');
  $('type').textContent=isDemo?'Sample':'Your code';
 }
 const empty=['Decision paths','Control nesting','Code lines','Repeated bodies'].map(title=>({title}));
 for(const rule of ready?[...result.rules].sort((a,b)=>b.loss-a.loss):empty){
  const box=add($('rules'),'div','');box.className='rule';
  const row=add(box,'div','');row.className='row';
  add(row,'b',rule.title);add(row,'span',ready?(rule.key==='duplicates'?rule.value+' extra':rule.value+' / '+rule.limit):'—');
  if(!rule.loss)continue;
  add(row,'em','−'+rule.loss);
  const f=rule.worst;
  add(box,'button',f.label+' · line '+f.line).onclick=()=>jump(f.line);
  if(rule.key==='duplicates')for(const line of f.matches)add(box,'button','match · line '+line).onclick=()=>jump(line);
  add(box,'p',rule.tip);
 }
}
function stop(){worker?.terminate();clearTimeout(timer);$('scan').disabled=false}
function reset(){version++;stop();display(null);$('length').textContent=code.value.length.toLocaleString()+' characters'}
function scan(){
 reset();if(!code.value.trim()){code.focus();$('status').textContent='Paste a function or try the sample first.';return}
 isDemo=code.value.replace(/\s/g,'')===sample.replace(/\s/g,'');
 const run=version;
 const sharing=document.getElementById('analytics-review')?.checked;
 function done(r){
  if(run!==version)return;
  stop();display(r);count(r.error?'tool_error':isDemo?'tool_sample':'tool_scan');
  if(sharing&&!r.error&&!isDemo){
   const flags=['complexity','depth','lines','duplicates'].map(key=>r.rules.some(rule=>rule.key===key&&rule.loss>0)?'1':'0').join('');
   window.shareReview?.(r.score,flags);
  }
  if(matchMedia('(max-width:875px)').matches)$('report').scrollIntoView({block:'start'});
 }
 $('scan').disabled=true;$('status').textContent='Checking locally…';
 try{
  worker=new Worker('worker.js');
  worker.onmessage=e=>done(e.data);
  worker.onerror=()=>done({error:'The local checker could not start. Reload and try again.'});
  timer=setTimeout(()=>done({error:'Analysis timed out. Try a smaller section.'}),4500);
  worker.postMessage(code.value)
 }catch{done({error:'This browser could not start the local checker.'})}
}
code.oninput=reset;
$('scan').onclick=scan;
$('clear').onclick=()=>{code.value='';reset();code.focus()};
$('sample').onclick=()=>{if(code.value.trim()&&code.value.trim()!==sample&&!confirm('Replace the current snippet with a sample?'))return;code.value=sample;scan()};
$('fileBtn').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 reset();const id=version;
 if(f.size>600000){display({error:'File too large. Try a single function.'});return}
 try{const body=await f.text();if(id!==version)return;code.value=body;scan()}catch{display({error:'Unable to read this file.'})}
};
$('copy').onclick=async()=>{
 const text='Nthplace JavaScript review v1'+(isDemo?' (sample)':'')+' · '+report.score+'/100 · '+report.flagged+'/'+report.total+' functions flagged. '+report.rules.map(r=>r.title+' −'+r.loss).join(', ')+'. https://nthplace.com/ai-slop-detector/';
 const real=!isDemo;
 try{await navigator.clipboard.writeText(text);$('copyState').textContent='Copied without code.';if(real)count('tool_copy')}catch{window.prompt('Copy this summary',text)}
};
$('demo').onclick=()=>{if(!isDemo)count('tool_demo')};
$('download').onclick=()=>{if(!isDemo)count('tool_download')};
reset();
