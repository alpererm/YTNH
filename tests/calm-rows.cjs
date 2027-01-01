// Calm Outline rows (option A): one When date per row (red when late, amber when due soon, ⚑ for Due, a dot for a
// planned session), hover lists every date, the order and the note; ⧗ / ⚠ / →N signs instead of chips (the
// Order column keeps its chips); ⚠ when held up by a late Todo, not only on clashing dates. A heading's board shows
// only its section, and Tours made with items beside their headings are repaired on load.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.clock.setFixedTime(new Date('2026-12-19T09:00:00'));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const ids=await page.evaluate(()=>{
  autosaveEnabled=false;const d=createEmptyDatabase();YTNHTour.build(d);installDatabase(migrateDatabase(d));
  const h=db.items.find(i=>i.title==='Delivery'&&i.heading);
  const add=(title,extra={})=>{const i=createItem(db,'Todo',h.id);i.title=title;Object.assign(i,extra);return i};
  const late=add('Late one',{dueDate:'2026-10-12'}),waits=add('Waits for the late one',{dueDate:'2026-12-30'});
  const b1=add('Before one',{scheduledDates:['2027-01-05']}),b2=add('Before two',{dueDate:'2027-01-08'});
  const ex=add('Example',{scheduledDates:['2027-01-14','2027-01-10','2027-01-11'],dueDate:'2027-01-20'}),next=add('Next');
  const soon=add('Due tomorrow',{dueDate:'2026-12-20'}),pastSched=add('Scheduled last week',{scheduledDates:['2026-12-10']});
  const sameDay=add('Same day as what it waits for',{dueDate:'2026-10-12'});
  late.precedes=[waits.id,sameDay.id];b1.precedes=[ex.id];b2.precedes=[ex.id];ex.precedes=[next.id];
  PlannerModel.session(db,ex,'2027-01-10',600,30);
  orderInvalidate();
  const ch2=db.items.find(i=>i.title==='2 · Organise your work');for(const c of db.items.filter(i=>!i.parentId))c.collapsed=c.id!==ch2.id;
  render();
  return {h:h.id,ch2:ch2.id,late:late.id,waits:waits.id,ex:ex.id,next:next.id,soon:soon.id,pastSched:pastSched.id,sameDay:sameDay.id,b1:b1.id};
 });
 const row=id=>page.locator(`#tree .row[data-id="${id}"]`);
 const when=id=>row(id).locator('.outlineWhen');

 // One date per row, no icon columns, no chips on rows.
 assert.equal(await page.locator('#tree .outlineNavigation svg').count(),0,'no calendar, clock or flag icons');
 assert.equal(await page.locator('#tree .row .orderChip').count(),0,'no order chips on rows');
 assert.deepEqual(await row(ids.ex).locator('.outlineNavigation button').evaluateAll(b=>b.map(x=>x.dataset.outlineNavigation)),['calendar','clock'],'the date, and the planned dot');
 assert.equal((await when(ids.ex).innerText()).trim(),'10 Jan','the next Scheduled day');
 assert.equal(await row(ids.ex).locator('.whenPlanned[data-outline-navigation=clock]').count(),1,'a dot for the planned session, a button to the Daily Planner');
 const tip=await when(ids.ex).getAttribute('data-tip');
 for(const part of ['Planned: 10/01/2027 · 10:00–10:30','Scheduled: 10/01/2027, 11/01/2027, 14/01/2027','Due: 20/01/2027','Before this: Before one, Before two','After this: Next'])assert.ok(tip.includes(part),'tooltip has '+part+': '+tip);
 // Late: a passed Due date wins and is red; a past Scheduled date is red too; Due tomorrow is amber.
 assert.equal((await when(ids.late).innerText()).trim(),'⚑ 12 Oct');
 assert.match(await when(ids.late).getAttribute('class'),/whenLate/);
 assert.match(await when(ids.pastSched).getAttribute('class'),/whenLate/);
 assert.equal((await when(ids.soon).innerText()).trim(),'⚑ Tomorrow');
 assert.match(await when(ids.soon).getAttribute('class'),/whenSoon/);
 const color=id=>when(id).evaluate(b=>getComputedStyle(b).color);
 assert.notEqual(await color(ids.late),await color(ids.ex),'late is coloured');
 assert.notEqual(await color(ids.soon),await color(ids.late),'soon differs from late');

 // Order signs: ⧗ while it waits for Todos that are on time, →N for what waits for it.
 const signs=async id=>(await row(id).locator('.orderSign').allInnerTexts()).map(s=>s.trim());
 assert.deepEqual(await signs(ids.ex),['⧗','→1']);
 assert.deepEqual(await signs(ids.late),['→2']);
 // Held up by a late Todo: red ⚠, also when the dates don't clash (both due the same day).
 assert.deepEqual(await signs(ids.waits),['⚠']);
 assert.deepEqual(await signs(ids.sameDay),['⚠']);
 assert.match(await row(ids.sameDay).locator('.orderSign').getAttribute('data-tip'),/held up: Late one was due 12\/10\/2026/);
 // A click opens the list, also for one item; choosing one selects it.
 await row(ids.waits).locator('.orderSign').click();
 await page.locator('.orderMenu [data-order-pick]').click();
 assert.equal(await page.evaluate(()=>selected),ids.late);
 await row(ids.ex).locator('.orderSign.orderBefore').click();
 assert.deepEqual(await page.locator('.orderMenu [data-order-pick]').allInnerTexts().then(t=>t.map(s=>s.trim())),['Before one','Before two']);
 await page.keyboard.press('Escape');
 // Once what it waits for is done, ⧗ goes away.
 await page.evaluate(i=>{for(const id of i){itemById(db,id).status='Done'}orderInvalidate();render()},[ids.b1,await page.evaluate(()=>db.items.find(i=>i.title==='Before two').id)]);
 assert.deepEqual(await signs(ids.ex),['→1']);
 // The Order column keeps its chips, with the new red rule.
 await page.evaluate(()=>{db.settings.outlineColumns=['order'];render()});
 await page.evaluate(require('node:fs').readFileSync(require('node:path').join(__dirname,'fixtures/order-chips.js'),'utf8'));
 const orderCell=await page.evaluate(id=>orderOutlineChips(itemById(db,id)),ids.sameDay);
 assert.match(orderCell,/orderClash/,'the Order column chip is red too');
 // Clicking the date shows it in the Calendar.
 await page.evaluate(()=>{delete db.settings.outlineColumns;render()});
 await when(ids.ex).click();
 await page.waitForFunction(()=>calendarCursorDate==='2027-01-10');

 // A heading's board: only its section, with the heading last in the path.
 const board=await page.evaluate(async h=>{selected=h;boardViewId=null;enterBoardView();calendarMode='board';showCalendar();setView('calendar');await new Promise(r=>setTimeout(r,400));
  return {id:boardViewId,text:document.getElementById('calendarBody').innerText.replace(/\s+/g,' ')}},ids.h);
 assert.equal(board.id,ids.h);
 assert.match(board.text,/Top › 2 · Organise your work › Delivery/);
 assert.ok(board.text.includes('Example')&&!board.text.includes('Click the arrow beside'),'only the Delivery section');
 // An empty heading opens its own (empty) board too.
 assert.equal(await page.evaluate(()=>{const p=db.items.find(i=>i.title==='2 · Organise your work'),e=createItem(db,'Note',p.id);e.heading=true;e.title='Empty';return boardHomeOf(e.id)===e.id}),true);

 // A Tour made before 11.18 had its items beside its headings: on load they move into the heading.
 const repaired=await page.evaluate(()=>{
  const d=createEmptyDatabase();YTNHTour.build(d);
  const h=d.items.find(i=>i.title==='Delivery'),ch2=d.items.find(i=>i.id===h.parentId);
  let o=Math.max(...d.items.filter(i=>i.parentId===ch2.id).map(i=>i.order))+1;
  for(const i of d.items.filter(i=>i.parentId===h.id).sort((a,b)=>a.order-b.order)){i.parentId=ch2.id;i.order=o++}
  const m=migrateDatabase(d),hh=m.items.find(i=>i.title==='Delivery');
  return m.items.filter(i=>i.parentId===hh.id).map(i=>i.title.slice(0,12));
 });
 assert.deepEqual(repaired,['Select a Tas','Open the rig']);
 // The Tour itself builds its sections inside the headings.
 assert.equal(await page.evaluate(()=>{const d=createEmptyDatabase();YTNHTour.build(d);const p=d.items.find(i=>i.title==='Preparation');return d.items.filter(i=>i.parentId===p.id).length}),3);

 assert.deepEqual(errors,[]);
 console.log('PASS calm rows: one When date, hover details, ⧗/⚠/→N signs, held-up rule, heading boards, Tour repair');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
