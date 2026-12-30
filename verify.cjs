/* Run from app/. Uses an isolated temporary database and disposable browser profile. */
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tour-check-'));
const port=18765,base='http://localhost:'+port;
const server=spawn('python3',['server.py'],{cwd:__dirname,env:{...process.env,TOUR_DATA:dir,TOUR_PORT:String(port)},stdio:['ignore','pipe','ignore']});
async function run(){
 await new Promise((ok,fail)=>{server.stdout.once('data',ok);server.once('exit',()=>fail(Error('server stopped')))});
 const accounts=Object.fromEntries(fs.readFileSync(path.join(dir,'demo-accounts.txt'),'utf8').trim().split('\n').map(l=>l.split(' ')));
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try {
 const context=await browser.newContext({viewport:{width:390,height:844}}),p=await context.newPage();p.setDefaultTimeout(7000);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const use=async (action,id)=>{await p.locator(`[data-action="${action}"]${id?'[data-id="'+id+'"]':''}`).first().click();await p.waitForFunction(()=>!document.body.hasAttribute('aria-busy'))};
 const locales=['en','it','es','pt-PT','fr','de'];
 async function screens(){for(const l of locales){await p.selectOption('#ui',l);await p.waitForFunction(()=>document.documentElement.lang===document.querySelector('#ui').value);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'horizontal overflow '+l)}await p.selectOption('#ui','en')}
 async function login(name){await p.locator('[name=name]').fill(name);await p.locator('[name=password]').fill(accounts[name]);await p.locator('#login button').click();await p.locator('nav button').first().waitFor()}
 await p.goto(base+'/contattaci/');
 const visitor=p.locator('#visitor-form');
 await visitor.locator('[name=name]').fill('Demo Visitor');await visitor.locator('[name=email]').fill('visitor@example.test');
 await visitor.locator('[name=subject]').fill('Siena question');await visitor.locator('[name=message]').fill('Is the walk suitable for families?');
 await visitor.locator('button').click();await visitor.getByRole('status').getByText('Your message has been received.').waitFor();
 await p.goto(base+'/iscriviti/');await visitor.locator('[name=name]').fill('Demo Visitor');
 await visitor.locator('[name=email]').fill('visitor@example.test');await visitor.locator('[name=consent]').check();
 await visitor.locator('button').click();await visitor.getByRole('status').getByText('Your newsletter signup has been recorded.').waitFor();
 const archived=['/contenuti/','/chi-siamo/','/team/renzo-cambi/','/catalogo-storico/','/tour-search/','/lo-stagno/','/scheda-di-autovalutazione/','/editorial-content.json'];
 for(const slug of archived){
  assert.equal((await context.request.get(base+slug)).status(),404,slug);
  assert.equal(await p.locator('a[href="'+slug+'"]').count(),0);
 }
 await p.goto(base+'/#concierge');
 const planner=p.locator('#concierge-form');
 await planner.waitFor();
 for(const slug of archived)assert.equal(await p.locator('a[href="'+slug+'"]').count(),0);
 await planner.locator('[name=interest]').selectOption('history');
 const futureDay=new Date(Date.now()+8*86400000).toISOString().slice(0,10);
 await planner.locator('[name=day]').fill(futureDay);
 await planner.locator('[name=party]').fill('99');
 await planner.locator('button').click();
 await p.getByText('No matching openings',{exact:false}).waitFor();
 await planner.locator('[name=party]').fill('2');
 await planner.locator('button').click();
 const offer=p.locator('.concierge-offer').filter({hasText:'Historic Siena'});
 await offer.getByText('€300.00',{exact:true}).waitFor();
 await p.selectOption('#ui','it');
 await p.locator('.concierge-offer').first().waitFor();
 await p.selectOption('#ui','en');
 const suggested=offer.locator('button').last(),time=await suggested.innerText();
 await suggested.click();
 await p.waitForFunction(time=>document.querySelector('#book-time')?.value===time,time);
 const handoff=await context.request.get(base+'/contact/whatsapp',{maxRedirects:0});
 assert.equal(handoff.status(),302);
 assert.match(handoff.headers().location,/^https:\/\/wa\.me\/\d+$/);
 await p.goto(base+'/contattaci/');await p.locator('#editorial-header nav a[href="/"]').click();
 await p.waitForURL(base+'/');await p.locator('.guest-nav [href="/"]').waitFor();await p.locator('.guest-nav [href="#about"]').click();await p.locator('.bio-grid article').first().waitFor();assert.equal(await p.locator('.bio-grid article').count(),5);await p.locator('.about-page [href="#tours"]').click();await p.locator('.tour-grid article').first().waitFor();assert.equal(await p.locator('.tour-grid article').count(),3);await p.locator('[data-place=scala]').check();await p.locator('[data-pack=custom]').click();assert.equal(await p.locator('[data-filter=theme]').inputValue(),'custom');await p.locator('[data-pack=history]').click();await screens();await login('shawn');await screens();await use('nav','enquiries');await p.getByText('Siena question').waitFor();await p.locator('#enquiries li').filter({hasText:'visitor@example.test'}).waitFor();
 const editor=await browser.newPage();await editor.goto(base+'/#staff');
 await editor.locator('#login [name=name]').fill('editor');await editor.locator('#login [name=password]').fill(accounts.editor);
 await editor.locator('#login button').click();await editor.getByRole('heading',{name:'Playbooks'}).waitFor();
 assert.equal(await editor.locator('[data-action=nav][data-id=calendar]').count(),0);
 assert.equal((await editor.request.get(base+'/api/bookings')).status(),403);
 await editor.close();
 await use('nav','calendar');
 await p.selectOption('[data-filter=guide]','3');
 const month=new Date();month.setMonth(month.getMonth()+1,1);
 const future=month.getFullYear()+'-'+String(month.getMonth()+1).padStart(2,'0');
 await p.locator('[data-filter=month]').selectOption(future);
 const free=p.locator('#month-grid button.free[data-day^="'+future+'"]');await free.first().waitFor();
 const day=await free.first().getAttribute('data-day');await free.first().click();
 await use('blockDay');await p.locator('[data-action=unblock]').waitFor();
 await use('logout');
 await p.selectOption('[data-filter=guide]','3');
 await p.locator('#month-grid [data-day="'+day+'"][disabled]').waitFor();
 await p.locator('#month-grid button.free').first().click();await p.locator('[data-contact=guest]').fill('Demo Guest');await p.locator('[data-contact=email]').fill('demo@example.test');
 const [submitted]=await Promise.all([
  p.waitForResponse(response=>response.url()===base+'/api/bookings'&&response.request().method()==='POST'),
  use('requestSlot')
 ]);
 assert.equal(submitted.status(),201);
 const booking=await submitted.json(),requestBody=submitted.request().postDataJSON();
 const replay=await p.request.post(base+'/api/bookings',{data:requestBody});
 assert.equal(replay.status(),201);assert.deepEqual(await replay.json(),booking);
 const conflict=await p.request.post(base+'/api/bookings',{data:{...requestBody,requestKey:randomUUID()}});
 assert.equal(conflict.status(),409);
 assert.equal((await p.request.get(base+'/api/bookings')).status(),401);
 assert((await p.locator('#receipt').innerText()).includes('Pending guide acceptance'));
 const trackUrl=await p.locator('#receipt a').getAttribute('href');
 const pendingGuest=await browser.newPage();await pendingGuest.goto(base+'/'+trackUrl);
 await pendingGuest.getByText('Pending acceptance',{exact:false}).first().waitFor();
 assert.equal(await pendingGuest.locator('.notice-preview').count(),0);
 await pendingGuest.close();
 await login('shawn');await use('nav','bookingInbox');
 const inbox=await p.request.get(base+'/api/bookings');
 assert.equal(inbox.status(),200);
 assert.equal((await inbox.json()).filter(row=>row.reference===booking.reference).length,1);
 await p.locator('#booking-notifications').getByText(booking.reference,{exact:false}).waitFor();
 await p.getByRole('heading',{name:'Booking request received'}).first().waitFor();
 await p.getByRole('button',{name:'Booking inbox (1)',exact:true}).waitFor();
 await use('viewRequestNotice');await use('accept');await p.getByText(/Guide accepted/).waitFor();
 await Promise.all([p.waitForResponse(r=>r.url().endsWith('/api/agenda')),p.selectOption('[data-filter=guide]','')]);await p.waitForFunction(()=>!document.querySelector('#slot-list').inert);
 await p.locator('[data-contact=guest]').fill('Manual Guest');await p.locator('[data-contact=email]').fill('manual@example.test');await p.locator('[data-contact=source]').selectOption('whatsapp');
 await use('manual');const manual=p.locator('.agenda-item').filter({hasText:'manual@example.test'});await manual.locator('.manage-booking summary').click();await manual.locator('[data-reason]').fill('Guest changed plans');await manual.locator('[data-action=decline]').click();await manual.getByText(/Declined/).waitFor();
 const accepted=p.locator('.agenda-item').filter({hasText:'demo@example.test'});
 await accepted.locator('.quote-editor summary').click();await accepted.locator('[data-quote-party]').fill('3');
 await accepted.locator('[data-extra=lunch]').check();await use('previewQuote');await use('commitQuote');
 await accepted.locator('.quote-editor summary').click();
 const guest=await browser.newPage();await guest.goto(base+'/'+await accepted.locator('.quote-editor a').getAttribute('href'));
 await guest.locator('.notice-preview').getByText('Your payment link is ready').waitFor();await guest.locator('[data-action=openPayment]').click();await guest.locator('[data-action=simulateFailure]').click();await guest.getByText(/Simulation failed/).waitFor();assert.equal(await guest.locator('.notice-preview').getByText('Booking confirmed').count(),0);
 await guest.locator('[data-action=simulatePay]').click();await guest.locator('.notice-preview').getByText('Booking confirmed').waitFor();await guest.reload();await guest.locator('.notice-preview').getByText('Booking confirmed').waitFor();
 assert((await guest.locator('.quote-lines').innerText()).includes('124.50'));
 await guest.locator('[data-action=simulatePay]').click();await guest.waitForFunction(()=>!document.querySelector('[data-action=simulatePay]'));
 await guest.close();
 await use('nav','routes');
 await use('new');await p.locator('[data-tour-title]').fill('Five stop field test');await p.locator('[data-root=meeting]').fill('Test gate');
 for(let i=0;i<4;i++)await use('add');
 for(let i=0;i<5;i++){const stop=p.locator('[data-stop]').nth(i);await stop.locator('summary').click();await stop.locator('[data-photo]').setInputFiles(path.join(__dirname,'public/photos/campo.webp'));await stop.locator('[data-photo-preview] img').waitFor();for(const k of ['title','cue','script'])await stop.locator('[data-text='+k+']').fill(k+' '+(i+1))}
 await screens();await p.locator('#approved').check();await use('preview');await screens();await use('publish');await p.getByRole('heading',{name:'Five stop field test'}).waitFor();
 await use('nav','assignments');await screens();await p.locator('#schedule summary').click();const version=await p.locator('#version option').evaluateAll(o=>o.find(x=>x.textContent.includes('Five stop')).value);await p.selectOption('#version',version);await p.locator('[name=time]').fill('2026-12-23T12:00');await p.locator('#assign button').click();await p.getByRole('heading',{name:'Five stop field test'}).waitFor();
 await use('logout');await login('rafey');const card=p.locator('article').filter({hasText:'Five stop field test'});await card.locator('button').click();await use('event','start');await use('event','pause');await use('event','resume');await use('gps');
 await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForFunction(()=>navigator.serviceWorker.controller!==null);await context.setOffline(true);
 await use('event','visit');await p.reload();await p.getByRole('heading',{name:'title 2'}).waitFor();await screens();await p.locator('#issue').fill('Closed for rehearsal');await use('event','skip');
 for(let i=0;i<3;i++)await use('event','visit');await p.locator('#issue').fill('Rehearsal complete');await use('event','finish');
 await context.setOffline(false);await p.waitForFunction(()=>!document.querySelector('main').textContent.includes('Pending sync'));
 await use('nav','assignments');await p.locator('article').filter({hasText:'Siena on foot'}).locator('button').click();await use('event','start');await p.selectOption('#delivery','it');await p.selectOption('#ui','de');assert.equal(await p.locator('#delivery').inputValue(),'it');await p.selectOption('#ui','en');
 const forbidden=await p.evaluate(async()=>{let r=await fetch('/api/publish',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'walk',revision:1})});return r.status});assert.equal(forbidden,403);
 await use('logout');await login('shawn');await use('nav','reports');await screens();await p.getByText('Closed for rehearsal',{exact:false}).waitFor();await p.getByText('Rehearsal complete',{exact:false}).waitFor();assert.deepEqual(errors,[]);
 console.log('PASS: REST guest booking and manager inbox, duplicate handling, simulated payment, manager publish/assign, guide permissions, offline sync, locale switching and 390px layout');
 } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.kill());
