// Board view, step 2: dragging a card to another box changes the YTNH fields behind it (one undo step),
// double-clicking a box adds a card there, and Ctrl/Cmd+Enter or Space marks a Todo done.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const shot=name=>process.env.SHOT_DIR?process.env.SHOT_DIR+'/'+name:require('node:os').tmpdir()+'/'+name;
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:2400,height:1100}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const p=createItem(db,'Note');p.title='Boiler replacement';
   const mk=(t,f)=>{const x=createItem(db,'Todo',p.id);x.title=t;Object.assign(x,f);return x};
   window.ids={p:p.id,
     a:mk('Install valves',{scheduledDates:['2026-12-17']}).id,               // Thu, week 51
     b:mk('Pressure test',{scheduledDates:['2026-12-23','2027-01-06']}).id,   // weeks 52 and 1 (53 between): two cards
     c:mk('Commission boiler',{dueDate:'2026-12-20'}).id,
     r:mk('Weekly check',{scheduledDates:['2026-12-16'],recurrence:{frequency:'weekly',interval:1,startDate:'2026-12-16',weekDays:[3]}}).id};
   const n=createItem(db,'Note',p.id);n.title='Supplier quotes';ids.n=n.id;
   selected=p.id;render();
 });
 const ev=(f,arg)=>page.evaluate(f,arg);
 const item=id=>ev(id=>{const i=itemById(db,id);return {status:i.status,dates:i.scheduledDates,due:i.dueDate||null,tags:i.explicitTags||[],type:i.type,parent:i.parentId}},id);
 await page.click('#boardMode');
 await page.waitForSelector('[data-board-card]');
 const card=(name,n=0)=>page.locator('[data-board-card]',{hasText:name}).nth(n);
 const box=(x,y)=>page.locator(`[data-board-box="${x}\u0001${y}"]`);
 async function drag(from,to){
   const a=await from.boundingBox(),b=await to.boundingBox();
   await page.mouse.move(a.x+30,a.y+12);await page.mouse.down();
   await page.mouse.move(a.x+60,a.y+40,{steps:4});
   await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:8});
   await page.mouse.up();
 }
 const undo=()=>ev(()=>{undo()});

 // Status: Todo → Waiting for, then Done; one undo step each.
 await drag(card('Install valves'),box('Waiting for','2026-W51'));
 assert.equal((await item(await ev(()=>ids.a))).status,'Waiting for');
 assert.equal((await item(await ev(()=>ids.a))).dates.join(),'2026-12-17','only the status changed');
 await drag(card('Install valves'),box('Done','2026-W51'));
 assert.equal((await item(await ev(()=>ids.a))).status,'Done');
 await undo();
 assert.equal((await item(await ev(()=>ids.a))).status,'Waiting for','undo takes back one move');
 await undo();
 assert.equal((await item(await ev(()=>ids.a))).status,'Todo');

 // Scheduled: down two weeks keeps the weekday; status and week change together in one move.
 await drag(card('Install valves'),box('Waiting for','2026-W53'));
 assert.deepEqual(await item(await ev(()=>ids.a)).then(i=>[i.status,i.dates.join()]),['Waiting for','2026-12-31']);
 await undo();
 // Dates with a gap are two cards: only the one dragged moves.
 assert.equal(await page.locator('[data-board-card]',{hasText:'Pressure test'}).count(),2);
 await drag(card('Pressure test',1),box('Todo','2027-W02'));
 assert.equal((await item(await ev(()=>ids.b))).dates.join(),'2026-12-23,2027-01-13');
 // To "No date" removes that date only.
 const noDate=await ev(()=>BoardQuery.EMPTY);
 await drag(card('Pressure test',1),box('Todo',noDate));
 assert.equal((await item(await ev(()=>ids.b))).dates.join(),'2026-12-23');
 // From "No date" into a week: the Monday of that week.
 await drag(card('Commission boiler'),box('Todo','2026-W52'));
 assert.equal((await item(await ev(()=>ids.c))).dates.join(),'2026-12-21');
 await page.screenshot({path:shot('board-edit.png')});

 // Moves that can't be made say why and change nothing.
 const toast=()=>page.locator('#toast, .toast').last().innerText().catch(()=>'');
 await drag(card('Supplier quotes'),box('Todo',noDate));
 assert.match(await toast(),/A Note has no status/);
 assert.equal((await item(await ev(()=>ids.n))).type,'Note');
 await drag(card('Install valves'),box(noDate,'2026-W51'));
 assert.match(await toast(),/A Todo always has a status/);
 await drag(card('Weekly check'),box('Todo','2026-W52'));
 assert.match(await toast(),/repeating Todo/);
 assert.equal((await item(await ev(()=>ids.r))).dates.join(),'2026-12-16');

 // Due by month: moving a month keeps the day where it can; No date clears it.
 await page.selectOption('[data-board-axis="y"]','due-month');
 await drag(card('Commission boiler'),box('Todo','2027-01'));
 assert.equal((await item(await ev(()=>ids.c))).due,'2027-01-20');
 await drag(card('Commission boiler'),box('Todo',noDate));
 assert.equal((await item(await ev(()=>ids.c))).due,null);
 // The months run to the current one and one more, so there is always room to drop.
 assert.ok(await box('Waiting for','2027-01').count());
 await drag(card('Install valves'),box('Waiting for','2027-01'));
 assert.equal((await item(await ev(()=>ids.a))).due,'2027-01-31','from no Due date: the end of the month');

 // Tags: moving between tag columns swaps the tag; a tag written in the text can't be moved.
 await ev(()=>{const a=itemById(db,ids.a);a.explicitTags=['site'];const b=itemById(db,ids.b);b.content='Needs #office approval';touch(db,a);touch(db,b);render()});
 await page.selectOption('[data-board-axis="x"]','tags');
 await page.selectOption('[data-board-axis="y"]','none');
 await drag(card('Install valves'),box('office','*'));
 assert.deepEqual((await item(await ev(()=>ids.a))).tags,['office']);
 await drag(card('Pressure test'),box(noDate,'*'));
 assert.match(await toast(),/#office is written in the text/);
 await page.selectOption('[data-board-axis="x"]','status');await page.selectOption('[data-board-axis="y"]','scheduled-week');

 // Double-click a box: a new card there, with that box's values, inside the board's item.
 await box('Waiting for','2026-W52').dblclick({position:{x:8,y:8},force:true});
 await page.locator('.bvNew').fill('Order gaskets');await page.keyboard.press('Enter');
 const added=await ev(()=>db.items.find(i=>i.title==='Order gaskets')?.id);
 assert.ok(added,'the card was created');
 assert.deepEqual(await item(added).then(i=>[i.type,i.status,i.dates.join(),i.parent]),['Todo','Waiting for','2026-12-21',await ev(()=>ids.p)]);
 assert.equal(await ev(()=>selected),added);
 assert.equal(await page.locator('#calendarPeriodTitle').innerText(),'Boiler replacement','the board stays');
 await undo();
 assert.equal(await ev(()=>db.items.some(i=>i.title==='Order gaskets')),false,'one undo removes the new card');
 assert.equal(await page.locator('#calendarPeriodTitle').innerText(),'Boiler replacement','Undo leaves the board where it is');
 // In the Notes column the new card is a Note; Esc cancels.
 await box(noDate,noDate).dblclick({position:{x:8,y:8},force:true});
 await page.locator('.bvNew').fill('Meeting notes');await page.keyboard.press('Enter');
 assert.deepEqual(await ev(()=>{const m=db.items.find(i=>i.title==='Meeting notes');return [m?.type,m?.parentId===ids.p]}),['Note',true]);
 await box('Todo','2026-W51').dblclick({position:{x:8,y:8},force:true});
 await page.locator('.bvNew').fill('Never mind');await page.keyboard.press('Escape');
 assert.equal(await ev(()=>db.items.some(i=>i.title==='Never mind')),false);

 // Keys on a selected card: Ctrl/Cmd+Enter and Space mark it done and back; Enter opens it.
 const M=process.platform==='darwin'?'Meta':'Control';
 await card('Pressure test').click();
 await page.keyboard.press(M+'+Enter');
 assert.equal((await item(await ev(()=>ids.b))).status,'Done');
 await page.keyboard.press('Space');
 assert.equal((await item(await ev(()=>ids.b))).status,'Todo');
 assert.equal(await ev(()=>calendarMode),'board');
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>editorIsOpen());
 assert.equal(await ev(()=>editorDocument()?.id),await ev(()=>ids.b));

 // A plain click after a drag is not taken as a click; Escape during a drag cancels it.
 await ev(()=>{showCalendar()});await page.click('#boardMode');
 const before=await item(await ev(()=>ids.a));
 const a=await card('Install valves').boundingBox(),t=await box('Done','2026-W51').boundingBox();
 await page.mouse.move(a.x+30,a.y+12);await page.mouse.down();await page.mouse.move(t.x+40,t.y+40,{steps:8});
 await page.keyboard.press('Escape');await page.mouse.up();
 assert.deepEqual(await item(await ev(()=>ids.a)),before,'Escape cancels the drag');
 assert.equal(await page.locator('.bvGhost').count(),0);

 assert.deepEqual(errors,[]);
 console.log('board edit checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
