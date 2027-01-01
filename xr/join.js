const form=document.querySelector('#signup'),fields=form.elements
const byId=id=>document.getElementById(id)
const prices={hosted:15,pro:29}
const out=byId('result'),send=form.querySelector('button')
function update(){
 const plan=fields.plan.value, price=prices[plan]
 byId('free').hidden=plan!=='free'
 byId('intent').hidden=!price
 for(const item of fields.intent){item.checked=false;item.disabled=!price;item.required=!!price}
 byId('question').textContent='Would you pay $'+price+' per month for this plan?'
 byId('yes').textContent='Yes, I would pay $'+price+'/month if it launches.'
 send.textContent=plan==='free'?'Join the free interest list â†’':'Join the waitlist â†’'
 out.textContent=''
}
for(const radio of fields.plan)radio.addEventListener('change',update)
update()
form.addEventListener('submit',async e=>{
 e.preventDefault()
 if(send.disabled)return
 const plan=fields.plan.value, email=fields.email.value.trim()
 if(/\.invalid$/i.test(email) && email!=="preview@example.invalid"){out.textContent='Please use a working email address.';return}
 const body=JSON.stringify({email,plan,willing:fields.intent.value==='yes',contact:fields.contact.checked,website:fields.website.value,version:'xr1'})
 send.disabled=true
 out.textContent='Saving your responseâ€¦'
 try{
  const res=await fetch('https://nthplace-xr-interest.dancinggiraffe256.chatgpt.site/join',{method:'POST',headers:{'Content-Type':'application/json'},body,credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)})
  if(!res.ok||await res.text()!=='registered')throw Error(String(res.status))
  if(email==='preview@example.invalid'){out.textContent='Preview succeeded. No registration saved.';send.disabled=false;return}
  form.reset();form.hidden=true
  out.textContent='Thanks! Your email is on the XR list. We keep the first response per address. No payment was taken.'
  if(plan==='free'){const a=document.createElement('a');a.href='https://github.com/Nthplaceforever/nthplace';a.textContent=' Open setup guide â†—';out.append(a)}
 }catch(err){
  out.textContent=err.message==='400'?'Check your email and plan, then try again.':'We couldnâ€™t confirm your signup. Please retry with the same email. It will only count once.'
  send.disabled=false
 }
 out.focus()
})
form.hidden=false
