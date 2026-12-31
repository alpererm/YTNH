// Counts in the Outline: a root item with Tasks below it says how many are done, like a Project; the ticked
// checklist lines of an item's text show under its title, at every level. Both follow changes at once.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=()=>page.waitForTimeout(120);
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());db.settings.hideWeekends=false;
   const mk=(ty,title,par,x={})=>{const i=createItem(db,ty,par||null);i.title=title;Object.assign(i,x);return i.id},t=today();
   const N=mk('Note','Household',null,{content:'- [x] a\n- [ ] b\n```\n- [ ] in code\n```'}),A=mk('Todo','Plumber',N,{dueDate:whenShift(t,-2)}),B=mk('Todo','Car',N,{status:'Done'}),C=mk('Todo','Trip',N,{content:'- [ ] one\n- [ ] two'}),D=mk('Todo','Adapters',C,{content:'  - [X] deep'});
   mk('Todo','Dropped',N,{status:'Cancelled'});mk('Todo','Weekly',N,{recurrence:{frequency:'weekly',interval:1,startDate:t,weekDays:[1]}});
   const E=mk('Note','Plain',null,{content:'- just a list'}),H=mk('Note','Section',null,{heading:true}),U=mk('Note','Under it',H);mk('Todo','Inside',U);
   window.I={N,A,B,C,D,E,U};selected=N;render()});await settle();
 const row=k=>ev(k=>{const r=document.querySelector(`#tree .row[data-id="${I[k]}"]`),t=s=>{const e=r?.querySelector(s);return e&&e.getClientRects().length?e.textContent:null};return [t('.outlineTargetProgress'),t('.outlineOpenCount'),t('.outlineChecks')]},k);
 assert.deepEqual(await row('N'),['1/4','1 late','1/2'],'Tasks at any depth; code, cancelled and repeating ones left out');
 assert.deepEqual(await row('C'),[null,null,'0/2'],'below the root: the checklist only');assert.deepEqual(await row('D'),[null,null,'1/1']);
 assert.deepEqual(await row('E'),[null,null,null]);assert.equal((await row('U'))[0],'0/1','an item under a root heading is a root item');
 // Finishing a Task counts at once, and what was late no longer is.
 await page.locator(`#tree .row[data-id="${await ev(()=>I.A)}"] .itemMarker`).click();await settle();assert.deepEqual((await row('N')).slice(0,2),['2/4',null]);
 // Ticking a line in the editor.
 await ev(()=>{selected=I.C;render();edit(I.C);setView('editor')});await settle();
 await page.locator('#richEditor [data-check-toggle],#richEditor .checkbox,#richEditor input[type=checkbox]').first().click();
 await page.waitForFunction(()=>document.querySelector(`#tree .row[data-id="${I.C}"] .outlineChecks`)?.textContent==='1/2');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
