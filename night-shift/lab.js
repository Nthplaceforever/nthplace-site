const $=id=>document.getElementById(id),c=document.querySelector('canvas').getContext('2d'),buttons=[...document.querySelectorAll('nav button')]
const names=['particles','circuit','traffic','forest'],mint='#99ffbc',amber='#ffbe76',faint='#254840'
const specs=[
['Can every dot escape?','At tick 32 the center flips from attraction to repulsion. Dots bounce off the walls. Count the ones still inside the ring.','Push strength','inside the ring'],
['How many lights survive?','Each light turns on if exactly one of its two inputs is on. At tick 32 every wire skips farther around the ring.','Extra steps','lights on'],
['Can a jam grow by itself?','Cars share a circular road. Each car advances one space when the next is empty, unless it taps the brake.','Brake chance','cars stopped'],
['Can a spark cross the forest?','Orange tiles burn for one tick. Fire can jump to a tree beside a burning tile. Empty gaps stop it.','Spread chance','trees burned']]
let index=0,seed=7319,t=0,running=!matchMedia('(prefers-reduced-motion: reduce)').matches,rng,state,vel,start,last=0,previous=0
function random(){rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296}
function reset(auto=true){
 running=auto;t=0;rng=seed;previous=0;last=performance.now()
 let [title,rule,label,unit]=specs[index]
 $('title').textContent=title;$('rule').textContent=rule;$('setting').textContent=label;$('unit').textContent=unit
 $('id').textContent='EXPERIMENT　/　0'+(index+1);$('seed').textContent='SEED '+seed
 $('value').textContent=index===2?strength()*3+'%':index===3?(strength()*8+25)+'%':strength()
 buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===index))
 $('ask').textContent='Send the '+buttons[index].textContent.slice(3)+' world to the Night Shift queue. The lab picks the rules and screens the result.'
 $('issue').href='https://github.com/Nthplaceforever/nthplace-site/issues/new?title='+encodeURIComponent('[Night Shift] '+names[index])+'&body=Please+test+this+world+in+a+future+episode.'
 let len=[82,52,96,31*25][index]
 state=Array.from({length:len},(_,i)=>index===0?[random()*.96+.02,random()*.96+.02]:index===3?i%31===0?2:random()<.8?1:0:+(random()<.46))
 vel=state.map(()=>[(random()-.5)*.028,(random()-.5)*.028])
 $('outcome').textContent='';start=metric();paint()
}
function strength(){return Number($('strength').value)}
function step(){
 const a=state,n=a.length,k=strength();t++
 if(index===0)a.forEach((p,i)=>{let r=Math.max(.01,Math.hypot(p[0]-.5,p[1]-.5));for(let j=0;j<2;j++){let v=vel[i][j]*.96+(p[j]-.5)/r*(t>=32?k*.00072:-.002);p[j]+=v;if(p[j]<0||p[j]>1){v=-v;p[j]=1-Math.abs(1-Math.abs(p[j]))}vel[i][j]=v}})
 if(index===1){let d=t>=32?1+k:1;state=a.map((_,i)=>a[(i+n-d)%n]^a[(i+d)%n])}
 if(index===2){let roll=a.map(()=>random());state=[...a];previous=0;a.forEach((x,i)=>{if(!x)return;let j=(i+1)%n;if(!a[j]&&roll[i]>=k*.03){state[j]=1;state[i]=0}else previous++})}
 if(index===3)state=a.map((x,i)=>{let u=random();if(x===2)return 3;if(x!==1)return x;let hot=a[i-31]===2||a[i+31]===2||(i%31>0&&a[i-1]===2)||(i%31<30&&a[i+1]===2);return hot&&u<.25+.08*k?2:1})
}
function metric(){return index===0?state.filter(([x,y])=>Math.hypot(x-.5,y-.5)<.25).length:index===1?state.reduce((a,b)=>a+b):index===2?previous:state.filter(x=>x>=2).length}
function dot(x,y,r,color,ring=false){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=c.strokeStyle=color;if(ring)c.stroke();else c.fill()}
function paint(){
 c.fillStyle='#040b0c';c.fillRect(0,0,1000,806);c.lineWidth=2
 for(let i=20;i<1000;i+=32)for(let j=18;j<806;j+=32)dot(i,j,1.6,'#16352a')
 if(!index){dot(500,403,184,mint,true);state.forEach(([x,y],i)=>{let X=132+x*736,Y=35+y*736;c.strokeStyle=faint;c.beginPath();c.moveTo(X,Y);c.lineTo(X-vel[i][0]*2200,Y-vel[i][1]*2200);c.stroke();dot(X,Y,8,Math.hypot(x-.5,y-.5)<.25?amber:mint)})}
 if(index===1||index===2){
 let pos=i=>[500+337*Math.cos(i*2*Math.PI/state.length),403+337*Math.sin(i*2*Math.PI/state.length)]
 if(index===1)state.forEach((x,i)=>{c.strokeStyle=x?'#54ad84':faint;c.beginPath();c.moveTo(...pos(i));c.lineTo(...pos(i+(t>=32?1+strength():1)));c.stroke()})
 else for(let r of [311,363])dot(500,403,r,faint,true)
 state.forEach((x,i)=>dot(...pos(i),index===1?13:9,x?index===1?amber:mint:faint))
 c.font='28px monospace';c.fillStyle=mint;c.textAlign='center';c.fillText(index===1?'INPUT × 2':'ONE WAY →',500,412)}
 if(index===3)state.forEach((x,i)=>{c.fillStyle=['#0c1b1a','#57d898',amber,'#47362e'][x];c.fillRect(52+i%31*29,40+Math.floor(i/31)*29,25,25)})
 $('count').textContent=metric();$('tick').textContent='T '+String(t).padStart(3,'0')+' / 080';$('bar').style.width=t*1.25+'%';$('play').textContent=running?'Pause':t===80?'Restart':'Run'
 if(t===80)$('outcome').textContent='Final · '+metric()+' '+specs[index][3]+'. Change one setting to compare.'
}
function loop(now){if(running&&now-last>=125){last=now;step();if(t===80)running=false;paint()}requestAnimationFrame(loop)}
buttons.forEach((b,i)=>b.onclick=()=>{index=i;reset()})
$('play').onclick=()=>{if(t===80)return reset();running=!running;paint()}
$('again').onclick=()=>reset();$('random').onclick=()=>{seed=1000+Math.floor(Math.random()*9000);reset()}
$('strength').oninput=()=>reset(running)
const variant=crypto.getRandomValues(new Uint8Array(1))[0]%2
$('offer').textContent=variant?'Make your system visible':'Commission a custom simulation'
$('pitch').textContent=variant?'Give your team a live model of a process, bottleneck or decision. Tell us what should change on screen.':'Need a simulation for a launch, lesson or exhibit? Tell the studio what you want people to explore.'
$('email').dataset.variant=variant?'b':'a'
$('email').href='mailto:austinjalenjones@gmail.com?subject='+encodeURIComponent('Night Shift '+(variant?'B — Process model':'A — Custom simulation'))+'&body='+encodeURIComponent('What I want to simulate:\n\nAudience:\n\nTimeline:\n')
reset(running);requestAnimationFrame(loop)
