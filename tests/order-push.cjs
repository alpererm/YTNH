// Moving a Todo later than the Todos after it allow asks whether to move those too: new days skip weekends and
// follow the chain, due-only Todos are listed unticked, nothing moves without an answer, and one Undo takes all back.
const assert=require("node:assert/strict");
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==="webkit"?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900},timezoneId:"Europe/Amsterdam"}),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.clock.install({time:new Date("2027-01-13T12:00:00+01:00")});
 await page.goto(require("node:url").pathToFileURL(require("node:path").resolve(__dirname,"../app.html")).href);
 const ev=(fn,arg)=>page.evaluate(fn,arg),mac=await ev(()=>IS_MAC);
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());window.mk=(t,x={},ty="Todo")=>{const i=createItem(db,ty);i.title=t;Object.assign(i,x);return i.id};window.at=id=>itemById(db,id);window.ids={};render()});
 const row=id=>page.locator(`#tree .row[data-id="${id}"]`);
 await ev(()=>{
  const o=mk('Order the pump',{scheduledDates:['2027-01-20']}),i=mk('Install the pump',{scheduledDates:['2027-01-21','2027-01-22']}),t=mk('Pressure test',{scheduledDates:['2027-01-25']}),h=mk('Hand over',{dueDate:'2027-01-26'}),d=mk('Finished',{status:'Done',scheduledDates:['2027-01-21']});
  at(o).precedes=[i,d];at(i).precedes=[t];at(t).precedes=[h];ids={o,i,t,h,d};render();setView('calendar');
 });
 const dates=()=>ev(()=>[at(ids.o).scheduledDates,at(ids.i).scheduledDates,at(ids.t).scheduledDates,at(ids.h).dueDate]);
 const before=await dates(),box=page.locator('.orderPush');
 const move=(d='2027-01-25')=>ev(d=>{scheduleDroppedItems([ids.o],d)},d);
 // Same day as the next one, or earlier: no question.
 await move('2027-01-21');await page.waitForTimeout(50);assert.equal(await box.count(),0,'no question when nothing is too early');
 await ev(()=>undo());assert.deepEqual(await dates(),before);
 await move();await box.waitFor();
 assert.match(await box.locator('p').textContent(),/“Order the pump” is now on Mon 25 Jan\./);
 assert.deepEqual(await box.locator('.orderPushName').allTextContents(),['Install the pump','Pressure test','Hand over'],'finished Tasks are left out');
 assert.deepEqual(await box.locator('.orderPushDays').allTextContents(),['21 Jan → 26 Jan','25 Jan → 28 Jan','⚑ due 26 Jan → 28 Jan']);
 assert.deepEqual(await box.locator('input').evaluateAll(l=>l.map(x=>x.checked)),[true,true,false]);
 // The Calendar shows it: dashed at the new days, faded at the old ones.
 assert.deepEqual(await page.locator('.pushGhost').evaluateAll(l=>l.map(x=>x.closest('.day').dataset.date)),['2027-01-26','2027-01-27','2027-01-28']);
 assert.equal(await page.locator('.pushFrom').count(),3);assert.equal(await page.locator('.pushMoved').count(),1);
 assert.deepEqual((await dates()).slice(1),before.slice(1),'nothing else moved yet');
 // Without the middle one, the one after it can stay.
 await box.locator('input').nth(0).uncheck();
 assert.equal(await box.locator('.orderPushDays').nth(1).textContent(),'can stay');
 assert.equal(await box.locator('[value=move]').isDisabled(),true);
 await box.locator('input').nth(0).check();
 // Cancel takes the move back; Esc is Cancel.
 await page.keyboard.press('Escape');await box.waitFor({state:'detached'});
 assert.deepEqual(await dates(),before);assert.equal(await page.locator('.pushGhost,.pushFrom,.pushMoved').count(),0);
 // Only this one.
 await move();await box.locator('[value=only]').click();await box.waitFor({state:'detached'});
 assert.deepEqual(await dates(),[['2027-01-25'],...before.slice(1)]);
 await ev(()=>undo());assert.deepEqual(await dates(),before);
 // Move them too: one Undo for everything.
 await move();await box.locator('[value=move]').click();await box.waitFor({state:'detached'});
 assert.deepEqual(await dates(),[['2027-01-25'],['2027-01-26','2027-01-27'],['2027-01-28'],'2027-01-26']);
 await ev(()=>undo());assert.deepEqual(await dates(),before,'one Undo takes everything back');
 // A Friday end: the next one starts on Monday, and its days skip the weekend.
 await move('2027-01-22');await box.waitFor();assert.equal(await box.locator('.orderPushDays').first().textContent(),'21 Jan → 25 Jan');
 await box.locator('[value=move]').click();await box.waitFor({state:'detached'});
 assert.deepEqual((await dates())[1],['2027-01-25','2027-01-26']);await ev(()=>undo());
 // The ticked due date moves too.
 await move();await box.locator('input').nth(2).check();await box.locator('[value=move]').click();await box.waitFor({state:'detached'});
 assert.equal((await dates())[3],'2027-01-28');await ev(()=>undo());
 // A due date moved later asks as well; so does a date set in the Outline's columns. A repeating Todo never moves.
 await ev(()=>{setDueDates([ids.o],'2027-01-29')});await box.waitFor();assert.match(await box.locator('p').textContent(),/is now due Fri 29 Jan/);
 await box.locator('[value=cancel]').click();await box.waitFor({state:'detached'});
 await ev(()=>{ocSetScheduled(at(ids.o),'2027-01-20','2027-01-27')});await box.waitFor();await box.locator('[value=cancel]').click();await box.waitFor({state:'detached'});
 await ev(()=>{at(ids.i).recurrence={frequency:'daily',interval:1,startDate:'2027-01-21'};at(ids.i).scheduledDates=[]});
 await move();await page.waitForTimeout(50);assert.equal(await box.count(),0);
 // Todos that come after each other in a circle don't hang it.
 await ev(()=>{const a=mk('A',{scheduledDates:['2027-02-01']}),b=mk('B',{scheduledDates:['2027-02-02']}),c=mk('C',{scheduledDates:['2027-02-03']});at(a).precedes=[b];at(b).precedes=[c];at(c).precedes=[b];render();scheduleDroppedItems([a],'2027-02-04')});
 await box.waitFor();await box.locator('[value=cancel]').click();await box.waitFor({state:'detached'});
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
