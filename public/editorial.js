import {languages,messages} from './locale.js';

const newsletter=location.pathname==='/iscriviti/';
const main=document.querySelector('#editorial-main');
let lang=languages[localStorage.ui]?localStorage.ui:Object.keys(languages).find(locale=>locale.split('-')[0]===navigator.language.split('-')[0])||'en';
const t=key=>messages[lang][key];

function visitorForm(newsletter){
 return `<form id="visitor-form" class="card visitor-form" data-endpoint="${newsletter?'newsletter':'contact-form'}">
 <label>${t('guest')}<input name="name" autocomplete="name" required maxlength="120"></label>
 <label>${t('email')}<input name="email" type="email" autocomplete="email" required maxlength="254"></label>
 ${newsletter?`<label class="choice"><input name="consent" type="checkbox" required>${t('newsletterConsent')}</label>`:
 `<label>${t('contactSubject')}<input name="subject" required maxlength="160"></label>
 <label>${t('contactMessage')}<textarea name="message" rows="5" required maxlength="4000"></textarea></label>`}
 <button class="primary">${t(newsletter?'newsletterLabel':'contactSend')}</button>
 <p role="status"></p></form>`
}
async function submitVisitorForm(form){
 const button=form.querySelector('button'),status=form.querySelector('[role=status]');
 if(button.disabled)return;
 const fields=Object.fromEntries(new FormData(form));
 const newsletter=form.dataset.endpoint==='newsletter';
 button.disabled=true;status.textContent='';
 try{
  const result=await fetch('/api/'+form.dataset.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,consent:fields.consent==='on'})});
  if(!result.ok)throw Error();
  form.reset();status.textContent=t(newsletter?'newsletterSaved':'contactSaved')
 }catch{status.textContent=t('error')}finally{button.disabled=false}
}
function render(){
 document.documentElement.lang=lang;
 const title=t(newsletter?'newsletterLabel':'contactLink');
 document.title=title+' · Exploriamo';
 document.querySelector('#editorial-header').innerHTML=`<a class="brand" href="/"><img src="/brand/logo.png" alt="">Exploriamo</a><div class="editorial-header-links">
 <nav class="editorial-inline" aria-label="${t('visitorPages')}"><a href="/">${t('homeLink')}</a><a href="/#booking">${t('availability')}</a><a href="/contattaci/">${t('contactLink')}</a><a href="/iscriviti/">${t('newsletterLabel')}</a></nav>
 <select id="editorial-locale" aria-label="${t('ui')}">${Object.entries(languages).map(([key,name])=>`<option value="${key}" ${lang===key?'selected':''}>${name}</option>`).join('')}</select>
 </div>`;
 main.innerHTML=`<article class="editorial-content"><h1>${title}</h1>
 ${newsletter?'':`<div class="actions"><a href="tel:+393534854798">+39 353 485 4798</a><a href="mailto:info@exploriamo.com">info@exploriamo.com</a><a href="https://wa.me/393534854798" target="_blank" rel="noopener noreferrer">WhatsApp ↗</a></div>`}
 ${visitorForm(newsletter)}</article>`;
}
document.addEventListener('change',event=>{
 if(event.target.id!=='editorial-locale')return;
 const form=document.querySelector('#visitor-form');
 if(form.querySelector('button').disabled){event.target.value=lang;return}
 const draft=new FormData(form);
 lang=event.target.value;localStorage.ui=lang;render();
 const fields=document.querySelector('#visitor-form').elements;
 for(const [key,value] of draft){
  if(fields[key].type==='checkbox')fields[key].checked=true;
  else fields[key].value=value
 }
});
document.addEventListener('submit',event=>{
 if(event.target.id==='visitor-form'){event.preventDefault();submitVisitorForm(event.target)}
});
render();
