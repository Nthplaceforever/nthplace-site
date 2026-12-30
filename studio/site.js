
const $=s=>document.querySelector(s),menu=$('.menu'),box=$('#box'),panel=$('.panel');
menu.onclick=()=>menu.setAttribute('aria-expanded',$('nav').classList.toggle('open'));
$('nav').onclick=()=>{$('nav').classList.remove('open');menu.setAttribute('aria-expanded','false')};
$('.close').onclick=()=>box.close();box.onclick=e=>{
 if(e.target!==box)return;
 const r=box.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)box.close()
};
box.onclose=()=>panel.replaceChildren();
function openPanel(k,select=0){
$('#title').textContent={project:'Start a project',circuit:'Circuit Studio',rook:'Rook Arena · $39',quest:'Nthplace XR'}[k];
if(k==='project'){
panel.innerHTML=$('#brief').innerHTML;
let form=panel.querySelector('form'),topic=form.elements.type;
topic.selectedIndex=select;
if(select===4){form.elements.idea.value='I’m interested in the $39 Rook Arena instructor kit. Please let me know when checkout is available.';$('#title').textContent='Instructor kit inquiry'}
const body=()=>form.elements.idea.value+(form.elements.timing.value?'\n\nBudget and timeline: '+form.elements.timing.value:'');
form.onsubmit=e=>{e.preventDefault();location.href='mailto:austinjalenjones@gmail.com?subject='+encodeURIComponent('Nthplace — '+topic.value)+'&body='+encodeURIComponent(body())};
$('#copy').onclick=async e=>{if(!form.reportValidity())return;let btn=e.target;try{await navigator.clipboard.writeText(topic.value+'\n\n'+body());btn.textContent='Copied'}catch{form.elements.idea.select();btn.textContent='Select and copy text'}};
}
if(k==='quest')panel.innerHTML='<video controls autoplay muted loop playsinline src="/studio/agents.mp4"></video><p>Recorded on Quest 3 using example agent activity. The open-source project includes a Windows companion and browser dashboard.</p><a class="textlink" href="https://github.com/Nthplaceforever/nthplace" target="_blank" rel="noopener">Explore the source ↗</a>';
if(k==='circuit'){
panel.innerHTML=$('#logic').innerHTML;let fixed=false;
$('#swap').onclick=()=>{fixed=!fixed;$('#switch').textContent=fixed?'AND':'OR';$('#lamp').textContent=fixed?'OFF':'ON';$('#gate').setAttribute('stroke',fixed?'#88ecd0':'#ff9974');$('#swap').textContent=fixed?'Reset to OR':'Try AND';$('#status').textContent=fixed?'Correct. AND requires both inputs, so the message stays off.':'OR accepts either input. The message is on.'};
}
if(k==='rook'){panel.innerHTML='<iframe title="Interactive tracking demonstration" sandbox="allow-scripts"></iframe><div class="actions"><button id="ask" class="btn">Ask about the kit ↗</button><small>Email inquiry only</small></div>';panel.querySelector('iframe').src='/rook-arena/sample.html';$('#ask').onclick=()=>openPanel('project',4)}
if(!box.open)box.showModal();box.scrollTop=0;
}
document.querySelectorAll('[data-open]').forEach(el=>el.onclick=()=>openPanel(el.dataset.open,[...document.querySelectorAll('.offer button')].indexOf(el)+1));
function deepLink(){
 if(['#install','#demo'].includes(location.hash))location.replace('/circuit-studio/'+location.search+location.hash);
 if(location.hash==='#project')openPanel('project');
 if(location.hash==='#instructor')openPanel('project',4);
}
deepLink();
window.addEventListener('hashchange',deepLink);
box.addEventListener('close',()=>{if(['#project','#instructor'].includes(location.hash))history.replaceState(null,'',location.pathname+location.search)});
const canvas=$('#orbit'),ctx=canvas.getContext('2d'),sin=Math.sin,cos=Math.cos,pi=Math.PI;
let angle=-.55,mode=0,drag=null,stopped=matchMedia('(prefers-reduced-motion:reduce)').matches,coords=[],last=0;
function make(){
coords=[];
for(let i=0;i<365;i++){
let t=i*2*pi/365;
function center(t){
if(mode==1)return [2.3*cos(t),2.3*sin(t),1.14*sin(3*t)];
if(mode==2)return [2.35*sin(2*t),1.95*cos(t),1.3*sin(t)];
return [sin(t)+2*sin(2*t),cos(t)-2*cos(2*t),-sin(3*t)*1.15]}
let a=center(t),b=center(t+.001),u=b.map((x,j)=>x-a[j]),l=Math.hypot(...u);u=u.map(x=>x/l);let h=Math.hypot(u[0],u[1]),v=[u[1]/h,-u[0]/h,0],w=[-u[2]*v[1],u[2]*v[0],-h];
for(let j=0;j<68;j++){let p=j*2*pi/68+t*1.5,r=.73+.13*cos(3*t+.8)+.07*sin(4*p-2*t),d=a.map((x,k)=>x+r*(v[k]*cos(p)+w[k]*sin(p)));coords.push(d)}
}}
function render(){
let width=canvas.clientWidth,height=canvas.clientHeight,scale=Math.min(width/8.2,height/7.95),res=Math.min(2,devicePixelRatio*1.4);
if(canvas.width!==Math.round(width*res)||canvas.height!==Math.round(height*res)){canvas.width=Math.round(width*res);canvas.height=Math.round(height*res)}
ctx.setTransform(res,0,0,res,0,0);ctx.clearRect(0,0,width,height);
let c=cos(angle),s=sin(angle),tilt=.21,ct=cos(tilt),st=sin(tilt),buckets=Array.from({length:12},()=>[]);
for(const [x,y,z] of coords){let xx=x*c-y*s,yy=y*c+x*s,depth=yy*st+z*ct,screen=yy*ct-z*st,k=scale*(1+.035*depth);
buckets[Math.max(0,Math.min(11,Math.floor(5.8+depth*1.7)))].push(width*.501+k*(.966*xx+.259*screen),height*.49+k*(.259*xx-.966*screen))}
for(let i=0;i<12;i++){let a=buckets[i],size=scale*(.018+i*.0017);ctx.fillStyle='rgba(27,60,242,'+(.31+.055*i)+')';for(let j=0;j<a.length;j+=2)ctx.fillRect(a[j],a[j+1],size,size)}
}
function frame(t){if(!stopped&&!drag&&!box.open&&t-last>60&&canvas.getBoundingClientRect().bottom>0){angle+=Math.min(90,t-last)*.00012;last=t;render()}requestAnimationFrame(frame)}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,a:angle}};
canvas.onpointermove=e=>{if(drag){angle=drag.a+(e.clientX-drag.x)*.011;render()}};
canvas.onlostpointercapture=()=>drag=null;
function toggle(){let btn=$('#pause');btn.textContent=stopped?'▷':'Ⅱ';btn.setAttribute('aria-label',stopped?'Play rotation':'Pause rotation')}
$('#pause').onclick=()=>{stopped=!stopped;toggle()};
$('#next').onclick=()=>{mode=(mode+1)%3;$('#caption').textContent='Fig. 0'+(mode+1)+'  /  '+['Orbit','Wave','Loop'][mode];angle=-.55;make();render()};
make();toggle();new ResizeObserver(render).observe(canvas);render();requestAnimationFrame(frame);
