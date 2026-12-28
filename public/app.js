import {languages,messages} from './locale.js';
const $=s=>document.querySelector(s), main=$('main'), langs=Object.keys(languages);
const resolveLanguage=l=>langs.find(x=>x===l||x.split('-')[0]===l?.split('-')[0])||'en';
let lang=resolveLanguage(localStorage.ui||navigator.language),state=null,page='routes',edit=null,editLang='en',activeId='',delivery='',browse=null,gps=null,preview=false,statusKey='',busy=false;
const t=k=>messages[lang][k], esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>new Intl.NumberFormat(lang).format(v),date=v=>new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'short'}).format(new Date(v));
const btn=(k,a,id='',primary=false)=>`<button type="button" class="${primary?'primary':''}" data-action="${a}" data-id="${esc(id)}">${t(k)}</button>`;
const field=(key,value='',type='text',data='')=>`<label>${t(key)}<input name="${key}" type="${type}" value="${esc(value)}" ${data}></label>`;
const area=(key,v,data)=>`<label>${t(key)}<textarea ${data}>${esc(v)}</textarea></label>`;
const flags={en:'🇬🇧',it:'🇮🇹',es:'🇪🇸','pt-PT':'🇵🇹',fr:'🇫🇷',de:'🇩🇪'};
const [catalogue,packs]=await Promise.all(
 ['/photos/credits.json','/tour-catalogue.json'].map(url=>fetch(url).then(response=>response.json()))
);
const byName=new Map(Object.entries(catalogue).flatMap(([key,item])=>item.places.map(place=>[place,key])));
function sourceFor(stop){
 if(stop.photo?.startsWith('data:image/jpeg;base64,'))return stop.photo;
 const key=Object.values(stop.content).map(c=>byName.get(c.title)).find(Boolean);
 return key?'/photos/'+key+'.webp':'';
}
function picture(stop,locale,extra=''){
 const src=sourceFor(stop),title=stop.content[locale]?.title||Object.values(stop.content)[0]?.title||'';
 return src?`<img class="destination ${extra}" src="${esc(src)}" alt="${esc(title)}" loading="lazy" decoding="async">`:'';
}
async function resizePhoto(file){
 const img=await createImageBitmap(file);
 try{
  const c=document.createElement('canvas'),ctx=c.getContext('2d');
  for(const size of [1000,760,560,400]){
   const scale=Math.min(1,size/Math.max(img.width,img.height));
   c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
   ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
   const photo=c.toDataURL('image/jpeg',.76);if(photo.length<=100000)return photo;
  }
  throw Error();
 }finally{img.close()}
}
const options=(value,allowed=langs)=>allowed.map(l=>`<option value="${l}" ${value===l?'selected':''}>${flags[l]} ${languages[l]}</option>`).join('');
const langBox=(id,label,v,allowed=langs)=>`<label>${t(label)}<select id="${id}">${options(v,allowed)}${langs.filter(l=>!allowed.includes(l)).map(l=>`<option disabled>${flags[l]} ${languages[l]} · ${t('missing')}</option>`).join('')}</select></label>`;
const msg=k=>{$('#message').textContent=k?t(k):'';statusKey=k};
const badge=k=>`<span class="badge">${t(k)}</span>`;
const db=await new Promise((ok,fail)=>{let r=indexedDB.open('tour-field-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('field');r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)});
const stored=(k,v)=>new Promise((ok,fail)=>{const tx=db.transaction('field',v===undefined?'readonly':'readwrite'),s=tx.objectStore('field'),r=v===undefined?s.get(k):v===null?s.delete(k):s.put(v,k);tx.oncomplete=()=>ok(r.result);tx.onerror=()=>fail(tx.error)});
let cache=await stored('download')||{user:'',assignments:[],pending:[]};
async function api(path,body){let r=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});if(!r.ok)throw Object.assign(new Error(),{status:r.status});return r.json()}
function problem(e){msg(e.status===409?'conflict':'error')}
function viewState(a){
 let status='ready',pos=0,ms=0,since=null;
 for(const e of a.events){const at=Date.parse(e.at);if(['start','resume'].includes(e.kind)){since=at;status='active'}
 if(['pause','finish','abort'].includes(e.kind)){if(since!==null)ms+=Math.max(0,at-since);since=null;status={pause:'paused',finish:'completed',abort:'aborted'}[e.kind]}
 if(['visit','skip'].includes(e.kind))pos++}
 return {status,pos,seconds:Math.floor((ms+(since===null?0:Math.max(0,Date.now()-since)))/1000)}
}
function merged(a){const seen=new Set(a.events.map(e=>e.id));return {...a,events:[...a.events,...cache.pending.filter(p=>p.a===a.id&&!seen.has(p.e.id)).map(p=>p.e)]}}
const current=()=>merged(state.assignments.find(a=>a.id===activeId));
function frame(){
 document.documentElement.lang=lang;
 $('#tools').innerHTML=`<select id="ui" aria-label="${t('ui')}">${options(lang)}</select>`+(state?btn('logout','logout'):'');
 if(!state)$('#tools').insertAdjacentHTML('afterbegin',`<div class="guest-nav"><a href="/">${t('homeLink')}</a><a href="#tours">${t('privateTours')}</a><a href="#about">${t('about')}</a><a href="#booking">${t('availability')}</a><a href="#concierge">${t('concierge')}</a><a href="/contattaci/">${t('contactLink')}</a><a href="#staff">${t('login')}</a></div>`);
 $('nav').innerHTML=state?(state.role==='guide'?['assignments']:(state.role==='manager'?['calendar','routes','assignments','reports','enquiries','bookingInbox']:['routes','assignments','reports'])).map(k=>btn(k,'nav',k,k===page)).join(''):'';
 if(state?.role==='manager')loadBookingInbox();
 $('footer').innerHTML=`<nav class="editorial-inline"><a href="/contattaci/">${t('contactLink')}</a><a href="/iscriviti/">${t('newsletterLabel')}</a></nav><details><summary>${t('demoData')}</summary><p>${t('demoDataText')}</p></details><details><summary>${t('credits')}</summary>${Object.values(catalogue).map(p=>`<p><a href="${esc(p.source)}" target="_blank" rel="noopener">${esc(p.places[0])}</a> · ${esc(p.artist)} · ${p.licenseUrl?`<a href="${esc(p.licenseUrl)}">${esc(p.license)}</a>`:esc(p.license)} · WebP</p>`).join('')}</details>`;
 msg(statusKey);
}
function map(stops,highlight=-1,position=null){
 const pts=stops.map(s=>[s.lng,s.lat]);if(position)pts.push(position);
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const scale=Math.min(410/Math.max(.00001,(maxX-minX)*.73),165/Math.max(.00001,maxY-minY));
 const points=pts.map(([x,y])=>[245+(x-(minX+maxX)/2)*scale*.73,110-(y-(minY+maxY)/2)*scale]);
 const route=points.slice(0,stops.length);
 return `<svg class="map" role="img" aria-label="${t('map')}" viewBox="0 0 490 220"><defs><pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse" patternTransform="rotate(-16)"><path d="M32 0H0V32" fill="none" stroke="#cbbb9d"/></pattern></defs><rect width="100%" height="100%" fill="url(#grid)"/><polyline points="${route.map(p=>p.join(',')).join(' ')}" fill="none" stroke="#835c42" stroke-dasharray="6 4" stroke-width="3"/>${route.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="12" fill="${i===highlight?'#ab5132':'#5a4434'}"/><text x="${x}" y="${y+4}" text-anchor="middle" fill="white" font-size="12">${num(i+1)}</text>`).join('')}${position?`<circle cx="${points.at(-1)[0]}" cy="${points.at(-1)[1]}" r="6" stroke="white" stroke-width="2" fill="#2664ba"/>`:''}</svg>`
}
function stats(b){return `<div class="stats"><span><strong>${num(b.stops.length)}</strong> ${t('stops')}</span><span><strong>${num(b.stops.reduce((a,s)=>a+s.minutes,0))}</strong> ${t('minutes')}</span></div>`}
const initialDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome'}).format(new Date());
const guestQuery=new URLSearchParams(location.search);
const requestedTour=guestQuery.get('tour');
const tourDay=guestQuery.get('day');
const parsedDay=/^\d{4}-\d{2}-\d{2}$/.test(tourDay||'')?new Date(tourDay+'T12:00:00Z'):null;
const monthDistance=parsedDay?(parsedDay.getUTCFullYear()-Number(initialDay.slice(0,4)))*12+parsedDay.getUTCMonth()+1-Number(initialDay.slice(5,7)):Infinity;
const selectedDay=Number.isFinite(monthDistance)&&monthDistance<=24&&tourDay>=initialDay&&parsedDay.toISOString().slice(0,10)===tourDay?tourDay:initialDay;
const filters={month:selectedDay.slice(0,7),day:selectedDay,theme:Object.hasOwn(packs,requestedTour)?requestedTour:'history',guide:'',party:2};
let calendarLoad=0,receipt=null;
function monthOptions(){
 const [y,m]=initialDay.split('-').map(Number);
 return Array.from({length:25},(_,offset)=>{
  const d=new Date(y,m-1+offset,1,12),id=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
  return `<option value="${id}" ${filters.month===id?'selected':''}>${new Intl.DateTimeFormat(lang,{month:'long',year:'numeric'}).format(d)}</option>`;
 }).join('');
}
const hostNames=['Elena','Lorenzo','Chiara','Matteo','Giulia'];
filters.places=['campo','duomo'];
function placeName(k){return catalogue[k].places[0].split(' — ')[0]}
function toursPanel(){
 return `<section class="collection" id="tours"><p class="eyebrow">EXPLORIAMO · SIENA</p><h2>${t('privateTours')}</h2><p>${t('tourTerms')}</p><div class="tour-grid">${Object.entries(packs).map(([id,{stops,minutes,cover}])=>`<article><img loading="lazy" src="/photos/${cover}.webp" alt="${esc(placeName(cover))}"><div><small>${num(minutes)} ${t('minutes')} · ${num(stops.length)} ${t('stops')}</small><h3>${t(id)}</h3><p>${t(id+'Pitch')}</p><details><summary>${t('places')}</summary><ol>${stops.map(k=>`<li>${esc(placeName(k))}</li>`).join('')}</ol></details><button data-pack="${id}">${t('availability')} →</button></div></article>`).join('')}</div><article class="design-day" id="custom"><h3>${t('custom')}</h3><p>${t('pickPlaces')}</p><div class="pick-grid">${Object.keys(catalogue).map(k=>`<label class="choice"><input type="checkbox" data-place="${k}" ${filters.places.includes(k)?'checked':''}>${esc(placeName(k))}</label>`).join('')}</div><p id="custom-plan"></p><button data-pack="custom">${t('availability')} →</button></article></section>`
}
function updatePlan(){if(!$('#custom-plan'))return;$('#custom-plan').textContent=filters.places.map(placeName).join(' → ');$('[data-pack="custom"]').disabled=!filters.places.length}
function aboutPage(){main.innerHTML=`<section class="collection about-page"><a href="#tours">← ${t('privateTours')}</a><h1>${t('founders')}</h1><div class="host-story"><p>${t('hostIntro')}</p><img src="/brand/partners.png" alt="${t('founders')}"></div><p class="demo-note">${t('profileNote')}</p><div class="bio-grid">${hostNames.map((name,i)=>`<article><h2>${name}</h2><p>${t('bio'+i)}</p></article>`).join('')}</div></section>`}
window.addEventListener('hashchange',()=>{if(!state&&(location.hash==='#about'||main.querySelector('.about-page'))){render();document.getElementById(location.hash.slice(1))?.scrollIntoView()}});
document.addEventListener('change',({target:e})=>{if(!e.dataset.place)return;filters.places=filters.places.filter(k=>k!==e.dataset.place);if(e.checked)filters.places.push(e.dataset.place);updatePlan();if(filters.theme==='custom')loadCalendar()});
document.addEventListener('click',({target:e})=>{if(!e.dataset.pack)return;filters.theme=e.dataset.pack;render();location.hash='booking';$('#booking').scrollIntoView()});
const conciergeQuery={interest:'any',day:initialDay,party:2,guide:''};
let conciergeResults=null, conciergeStatus='', suggestedSlot=null;
const whatsappLink=()=>`<a href="/contact/whatsapp" target="_blank" rel="noopener noreferrer">${t('talkHosts')} ↗</a>`;

function conciergePanel(){
 return `<section class="collection concierge" id="concierge">
   <div class="concierge-intro">
     <h2>${t('concierge')}</h2>
     <p>${t('conciergeIntro')}</p>
     <p class="subtle">${t('conciergeDemo')}</p>
     ${whatsappLink()}
   </div>
   <div>
     <form id="concierge-form" class="concierge-form">
       <label>${t('interests')}<select name="interest">
         ${['any',...Object.keys(packs)].map(theme=>`<option value="${theme}" ${theme===conciergeQuery.interest?'selected':''}>${t(theme==='any'?'surpriseMe':theme)}</option>`).join('')}
       </select></label>
       <label>${t('visitDate')}<input type="date" name="day" required min="${initialDay}" value="${esc(conciergeQuery.day)}"></label>
       <label>${t('size')}<input type="number" name="party" required min="1" max="99" value="${esc(conciergeQuery.party)}"></label>
       <label>${t('guide')}<select name="guide">
         <option value="">${t('any')}</option>${hostNames.map((name,i)=>`<option value="${i+1}" ${conciergeQuery.guide===String(i+1)?'selected':''}>${name}</option>`).join('')}
       </select></label>
       <button class="primary">${t('findWalk')}</button>
     </form>
     <div id="concierge-results" aria-live="polite">${conciergeResultsHtml()}</div>
   </div>
 </section>`
}
function conciergeResultsHtml(){
 if(conciergeStatus)return `<p>${t(conciergeStatus)}</p>`;
 if(!conciergeResults)return '';
 if(!conciergeResults.length)return `<p>${t('conciergeNone')}</p>${whatsappLink()}`;
 return conciergeResults.map((offer,i)=>{
   const day=new Intl.DateTimeFormat(lang,{dateStyle:'long'}).format(new Date(offer.day+'T12:00:00'));
   const alternative=offer.day!==conciergeQuery.day ||
     (conciergeQuery.interest!=='any'&&offer.theme!==conciergeQuery.interest);
   return `<article class="concierge-offer">
     <h3>${t(offer.theme)}</h3>
     <p>${t(offer.theme+'Pitch')}</p>
     <p><strong>${alternative?t('alternative')+' · ':''}${day}</strong> · ${num(offer.minutes)} ${t('minutes')}</p>
     <p>${t('mockQuote')} · <strong>${money(offer.total)}</strong> · ${num(conciergeQuery.party)} ${t('guestsLabel')}</p>
     <div class="concierge-times">${offer.times.map(time=>`<button type="button" data-concierge-offer="${i}" data-concierge-time="${esc(time)}" aria-label="${esc(t('chooseStart')+' '+time+' · '+t(offer.theme)+' · '+day)}">${esc(time)}</button>`).join('')}</div>
   </article>`
 }).join('');
}
document.addEventListener('input',({target})=>{
 if(target.form?.id!=='concierge-form')return;
 conciergeQuery[target.name]=target.value;
 conciergeResults=null;conciergeStatus='';
 $('#concierge-results').replaceChildren()
});
async function searchConcierge(form){
 const values=Object.fromEntries(new FormData(form));
 Object.assign(conciergeQuery,values);
 conciergeResults=null;conciergeStatus='checkingTours';
 $('#concierge-results').innerHTML=conciergeResultsHtml();
 try{conciergeResults=await api('concierge',{...conciergeQuery,party:Number(conciergeQuery.party)});conciergeStatus=''}
 catch{conciergeStatus='conciergeUnavailable'}
 const results=$('#concierge-results');if(results)results.innerHTML=conciergeResultsHtml()
}
document.addEventListener('click',({target})=>{
 const button=target.closest('[data-concierge-offer]');
 if(!button||busy)return;
 const offer=conciergeResults?.[Number(button.dataset.conciergeOffer)];
 if(!offer)return;
 Object.assign(filters,{theme:offer.theme,month:offer.day.slice(0,7),day:offer.day,party:Number(conciergeQuery.party),guide:conciergeQuery.guide});
 suggestedSlot={day:offer.day,time:button.dataset.conciergeTime};
 render();location.hash='booking';$('#booking').scrollIntoView()
});
function calendarView(admin){
 const g=filters.guide;
 return `<section class="booking" id="booking"><p class="eyebrow">${t('demoSchedule')}</p><h2>${t(admin?'calendar':'availability')}</h2><div class="filter-grid"><label>${t('calendar')}<select data-filter="month">${monthOptions()}</select></label><label>${t('routes')}<select data-filter="theme">${['history','art','views',...(filters.places.length?['custom']:[])].map(k=>`<option value="${k}" ${filters.theme===k?'selected':''}>${t(k)} · ${packs[k]?.minutes??15+15*filters.places.length} min</option>`).join('')}</select></label><label>${t('size')}<input type="number" min="1" max="99" data-filter="party" value="${filters.party}"></label><label>${t('guide')}<select data-filter="guide"><option value="">${t('any')}</option>${[1,2,3,4,5].map(i=>`<option value="${i}" ${g==i?'selected':''}>${hostNames[i-1]}</option>`).join('')}</select></label></div><div class="date-panel"><div id="month-grid"></div><div id="slot-list" aria-live="polite"></div></div><p id="receipt" role="status">${receipt?requestReceipt():''}</p></section>`
}
let contactDraft={guest:'',email:'',phone:'',source:'phone'};
function contactFields(admin){
 return `<fieldset class="guest-fields"><legend>${t('contactDemo')}</legend>${['guest','email','phone'].map(k=>`<label>${t(k)}<input data-contact="${k}" type="${k==='email'?'email':k==='phone'?'tel':'text'}" maxlength="${k==='guest'?120:k==='email'?254:40}" ${k!=='phone'?'required':''} value="${esc(contactDraft[k])}"></label>`).join('')}${admin?`<label>${t('origin')}<select data-contact="source">${['phone','email','whatsapp','agency'].map(k=>`<option value="${k}" ${contactDraft.source===k?'selected':''}>${k==='whatsapp'?'WhatsApp':t(k==='phone'?'telephone':k)}</option>`).join('')}</select></label>`:''}</fieldset>`
}
document.addEventListener('input',({target:e})=>{if(e.dataset.contact)contactDraft[e.dataset.contact]=e.value});
const money=cents=>new Intl.NumberFormat(lang,{style:'currency',currency:'EUR'}).format(cents/100);
const checkoutLink=(token,label='checkout')=>`<a href="#checkout/${esc(token)}">${t(label)}</a>`;
function requestReceipt(){
 return esc(t('held')+' · '+receipt.reference)+' · '+checkoutLink(receipt.checkout,'trackRequest')
}
const bookingTime=value=>new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Rome'}).format(new Date(value));
function quoteLines(q){
 return `<dl class="quote-lines">${Object.entries({...q.items,total:q.total,paid:q.paid,balance:Math.max(0,q.balance)}).map(([k,v])=>`<div><dt>${t(k)}</dt><dd>${money(v)}</dd></div>`).join('')}${q.balance<0?`<div><dt>${t('adjustment')}</dt><dd>${money(-q.balance)}</dd></div>`:''}</dl>`
}
function quoteEditor(e){
 const q=e.quote;
 return `<details class="quote-editor" data-version="${q.version}" data-paid="${q.paid}"><summary>${t('mockQuote')} · ${money(q.total)}</summary>${quoteLines(q)}${checkoutLink(e.checkout)}
 ${['pending','accepted','confirmed'].includes(e.status)?`<label>${t('size')}<input data-quote-party type="number" min="1" value="${q.party}"></label>
 ${['lunch','booklet'].map(k=>`<label class="choice"><input data-extra="${k}" type="checkbox" ${q.extras.includes(k)?'checked':''}>${t(k)}</label>`).join('')}
 ${btn('previewQuote','previewQuote',e.id)}<div data-preview role="status"></div>`:''}</details>`
}
let guestQuote=null,paymentAttempt=null;
function checkoutToken(){return location.hash.match(/^#checkout\/([A-Za-z0-9_-]+)$/)?.[1]}
async function guestCheckout(quiet=false){
 const token=checkoutToken();if(!quiet)main.innerHTML=`<section class="card checkout"><h1>${t('checkout')}</h1><p role="status">…</p></section>`;
 try{
 const result=await api('checkout',{token});if(checkoutToken()!==token||quiet&&(busy||result.status===guestQuote?.status))return;
 guestQuote=result;const q=result.quote;
 const canPay=['accepted','confirmed'].includes(result.status)&&q.balance>0;
 const paymentReady=result.status==='accepted'&&result.notifications.includes('payment_ready');
 const confirmed=result.status==='confirmed'&&result.notifications.includes('booking_confirmed');
 const preview=paymentReady||confirmed?`<section class="notice-preview" aria-label="${t('notificationPreview')}"><p class="eyebrow">${t('notificationPreview')}</p>
 <h2>${t(confirmed?'confirmed':'paymentReady')}</h2><p>${t(confirmed?'confirmationPreviewText':'paymentPreviewText')}</p>
 ${paymentReady?btn('openPayment','openPayment','',true):''}</section>`:'';

 main.innerHTML=`<section class="card checkout"><a href="#tours">← ${t('privateTours')}</a><h1>${t('checkout')}</h1><p class="badge">${t('simulation')}</p>${preview}<h2>${t(result.theme)}</h2><p>${esc(result.reference)} · ${t(result.status==='pending'?'awaitGuide':result.status)} · ${t('size')} ${num(q.party)}</p><p>${esc(bookingTime(result.start))} · Europe/Rome · ${num(result.minutes)} ${t('minutes')}</p>${quoteLines(q)}
 ${canPay?`<label>${t('paymentOption')}<select id="payment-choice">${result.status==='accepted'?`<option value="deposit">${t('deposit')} · ${money(q.deposit)}</option>`:''}<option value="full">${t('fullBalance')} · ${money(q.balance)}</option></select></label><div class="actions">${btn('simulatePay','simulatePay','',true)}${btn('simulateFailure','simulateFailure')}</div>`:''}${btn('refreshQuote','refreshQuote')}</section>`
 }catch(e){if(!quiet&&token===checkoutToken())main.innerHTML=`<section class="card"><p>${t('error')}</p><a href="#tours">${t('privateTours')}</a></section>`}
}
document.addEventListener('input',({target:e})=>{const box=e.closest('.quote-editor');if(box)box.querySelector('[data-preview]').replaceChildren()});
window.addEventListener('hashchange',()=>{if(checkoutToken()||main.querySelector('.checkout'))render()});
function agendaItem(e){
 const active=['pending','accepted'].includes(e.status);
 const actions=active?`<details class="manage-booking"><summary>${t('manage')}</summary>
 <label>${t('reasonChange')}<input data-reason maxlength="500" required></label>
 <label>${t('guide')}<select data-recipient>${hostNames.map((name,i)=>String(i+1)===e.guide?'':`<option value="${i+1}">${name}</option>`).join('')}</select></label>
 ${e.preferred!==''?`<label class="choice"><input type="checkbox" data-consent>${t('subConsent')}</label>`:''}
 ${btn('transfer','transfer',e.id)} ${e.status==='pending'?btn('decline','decline',e.id):''}</details>`:'';
 return `<article class="agenda-item" data-from-guide="${esc(e.guide)}" data-from-status="${esc(e.status)}"><strong>${hostNames[Number(e.guide)-1]} · ${esc(e.start.slice(11,16))}</strong><p>${t(e.status==='pending'?'awaitGuide':e.status)} ${e.theme?' · '+t(e.theme):''} ${e.places?JSON.parse(e.places).map(placeName).join(' → '):''}</p>
 ${e.guest?`<p>${esc(e.guest)} · ${esc(e.email)} ${esc(e.phone||'')} · ${t('size')} ${num(e.party)} · ${esc(e.source)}<br>${esc(e.id)}</p>`:''}
 ${e.status==='pending'?btn('accept','accept',e.id):e.status==='blocked'?btn('unblock','unblock',e.id):''}${actions}${e.quote?quoteEditor(e):''}</article>`
}
async function submitRequest(manual){
 for(const el of document.querySelectorAll('[data-contact]'))if(!el.reportValidity())return;
 const payload={...filters,...contactDraft,time:$('#book-time').value,source:manual?contactDraft.source:'web'};
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)));
 const signature=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
 const saved=JSON.parse(sessionStorage.getItem('tour-request-attempt')||'null');
 const requestKey=saved?.signature===signature?saved.key:crypto.randomUUID();
 sessionStorage.setItem('tour-request-attempt',JSON.stringify({signature,key:requestKey}));
 const result=await api(manual?'manual':'request',{...payload,requestKey});
 sessionStorage.removeItem('tour-request-attempt');
 receipt=result;$('#receipt').innerHTML=requestReceipt();
 contactDraft={guest:'',email:'',phone:'',source:'phone'};
}
async function loadCalendar(){
 const grid=$('#month-grid');if(!grid)return;const ticket=++calendarLoad,admin=page==='calendar'&&state?.role==='manager';
 const panel=$('#slot-list');panel.inert=true;
 try{
 const days=await api('availability',filters),entries=admin?await api('agenda',filters):[];
 if(ticket!==calendarLoad||!grid.isConnected)return;
 const dates=Object.keys(days),offset=(new Date(dates[0]+'T12:00:00').getDay()+6)%7;
 grid.innerHTML=Array.from({length:7},(_,i)=>`<small>${new Intl.DateTimeFormat(lang,{weekday:'short'}).format(new Date(2024,0,1+i))}</small>`).join('')+'<span></span>'.repeat(offset)+dates.map(d=>`<button type="button" data-day="${d}" aria-pressed="${d===filters.day}" class="${days[d].length?'free':'full'}" ${!admin&&!days[d].length?'disabled':''}>${num(+d.slice(-2))}</button>`).join('');
 const slots=days[filters.day]||[];
 const requestedTime=suggestedSlot?.day===filters.day?suggestedSlot.time:null;
 const unavailable=requestedTime&&!slots.includes(requestedTime);
 suggestedSlot=null;
 $('#slot-list').innerHTML=`<h3>${new Intl.DateTimeFormat(lang,{dateStyle:'long'}).format(new Date(filters.day+'T12:00:00'))}</h3>`+(unavailable?`<p role="status">${t('conciergeSlotGone')}</p>`:'')+(slots.length?`<div class="actions"><select id="book-time" aria-label="${t('time')}">${slots.map(s=>`<option ${s===requestedTime?'selected':''}>${s}</option>`).join('')}</select>${contactFields(admin)}${btn(admin?'manual':'requestSlot',admin?'manual':'requestSlot','',true)}</div>`:`<p>${t('noSlots')}</p>`)+(admin?(filters.guide?btn('blockDay','blockDay'):'')+entries.filter(e=>e.start.startsWith(filters.day)&&(!filters.guide||filters.guide===e.guide)).map(agendaItem).join(''):'')
 }catch(e){if(grid.isConnected){grid.textContent=t('error');panel.textContent=''}}finally{if(ticket===calendarLoad)panel.inert=false}
}
document.addEventListener('change',({target:e})=>{
 const k=e.dataset.filter;if(!k||!e.value&&k!=='guide')return;
 filters[k]=k==='party'?Number(e.value):e.value;
 if(k==='month')filters.day=e.value+'-01';
 loadCalendar()
});
document.addEventListener('click',({target:e})=>{if(e.dataset.day){filters.day=e.dataset.day;loadCalendar()}});
function login(){
 const places=['campo','gaia','baptistry','facciatone','duomo','scala','domenico'];
 main.innerHTML=`<section class="landscape"><div><p class="eyebrow">EXPLORIAMO · TOSCANA</p><h1>${t('hostTitle')}</h1><div class="welcome-links"><a href="#booking">${t('availability')} →</a><a href="#concierge">${t('findWalk')} →</a>${whatsappLink()}</div></div></section><section id="hosts" class="host-story"><div><p class="eyebrow">EXPLORIAMO</p><h2>${t('founders')}</h2><p>${t('hostIntro')}</p><a href="#about">${t('about')} →</a></div><figure><img src="/brand/partners.png" alt="${t('founders')}" fetchpriority="high"><figcaption>${t('founders')}</figcaption></figure></section>${conciergePanel()}${calendarView(false)}${toursPanel()}<section id="walk" class="plates"><h2>${t('seven')}</h2><p>${t('fit')}</p><dl class="walk-facts"><div><dt>${t('planned')}</dt><dd>≈ ${num(105)} ${t('minutes')}</dd></div><div><dt>${t('meeting')}</dt><dd>Piazza del Campo</dd></div><div><dt>${t('endPoint')}</dt><dd>Piazza San Domenico</dd></div><div><dt>${t('language')}</dt><dd>English</dd></div></dl><p>${t('terrain')}</p><a href="https://www.google.com/maps/search/?api=1&amp;query=Piazza+del+Campo+Siena" target="_blank" rel="noopener">${t('meetMap')} ↗</a><details class="public-stops" open><summary>${t('places')} (${num(places.length)})</summary><div class="stops-gallery">${places.map(k=>`<figure><img src="/photos/${k}.webp" alt="${esc(catalogue[k].places[0])}" loading="lazy"><figcaption>${esc(catalogue[k].places[0].split(' — ')[0])}</figcaption></figure>`).join('')}</div></details></section><section class="signin" id="staff"><p class="eyebrow">${t('workspace')}</p><h2>${t('login')}</h2><p class="subtle">${t('purpose')}</p><form id="login">${field('name','','text','autocomplete="username" required')}${field('password','','password','autocomplete="current-password" required')}<button class="primary">${t('login')} →</button></form></section>`
}
function title(b,l){return b.titles[l]||t('missing')}
function routes(){main.innerHTML=`<div class="row"><h1>${t('routes')}</h1>${btn('new','new','','true')}</div>`+[...state.tours].sort((a,b)=>Number(b.id==='siena-seven')-Number(a.id==='siena-seven')).map(r=>{let b=JSON.parse(r.draft),v=state.versions.find(v=>v.tour===r.id);return `<article class="hero"><div class="grid"><div>${badge(v?'published':'draft')}<h2>${esc(title(b,b.language))}</h2><p>${esc(b.meeting)}</p>${stats(b)}${btn('review','read',r.id,true)} ${btn('edit','edit',r.id)} ${!v&&state.role==='manager'?btn('delete','delete',r.id):''}</div>${picture(b.stops[r.id==='siena-seven'?b.stops.length-1:0],b.language,'route-cover')||map(b.stops)}</div></article>`}).join('')}
const keys=['title','cue','script','question','answer','safety','directions','sources'];
const blank=()=>Object.fromEntries(keys.map(k=>[k,'']));
function newStop(){return {id:crypto.randomUUID(),lat:43.3184,lng:11.3318,minutes:10,content:{}}}
function editor(){
 const b=edit.body,l=editLang;
 main.innerHTML=`<div class="actions">${btn('back','nav','routes')}</div><h1>${esc(b.titles[l]||t('new'))}</h1><div class="actions">${btn(preview?'edit':'review','preview')}${btn('save','save','',true)}${state.role==='manager'?btn('publish','publish'):''}</div><div class="card stack">${langBox('editLang','language',l)}${preview?stats(b)+map(b.stops):`${field('title',b.titles[l],'text','data-tour-title')}${field('meeting',b.meeting,'text','data-root="meeting"')}${field('access',b.access,'text','data-root="access"')}${langBox('defaultLang','defaultLang',b.language)}<label class="choice"><input type="checkbox" id="approved" ${b.approved.includes(l)?'checked':''}>${t('approved')}</label>`}</div>`+
 b.stops.map((s,i)=>{const c=s.content[l]||blank();return preview?`<article class="card stop-plate">${picture(s,l)}<h3>${num(i+1)} · ${esc(c.title||t('missing'))}</h3>${content(c)}</article>`:`<details class="panel" data-stop="${esc(s.id)}"><summary>${num(i+1)} · ${esc(c.title||t('missing'))}</summary><div class="stack"><div data-photo-preview>${picture(s,l)}</div><label>${t('photo')}<input type="file" accept="image/jpeg,image/png,image/webp" data-photo></label>${keys.map(k=>area(k,c[k],`data-text="${k}"`)).join('')}<div class="grid">${['lat','lng','minutes'].map(k=>field(k,s[k],'number',`step="any" data-stop-field="${k}"`)).join('')}</div><div class="actions">${i?btn('up','up',s.id):''}${b.stops.length>1?btn('remove','remove',s.id):''}</div></div></details>`}).join('')+(preview?'':btn('add','add'))
}
function linkedLines(value){
 return value.split('\n').map(line=>{
   let url;try{url=new URL(line)}catch{return esc(line)}
   if(url.protocol!=='https:')return esc(line);
   const name=url.hostname==='www.google.com'&&url.pathname.startsWith('/maps/')?'Google Maps':url.hostname.replace(/^www\./,'');
   return `<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${esc(name)} ↗</a>`
 }).join('<br>')
}
function content(c){return `<p class="cue">${esc(c.cue)}</p>`+['script','question','safety','directions','sources'].filter(k=>c[k]).map(k=>`<details><summary>${t(k)}</summary><p>${['sources','directions'].includes(k)?linkedLines(c[k]):esc(c[k])}</p>${k==='question'?`<p>${esc(c.answer)}</p>`:''}</details>`).join('')}
function assignmentForm(){
 if(state.role!=='manager'||!state.versions.length)return '';
 return `<details class="panel" id="schedule"><summary>${t('assign')}</summary><form id="assign"><label>${t('published')}<select id="version" name="version">${state.versions.map(v=>{const b=JSON.parse(v.body);return `<option value="${esc(v.id)}">${esc(title(b,b.language))} · v${num(v.number)}</option>`}).join('')}</select></label><div class="grid"><label>${t('guide')}<select name="guide">${state.guides.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}</select></label>${langBox('assignLang','language',JSON.parse(state.versions[0].body).language,JSON.parse(state.versions[0].body).approved)}${field('time','','datetime-local','required')}${field('size',8,'number','min="1" max="999" required')}</div><button class="primary">${t('assign')}</button></form></details>`
}
function assignments(){main.innerHTML=`<h1>${t(page)}</h1>`+(page==='assignments'?assignmentForm():'')+
 (state.assignments.map(merged).filter(a=>page!=='reports'||['completed','aborted'].includes(viewState(a).status)).map(a=>{
 const b=JSON.parse(a.body),v=viewState(a);return `<article class="card departure">${picture(b.stops[0],a.language,'departure-photo')}${badge(v.status)}<h2>${esc(title(b,a.language))}</h2><p>${date(a.start)} · ${t('size')} ${num(a.size)} · v${num(a.number)}</p>${page==='reports'?`<p>${t('elapsed')} · ${clock(v.seconds)}</p>${a.events.filter(e=>e.note).map(e=>`<p><b>${t(e.kind==='skip'?'skip':'note')}</b> ${esc(b.stops.find(s=>s.id===e.stop)?.content[a.language]?.title||'')} · ${esc(e.note)}</p>`).join('')}`:state.role==='guide'?btn(cache.assignments.some(x=>x.id===a.id)?'open':'download','open',a.id,true):''}</article>`}).join('')||`<p>${t('empty')}</p>`)}
function pace(b,v){
 if(v.status==='ready')return '';
 const planned=b.stops.slice(0,v.pos).reduce((sum,s)=>sum+s.minutes,0);
 const delta=Math.round(v.seconds/60)-planned;
 return `<span>${t('pace')} · ${num(delta>0?delta:-delta)} ${t('minutes')} ${t(delta>0?'behind':'ahead')}</span>`
}
const clock=sec=>[Math.floor(sec/3600),Math.floor(sec%3600/60),sec%60].map(n=>n.toLocaleString(lang,{minimumIntegerDigits:2,useGrouping:false})).join(':');
function cockpit(){
 const a=current(),b=JSON.parse(a.body),v=viewState(a),i=browse??Math.min(v.pos,b.stops.length-1),s=b.stops[i],c=s.content[delivery],ended=['completed','aborted'].includes(v.status),live=v.status==='active',atNext=i===v.pos;
 main.innerHTML=`<div class="actions">${btn('back','nav','assignments')}${badge(navigator.onLine?'online':'offline')}${cache.pending.length?badge('pending'):''}</div><div class="row"><h1>${esc(title(b,delivery))}</h1>${langBox('delivery','language',delivery,b.approved)}</div><div class="stats">${badge(v.status)}<span>${t('elapsed')} <strong id="timer">${clock(v.seconds)}</strong></span>${pace(b,v)}</div><div class="grid"><article class="card"><p class="eyebrow">${t('stops')} · ${num(i+1)} / ${num(b.stops.length)}</p><h2>${esc(c?.title||t('missing'))}</h2>${picture(s,delivery)}${c?content(c):''}<div class="actions">${i>0?btn('previous','previous'):''}${i<b.stops.length-1?btn('next','next'):''}</div></article><section class="card"><p class="eyebrow">${t('map')}</p>${map(b.stops,i,gps?.point)}<p>${t('meeting')} · ${esc(b.meeting)}</p>${b.access?`<p>${t('access')} · ${esc(b.access)}</p>`:''}${btn('gps','gps')}<p role="status">${gps?(gps.failed?t('manual'):`${t('accuracy')} ±${num(gps.accuracy)} m · ${t('distance')} ${num(gps.distance)} m · ${t(gps.near?'near':'manual')}`):''}</p></section></div><section class="card">${!ended?area('note','','id="issue"'):''}<div class="actions">${v.status==='ready'?btn('start','event','start',true):''}${live&&atNext?btn('visit','event','visit',true)+btn('skip','event','skip'):''}${live&&v.pos===b.stops.length?btn('finish','event','finish',true):''}${live?btn('pause','event','pause'):''}${v.status==='paused'?btn('resume','event','resume',true):''}${(live||v.status==='paused')?btn('abort','event','abort'):''}</div></section>`
}
async function enquiries(){
 main.innerHTML=`<h1>${t('enquiries')}</h1><div id="enquiries"></div>`;
 const panel=$('#enquiries');
 try{
  const data=await api('enquiries');
  if(!panel.isConnected)return;
  panel.innerHTML=`<h2>${t('contactLink')}</h2>${data.messages.map(item=>`<article class="card"><h3>${esc(item.subject)}</h3><p>${esc(item.name)} · ${esc(item.email)} · ${esc(date(item.created))}</p><p class="enquiry-text">${esc(item.message)}</p></article>`).join('')||`<p>${t('noPages')}</p>`}
  <h2>${t('newsletterLabel')}</h2><ul>${data.subscribers.map(item=>`<li>${esc(item.name)} · ${esc(item.email)} · ${esc(date(item.consented))}</li>`).join('')}</ul>${data.subscribers.length?'':`<p>${t('noPages')}</p>`}`;
 }catch{if(panel.isConnected)panel.textContent=t('error')}
}
async function loadBookingInbox(){
 if(state?.role!=='manager')return;
 const panel=$('#booking-notifications'),staff=state;
 try{
  const alerts=await api('notifications');
  if(staff!==state)return;
  const nav=$('[data-action="nav"][data-id="bookingInbox"]');
  const unread=alerts.filter(item=>!item.read_at).length;
  if(nav)nav.textContent=t('bookingInbox')+(unread?' ('+num(unread)+')':'');
  if(!panel?.isConnected)return;
  const stamp=JSON.stringify(alerts);
  if(panel.dataset.snapshot===stamp)return;
  panel.dataset.snapshot=stamp;
  panel.innerHTML=alerts.map(item=>`<article class="card">
   <p class="eyebrow">${t('notificationPreview')}${item.read_at?'':' · '+t('newNotice')}</p>
   <h2>${t('requestAlert')}</h2>
   <p>${t(item.theme)} · ${esc(bookingTime(item.start))} · Europe/Rome · ${t('size')} ${num(item.party)}</p>
   <p>${esc(item.reference)} · ${t(item.status==='pending'?'awaitGuide':item.status)}</p>
   <button type="button" data-action="viewRequestNotice" data-id="${esc(item.reference)}" data-day="${esc(item.start.slice(0,10))}">${t('openRequestCalendar')}</button>
  </article>`).join('')||`<p>${t('noPages')}</p>`;
 }catch{if(panel?.isConnected)panel.textContent=t('error')}
}
function render(){
 if(state?.role==='manager'&&page==='bookingInbox'&&!checkoutToken()){
  main.innerHTML=`<h1>${t('bookingInbox')}</h1><div id="booking-notifications" aria-live="polite"></div>`;
  frame();return
 }
 frame();if(checkoutToken()){guestCheckout();return}if(!state){if(location.hash==='#about'){aboutPage();return}login();updatePlan();loadCalendar();return}if(page==='enquiries'&&state.role==='manager'){enquiries();return}if(page==='calendar'){main.innerHTML=calendarView(true);loadCalendar();return}
 if(page==='editor')editor();else if(page==='routes')routes();else if(page==='cockpit')cockpit();else assignments()
}
async function refresh(){state=await api('state');if(cache.user!==state.user){cache={user:state.user,assignments:[],pending:[]};await stored('download',cache)}}
async function sync(){
 if(!state||!cache.pending.length||!navigator.onLine)return;
 for(const id of new Set(cache.pending.map(p=>p.a))){
 const sent=cache.pending.filter(p=>p.a===id);await api('events',{id,events:sent.map(p=>p.e)});
 for(const a of [state.assignments.find(a=>a.id===id),cache.assignments.find(a=>a.id===id)].filter(Boolean)){const ids=new Set(a.events.map(e=>e.id));a.events.push(...sent.filter(p=>!ids.has(p.e.id)).map(p=>p.e))}
 cache.pending=cache.pending.filter(p=>!sent.includes(p));await stored('download',cache)
 }
}
async function event(kind){
 const a=current(),v=viewState(a),s=JSON.parse(a.body).stops[v.pos],note=$('#issue')?.value.trim()||'';
 if(kind==='skip'&&!note){msg('reason');$('#issue').focus();return}
 if(kind==='abort'&&!confirm(t('abort')+'?'))return;
 const e={id:crypto.randomUUID(),kind,at:new Date().toISOString(),stop:s?.id||'',note};
 cache.pending.push({a:a.id,e});await stored('download',cache);browse=null;gps=null;render();
 try{await sync();render()}catch(err){msg(err.status===409?'conflict':'pending')}
}
async function save(publish){
 if(publish && edit.body.stops.some(s=>!sourceFor(s))){msg('photoNeeded');return}
 await api('save',{id:edit.id,revision:edit.revision,body:edit.body});edit.revision++;
 if(publish)await api('publish',{id:edit.id,revision:edit.revision});
 await refresh();page='routes';render();msg('saved')
}
function locate(){
 const id=activeId,idx=browse??Math.min(viewState(current()).pos,JSON.parse(current().body).stops.length-1),s=JSON.parse(current().body).stops[idx];
 function show(value){if(page==='cockpit'&&activeId===id&&(browse??Math.min(viewState(current()).pos,JSON.parse(current().body).stops.length-1))===idx){gps=value;preserveRender()}}
 if(!navigator.geolocation)return show({failed:true});
 navigator.geolocation.getCurrentPosition(({coords:c})=>{const rad=Math.PI/180,dy=(s.lat-c.latitude)*rad,dx=(s.lng-c.longitude)*rad;const dist=6371000*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(dy/2)**2+Math.cos(c.latitude*rad)*Math.cos(s.lat*rad)*Math.sin(dx/2)**2)));show({point:[c.longitude,c.latitude],accuracy:Math.round(c.accuracy),distance:Math.round(dist),near:c.accuracy<=35&&dist<=35})},()=>show({failed:true}),{enableHighAccuracy:true,timeout:10000})
}
function preserveRender(){const inputs=[...main.querySelectorAll('input,textarea,select')].map(e=>[e.value,e.checked]),open=[...main.querySelectorAll('details')].map(d=>d.open);render();[...main.querySelectorAll('input,textarea,select')].forEach((e,i)=>{if(inputs[i]&&e.type!=='file'){e.value=inputs[i][0];if(e.type==='checkbox')e.checked=inputs[i][1]}});main.querySelectorAll('details').forEach((d,i)=>d.open=!!open[i])}
document.addEventListener('input',({target:e})=>{
 if(page!=='editor')return;
 const s=edit.body.stops.find(s=>s.id===e.closest('[data-stop]')?.dataset.stop);
 if(e.hasAttribute('data-tour-title'))edit.body.titles[editLang]=e.value;
 if(e.dataset.root)edit.body[e.dataset.root]=e.value;
 if(e.dataset.text){s.content[editLang]??=blank();s.content[editLang][e.dataset.text]=e.value}
 if(e.dataset.stopField)s[e.dataset.stopField]=Number(e.value);
 if(e.hasAttribute('data-tour-title')||e.dataset.text){edit.body.approved=edit.body.approved.filter(l=>l!==editLang);$('#approved').checked=false}
});
document.addEventListener('change',async({target:e})=>{
 if(e.hasAttribute('data-photo')&&e.files[0]){
   const section=e.closest('[data-stop]'),stop=edit.body.stops.find(s=>s.id===section.dataset.stop);
   await guarded(async()=>{stop.photo=await resizePhoto(e.files[0]);section.querySelector('[data-photo-preview]').innerHTML=picture(stop,editLang)});
 }
 if(e.id==='ui'){lang=e.value;localStorage.ui=lang;if(state)localStorage['locale:'+state.user]=lang;preserveRender();if(state)try{await api('locale',{locale:lang})}catch{}}
 if(e.id==='delivery'){delivery=e.value;localStorage['delivery:'+activeId]=delivery;const note=$('#issue')?.value;render();if($('#issue'))$('#issue').value=note}
 if(e.id==='editLang'){editLang=e.value;editor()}
 if(e.id==='defaultLang')edit.body.language=e.value;
 if(e.id==='approved'){edit.body.approved=edit.body.approved.filter(l=>l!==editLang);if(e.checked)edit.body.approved.push(editLang)}
 if(e.id==='version'){const b=JSON.parse(state.versions.find(v=>v.id===e.value).body);$('#assignLang').innerHTML=options(b.language,b.approved)}
});
async function guarded(fn){if(busy)return;busy=true; main.inert=true; document.body.setAttribute("aria-busy","true");msg('');try{await fn()}catch(err){problem(err)}finally{busy=false;main.inert=false;document.body.removeAttribute("aria-busy")}}
document.addEventListener('submit',e=>{e.preventDefault();const form=e.target,data=Object.fromEntries(new FormData(form));guarded(async()=>{
 if(form.id==='concierge-form')return searchConcierge(form);
 if(form.id==='login'){await api('login',data);await refresh();lang=resolveLanguage(localStorage['locale:'+state.user]||state.locale||lang);page=state.role==='guide'?'assignments':'routes';render()}
 if(form.id==='assign'){await api('assign',{...data,size:Number(data.size),start:new Date(data.time).toISOString(),language:$('#assignLang').value});await refresh();render();msg('saved')}
})});
document.addEventListener('click',({target})=>{const el=target.closest('[data-action]');if(!el)return;guarded(async()=>{
 const {action:a,id}=el.dataset;
 if(a==='refreshQuote')return guestCheckout();
 if(a==='openPayment'){requestAnimationFrame(()=>$('#payment-choice')?.focus());return}
 if(a==='viewRequestNotice'){
  await api('notification-read',{id});
  filters.day=el.dataset.day;filters.month=filters.day.slice(0,7);filters.guide='';
  page='calendar';render();return
 }
 if(a==='previewQuote'||a==='commitQuote'){
  const box=el.closest('.quote-editor'),body={id,version:Number(box.dataset.version),paid:Number(box.dataset.paid),party:Number(box.querySelector('[data-quote-party]').value),extras:[...box.querySelectorAll('[data-extra]:checked')].map(e=>e.dataset.extra)};
  const result=await api(a==='previewQuote'?'quote-preview':'quote-save',body);
  if(a==='commitQuote'){await loadCalendar();msg('saved');return}
  box.querySelector('[data-preview]').innerHTML=`<p>${money(result.old.total)} → ${money(result.proposed.total)} · Δ ${money(result.proposed.delta)}</p>${quoteLines(result.proposed)}${btn('applyQuote','commitQuote',id,true)}`;return
 }
 if(a==='simulatePay'||a==='simulateFailure'){
  const args={token:checkoutToken(),version:guestQuote.quote.version,paid:guestQuote.quote.paid,choice:$('#payment-choice').value,success:a==='simulatePay'};
  const signature=JSON.stringify(args);if(paymentAttempt?.signature!==signature)paymentAttempt={signature,key:crypto.randomUUID()};
  const result=await api('demo-payment',{...args,attempt:paymentAttempt.key});paymentAttempt=null;await guestCheckout();msg(result.success?'confirmed':'failedPayment');return
 }
 if(['requestSlot','manual','transfer','decline','accept','unblock','blockDay'].includes(a)){
  if(a==='requestSlot'||a==='manual'){await submitRequest(a==='manual')}
  else if(a==='decline'||a==='transfer'){
   const item=el.closest('.agenda-item'),reason=item.querySelector('[data-reason]');if(!reason.reportValidity())return;
   const consent=item.querySelector('[data-consent]');if(a==='transfer'&&consent&&!consent.checked){msg('subConsent');return}
   await api(a,{id,fromGuide:item.dataset.fromGuide,fromStatus:item.dataset.fromStatus,reason:reason.value,target:item.querySelector('[data-recipient]').value,consent:!!consent?.checked})
  }
  else await api(a==='blockDay'?'block':a,{...filters,id});
  await loadCalendar();return
 }
 if(a==='logout'){contactDraft={guest:'',email:'',phone:'',source:'phone'};receipt=null;await sync();if(cache.pending.length)return msg('queue');await api('logout',{});await stored('download',null);cache={user:'',assignments:[],pending:[]};state=null;sessionStorage.removeItem('cockpit')}
 if(a==='nav'){sessionStorage.removeItem('cockpit');page=id;if(navigator.onLine)try{await refresh()}catch(e){if(e.status)throw e}}
 if(a==='delete'){const r=state.tours.find(r=>r.id===id);if(!confirm(t('delete')+'?'))return;await api('delete',{id,revision:r.revision});await refresh()}
 if(['new','edit','read'].includes(a)){const r=state.tours.find(r=>r.id===id);edit=r?{id,revision:r.revision,body:JSON.parse(r.draft)}:{id:crypto.randomUUID(),revision:0,body:{language:lang,titles:{},meeting:'',access:'',approved:[],stops:[newStop()]}};editLang=edit.body.language;page='editor';preview=a==='read'}
 if(a==='add')edit.body.stops.push(newStop());
 if(a==='remove')edit.body.stops=edit.body.stops.filter(s=>s.id!==id);
 if(a==='up'){const arr=edit.body.stops,i=arr.findIndex(s=>s.id===id);[arr[i-1],arr[i]]=[arr[i],arr[i-1]]}
 if(a==='preview')preview=!preview;
 if(a==='save'||a==='publish')return save(a==='publish');
 if(a==='open'){const item=state.assignments.find(a=>a.id===id);cache.assignments=cache.assignments.filter(a=>a.id!==id);cache.assignments.push(structuredClone(item));await stored('download',cache);activeId=id;sessionStorage.cockpit=id;delivery=localStorage['delivery:'+id]||item.language;page='cockpit';browse=null;gps=null}
 if(a==='previous'||a==='next'){const v=viewState(current()),last=JSON.parse(current().body).stops.length-1;browse=Math.max(0,Math.min(last,(browse??Math.min(last,v.pos))+(a==='next'?1:-1)));gps=null}
 if(a==='event')return event(id);
 if(a==='gps')return locate();
 render()
})});
async function boot(){
 try{await refresh();lang=resolveLanguage(localStorage['locale:'+state.user]||state.locale||lang);await sync()}
 catch(e){if(!e.status&&cache.assignments.length)state={user:cache.user,role:'guide',assignments:structuredClone(cache.assignments)};else if(e.status===401)state=null}
 page=state?.role==='guide'?'assignments':'routes';
 const last=state?.role==='guide'&&state.assignments.find(a=>a.id===sessionStorage.cockpit);
 if(last){page='cockpit';activeId=last.id;delivery=localStorage['delivery:'+last.id]||last.language}
 render()
}
window.addEventListener('online',()=>guarded(async()=>{if(!state)return;await refresh();await sync();await api('locale',{locale:lang});preserveRender()}));
window.addEventListener('offline',()=>{if(page==='cockpit')preserveRender()});
setInterval(()=>{if($('#timer'))$('#timer').textContent=clock(viewState(current()).seconds)},1000);
setInterval(()=>{
 if(document.hidden||!navigator.onLine||busy)return;
 if(state?.role==='manager')loadBookingInbox();
 if(checkoutToken()&&guestQuote?.status==='pending')guestCheckout(true);
},10000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js');
await boot();
if(['#booking','#concierge'].includes(location.hash))$(location.hash)?.scrollIntoView();
