// Undoing Done brings back the status a Todo had before (Waiting for, On hold, Cancelled), for single Todos
// and for each occurrence of a repeating Todo, and the remembered status survives saving and loading.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1300,height:800},timezoneId:'Europe/Amsterdam'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-07T12:00:00+01:00')});
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const evalp=(fn,arg)=>page.evaluate(fn,arg);
 await evalp(()=>{installDatabase(createEmptyDatabase());autosaveEnabled=false;$('showDone').checked=true;
  const make=(title,status)=>{const i=createItem(db,'Todo');i.title=title;i.status=status;return i.id};
  window.ids={w:make('Waiting','Waiting for'),h:make('Hold','On hold'),c:make('Cancel','Cancelled'),t:make('Plain','Todo')};
  const r=createItem(db,'Todo');r.title='Weekly';r.recurrence={frequency:'weekly',interval:1,startDate:'2026-12-07',weekDays:[1]};r.occurrenceStates={'2026-12-07':'Waiting for'};window.ids.r=r.id;
  render();showCalendar()});
 const ids=await evalp(()=>window.ids),status=id=>evalp(id=>itemById(db,id).status,id);
 const marker=id=>page.locator(`#tree .row[data-id="${id}"] .itemMarker`).first();
 for(const [key,before] of [['w','Waiting for'],['h','On hold'],['c','Cancelled']]){
   await marker(ids[key]).click();assert.equal(await status(ids[key]),'Done',before+' marked done');
   await marker(ids[key]).click();assert.equal(await status(ids[key]),before,before+' comes back');
 }
 await marker(ids.t).click();await marker(ids.t).click();assert.equal(await status(ids.t),'Todo','a plain Todo stays Todo');
 // Space in the Outline and the side panel's Done button do the same.
 await evalp(id=>{selected=id;focusOutlineItem(id)},ids.w);await page.keyboard.press('Space');assert.equal(await status(ids.w),'Done');
 await page.keyboard.press('Space');assert.equal(await status(ids.w),'Waiting for','Space restores');
 await evalp(id=>{selected=id;edit(id);$('doneBtn').click()},ids.h);assert.equal(await status(ids.h),'Done');
 await evalp(()=>$('doneBtn').click());assert.equal(await status(ids.h),'On hold','Done button restores');
 // Choosing a status yourself replaces the remembered one.
 await evalp(id=>{const i=itemById(db,id);applyTodoStatus(i,'Done');applyTodoStatus(i,'Todo');applyTodoStatus(i,'Done')},ids.c);
 await evalp(id=>markerAction(document.querySelector(`#tree .row[data-id="${id}"] .itemMarker`)),ids.c);assert.equal(await status(ids.c),'Todo','explicit Todo wins');
 // The remembered status is saved with the library.
 await evalp(id=>{selected=id;showCalendar();applyTodoStatus(itemById(db,id),'Done')},ids.w);
 assert.equal(await evalp(id=>{const copy=migrateDatabase(JSON.parse(JSON.stringify(db)));return copy.items.find(i=>i.id===id).statusBeforeDone},ids.w),'Waiting for');
 // A repeating Todo's occurrence.
 const occ=()=>evalp(id=>occurrenceStatus(itemById(db,id),'2026-12-07'),ids.r);
 await evalp(id=>{const i=itemById(db,id);setOccurrenceCalendarStatus(i,'2026-12-07',toggledOccurrenceStatus(i,'2026-12-07'))},ids.r);assert.equal(await occ(),'Done');
 await evalp(id=>{const i=itemById(db,id);setOccurrenceCalendarStatus(i,'2026-12-07',toggledOccurrenceStatus(i,'2026-12-07'))},ids.r);assert.equal(await occ(),'Waiting for','occurrence comes back');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS undoing Done restores Waiting for, On hold and Cancelled');
})().catch(e=>{console.error(e);process.exit(1)});
