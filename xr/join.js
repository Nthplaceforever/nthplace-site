const form=document.querySelector('#signup'),fields=form.elements
const byId=id=>document.getElementById(id)
const tags=new URLSearchParams(location.search)
const tagged=tags.get('utm_source')==='x'&&tags.get('utm_campaign')==='xr01'
const key='nthplace.xr01'
const read=k=>{try{return sessionStorage.getItem(key+k)}catch{return null}}
const save=(k,v)=>{try{sessionStorage.setItem(key+k,v)}catch{}}
const blocked=()=>{
 try{
  const pref=localStorage.getItem('nthplace.analytics.v1')||''
  return pref==='excluded'||(pref.startsWith('no|')&&Number(pref.split('|')[1])>Math.floor(Date.now()/86400000))||
   navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1'
 }catch{return true}
}
const measure=byId('measure'),change=byId('change')
let permission=read('.choice'),visiting=false
const track=()=>tagged&&!blocked()&&permission==='yes'
const campaign=()=>track()?{campaign:'xr01',measure:true}:{}
function display(){
 const relevant=tagged&&!blocked()
 measure.hidden=!relevant||!!permission
 change.hidden=!relevant||!permission
 change.textContent='XR tracking: '+(track()?'on':'off')+' · Change'
 if(!track()||visiting||read('.sent')==='1'||document.visibilityState!=='visible')return
 visiting=true
 fetch('https://nthplace-xr-interest.dancinggiraffe256.chatgpt.site/visit',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(campaign()),
  credentials:'omit',referrerPolicy:'no-referrer',keepalive:true
 }).then(r=>{if(r.status===204)save('.sent','1')}).catch(()=>{})
}
function decide(value){permission=value;save('.choice',value);display()}
byId('agree').onclick=()=>decide('yes')
byId('skip').onclick=()=>decide('no')
change.onclick=()=>{decide('');byId('skip').focus()}
if(tagged){
 display()
 document.addEventListener('visibilitychange',display)
 window.addEventListener('storage',display)
}
const prices={hosted:15,pro:29}
const out=byId('result'),send=form.querySelector('button')
function update(){
 const plan=fields.plan.value, price=prices[plan]
 byId('free').hidden=plan!=='free'
 byId('intent').hidden=!price
 for(const item of fields.intent){item.checked=false;item.disabled=!price;item.required=!!price}
 byId('question').textContent='Would you pay $'+price+' per month for this plan?'
 byId('yes').textContent='Yes, I would pay $'+price+'/month if it launches.'
 send.textContent=plan==='free'?'Join the free interest list →':'Join the waitlist →'
 out.textContent=''
}
for(const radio of fields.plan)radio.addEventListener('change',update)
update()
form.addEventListener('submit',async e=>{
 e.preventDefault()
 if(send.disabled)return
 const plan=fields.plan.value, email=fields.email.value.trim()
 if(/\.invalid$/i.test(email) && email!=="preview@example.invalid"){out.textContent='Please use a working email address.';return}
 const body=JSON.stringify({...campaign(),email,plan,willing:fields.intent.value==='yes',contact:fields.contact.checked,website:fields.website.value,version:'xr1'})
 send.disabled=true
 out.textContent='Saving your response…'
 try{
  const res=await fetch('https://nthplace-xr-interest.dancinggiraffe256.chatgpt.site/join',{method:'POST',headers:{'Content-Type':'application/json'},body,credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)})
  if(!res.ok||await res.text()!=='registered')throw Error(String(res.status))
  if(email==='preview@example.invalid'){out.textContent='Preview succeeded. No registration saved.';send.disabled=false;return}
  form.reset();form.hidden=true
  out.textContent='Thanks! Your email is on the XR list. We keep the first response per address. No payment was taken.'
  if(plan==='free'){const a=document.createElement('a');a.href='https://github.com/Nthplaceforever/nthplace';a.textContent=' Open setup guide ↗';out.append(a)}
 }catch(err){
  out.textContent=err.message==='400'?'Check your email and plan, then try again.':'We couldn’t confirm your signup. Please retry with the same email. It will only count once.'
  send.disabled=false
 }
 out.focus()
})
form.hidden=false
