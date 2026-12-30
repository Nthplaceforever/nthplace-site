(()=>{
const $=id=>document.getElementById(id);
const tasks=[
 ['Open the gate if the badge and PIN are valid, or if the override is on.','badge pin override','AND','OR',true],
 ['Send an alert if smoke and heat are detected, or if the panic button is pressed.','smoke heat panic','AND','OR',true],
 ['Allow entry if a pass and a ticket are both present and the venue is open.','pass ticket open','OR','AND',false],
 ['Export if the user is both an owner and an editor, and the file is saved.','owner editor saved','OR','AND',false],
 ['Start if either the timer or the switch is on, and power is available.','timer switch power','OR','AND',true],
 ['Ring if either the door or the window is open, and the alarm is armed.','door window armed','OR','AND',true],
 ['Show the badge if any of these is true — public profile, verified profile, preview mode.','publicView verified preview','AND','OR',false],
 ['Run the fan if the room is hot, the room is occupied, or manual mode is on.','hot occupied manual','AND','OR',false]
];
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const first=Number(Math.random()<.5);
const groups=[[],[]];
for(let i=0;i<8;i+=2)shuffle(tasks.slice(i,i+2)).forEach((t,k)=>groups[k].push(t));
groups.forEach(shuffle);
const order=[first,1-first,1-first,first,1-first,first,first,1-first];
const log=[];
let current,start,timeout,active=false,invalid=false;
const sym=x=>x==='AND'?'&&':'||';
function diagram(a,b,c,g,h){
 // All labels come from the fixed examples above.
 const box=(x,y,w,t,gate=false)=>'<g transform="translate('+x+' '+y+')"><rect width="'+w+'" height="38" rx="5" fill="'+(gate?'#243c7a':'#fff')+'" stroke="#243c7a"/><text x="'+w/2+'" y="24" text-anchor="middle" fill="'+(gate?'white':'#152140')+'">'+t+'</text></g>';
 return '<svg viewBox="0 0 382 195" role="img" aria-label="('+a+' '+g+' '+b+') '+h+' '+c+'"><path d="M109 28H129V51H151 M109 92H129V69H151 M215 60H242V98H260 M109 158H242V116H260 M324 107H370" stroke="#243c7a" stroke-width="3" fill="none"/><circle cx="370" cy="107" r="6" fill="#dc4e18"/>'+box(4,9,105,a)+box(4,73,105,b)+box(4,139,105,c)+box(151,41,64,g,true)+box(260,88,64,h,true)+'</svg>'
}
function next(){
 if(log.length===8)return finish();
 const k=order[log.length],t=groups[k].pop();
 const [rule,inputs,g,h]=t,[a,b,c]=inputs.split(' ');
 const expression='('+a+' '+sym(g)+' '+b+') '+sym(h)+' '+c;
 current={k,t,expression};
 $('round').textContent='Review '+(log.length+1)+' / 8   ·   '+(k?'Circuit':'JavaScript');
 $('rule').textContent=rule;
 if(k)$('proposal').innerHTML=diagram(a,b,c,g,h);
 else $('proposal').textContent='return '+expression+';';
 $('trial').hidden=false;$('rule').focus();
 $('accept').disabled=$('reject').disabled=true;
 requestAnimationFrame(()=>{
  start=performance.now();active=true;
  setTimeout(()=>{$('accept').disabled=$('reject').disabled=false},250);
  timeout=setTimeout(()=>respond(null),60000);
 });
}
function respond(value){
 if(!active)return;
 active=false;clearTimeout(timeout);
 const elapsed=performance.now()-start;
 if(elapsed>=60000||value===null){invalid=true;value=null}
 log.push({...current,value,time:Math.min(60000,elapsed),correct:value===current.t[4]});
 next();
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!$('trial').hidden)invalid=true});
function finish(){
 $('trial').hidden=true;$('result').hidden=false;
 window.studyEvent?.('study_finish');
 const totals=[0,1].map(k=>{
  const rows=log.filter(r=>r.k===k);
  return [rows.filter(r=>r.correct).length,rows.filter(r=>r.value&&!r.correct).length,Math.round(rows.reduce((n,r)=>n+r.time,0)/100)]
 });
 $('table').innerHTML='<table><tr><th>Format</th><th>Correct</th><th>False approvals</th><th>Total</th></tr>'+totals.map(([hits,errors,time],i)=>'<tr><th>'+(i?'Circuit':'JS')+'</th><td>'+hits+'/4</td><td>'+errors+'</td><td>'+time/10+'s</td></tr>').join('')+'</table>';
 const [j,v]=totals,delta=j[2]-v[2];
 $('headline').textContent=invalid?'Interrupted run':!delta?'Same time':(delta>0?'Circuits':'JavaScript')+' faster by '+Math.abs(delta)/10+'s';
 const [fast,slow]=delta>0?[v,j]:[j,v];
 $('interpret').textContent=invalid?'You left the tab or timed out. This run is excluded.':!delta?'Neither format was faster.':fast[0]<slow[0]||fast[1]>slow[1]?'The faster format cost you accuracy or more false approvals.':'You kept at least the same accuracy with no extra false approvals.';
 for(const r of log){
  const li=document.createElement('li');
  li.textContent=(r.correct?'Correct. ':r.value===null?'Timed out. ':'Missed. ')+r.t[0]+' '+r.expression+' — '+(r.t[4]?'Accept.':'Reject. The first gate should be '+(r.t[2]==='AND'?'OR':'AND')+'.');
  $('answers').append(li)
 }
 if(invalid){$('share').hidden=$('consent').hidden=true}
 $('share').onclick=()=>{
  const ok=window.submitStudy?.([first,...j,...v]);
  $('status').textContent=ok?'Submission requested. Thank you.':'No submission made. Enable optional analytics in Privacy settings. Excluded browsers, blocked storage and repeat submissions are skipped.';
  if(ok)$('share').disabled=true;
 };
 $('result').scrollIntoView();
}
$('start').onclick=()=>{$('welcome').hidden=true;window.studyEvent?.('study_start');next()};
$('accept').onclick=()=>respond(true);$('reject').onclick=()=>respond(false);
})();
