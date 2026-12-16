// Board view: the Board button (Board's own icon) sits next to Calendar and Targets and shows the children
// of the selected item as cards, laid out by Board's own layout code (board/board-layout.js).
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const shot=name=>process.env.SHOT_DIR?process.env.SHOT_DIR+'/'+name:require('node:os').tmpdir()+'/'+name;
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:860}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const d=n=>{const x=new Date();x.setDate(x.getDate()+n);return x.toISOString().slice(0,10)};
   const p=createItem(db,'Note');p.title='Boiler replacement';
   const mk=(t,f)=>{const x=createItem(db,'Todo',p.id);x.title=t;Object.assign(x,f);return x};
   const a=mk('Order valves',{status:'Done',scheduledDates:[d(-2)]});
   const b=mk('Install valves',{scheduledDates:[d(1)],explicitTags:['site']});
   const c=mk('Pressure test',{scheduledDates:[d(7),d(14)]});
   const e=mk('Commission boiler',{status:'Waiting for',dueDate:d(-1)});
   const n=createItem(db,'Note',p.id);n.title='Supplier quotes';
   const inner=createItem(db,'Todo',n.id);inner.title='Ask for a second quote';
   const o=createItem(db,'Note');o.title='Office move';
   window.ids={p:p.id,a:a.id,b:b.id,c:c.id,e:e.id,n:n.id,inner:inner.id,o:o.id};
   selected=null;render();
 });
 const ev=f=>page.evaluate(f);
 const title=()=>page.locator('#calendarPeriodTitle').innerText();
 const cards=()=>page.locator('[data-board-card]').evaluateAll(els=>[...new Set(els.map(e=>e.querySelector('.bvTitle span:last-child').textContent))].sort());

 // The button: after Targets, with Board's icon; the Daily Planner toggle follows it.
 assert.deepEqual(await ev(()=>[...document.querySelectorAll('.viewControls button')].map(b=>b.id).slice(0,4)),['weekMode','yearsMode','boardMode','plannerToggle']);
 assert.equal(await page.locator('#boardMode svg rect').count(),4,'four cards, as in the Board icon');

 // Nothing selected: the top level, with its two items as cards.
 await page.click('#boardMode');
 assert.equal(await ev(()=>calendarMode),'board');
 assert.ok(await page.locator('#boardMode').evaluate(b=>b.classList.contains('primary')));
 assert.equal(await title(),'Top level');
 assert.deepEqual(await cards(),['Boiler replacement','Office move']);
 for(const id of ['#weeksNavigation','#yearsNavigation','#today'])assert.ok(await page.locator(id).evaluate(e=>e.classList.contains('hidden')),id+' is hidden on a board');
 assert.match(await page.locator('[data-board-card]',{hasText:'Boiler replacement'}).innerText(),/5 inside/);

 // The chip opens that card's board: Status × Scheduled week; notes in their own column.
 await page.locator('[data-board-open]',{hasText:'5 inside'}).click();
 await page.waitForFunction(()=>document.querySelector('#calendarPeriodTitle')?.textContent==='Boiler replacement');
 assert.equal(await ev(()=>selected),await ev(()=>ids.p),'the board item becomes the selection');
 assert.deepEqual(await cards(),['Commission boiler','Install valves','Order valves','Pressure test','Supplier quotes']);
 const cols=await page.locator('.bvHead.col').evaluateAll(els=>els.map(e=>e.querySelector('span:not(.bvDot)').textContent));
 assert.deepEqual(cols,['Todo','Waiting for','On hold','Done','Cancelled','Notes']);
 // Dates in back-to-back weeks: one card stretched over both.
 assert.equal(await page.locator('[data-board-card]',{hasText:'Pressure test'}).count(),1,'a Todo scheduled in two weeks in a row is one stretched card');
 assert.equal(await ev(()=>[...boardLastLayout.cards.values()].find(r=>itemById(db,r.card)?.title==='Pressure test').kind),'down');
 assert.match(await page.locator('[data-board-card]',{hasText:'Commission boiler'}).innerText(),/Due/);
 assert.equal(await page.locator('[data-board-card]',{hasText:'Commission boiler'}).locator('.bvDue.late').count(),1,'an overdue Due date is marked');
 assert.equal(await page.locator('[data-board-card]',{hasText:'Install valves'}).locator('.bvTag').innerText(),'#site');
 // Each card sits in its status column.
 const inCol=async(name,col)=>{const c=await page.locator('[data-board-card]',{hasText:name}).first().boundingBox(),h=await page.locator('.bvHead.col',{hasText:col}).first().boundingBox();return c.x>=h.x-1&&c.x+c.width<=h.x+h.width+1};
 assert.ok(await inCol('Order valves','Done'));assert.ok(await inCol('Commission boiler','Waiting for'));assert.ok(await inCol('Supplier quotes','Notes'));
 assert.deepEqual(await ev(()=>[$('calendarBody').scrollLeft,$('calendarBody').scrollTop]),[0,0],'a board opens at its top left corner');
 assert.ok(await page.locator('.bvHead.row').first().isVisible());
 await page.screenshot({path:shot('board-cards.png')});

 // Clicking a card selects its item but keeps the board; the Outline follows.
 await page.locator('[data-board-card]',{hasText:'Install valves'}).click();
 assert.equal(await ev(()=>selected),await ev(()=>ids.b));
 assert.equal(await title(),'Boiler replacement','the board stays while one of its cards is selected');
 assert.equal(await page.locator('[data-board-card][data-selected="true"]').innerText().then(t=>t.split('\n')[0].trim()),'Install valves');
 assert.ok(await page.locator('#tree .row.sel',{hasText:'Install valves'}).count());
 // Selecting something else in the Outline opens its board; an item with nothing inside shows the board it is on.
 await page.locator('#tree .row[data-id]',{hasText:'Office move'}).first().click();
 await page.waitForFunction(()=>document.querySelector('#calendarPeriodTitle')?.textContent==='Top level');
 assert.equal(await page.locator('[data-board-card][data-selected="true"]').count(),1);
 assert.match(await page.locator('[data-board-card][data-selected="true"]').innerText(),/Office move/);

 // The path goes back up; Top clears the selection.
 await ev(()=>{selectAndReveal(ids.n)});

 await page.waitForFunction(()=>document.querySelector('#calendarPeriodTitle')?.textContent==='Supplier quotes');
 assert.deepEqual(await cards(),['Ask for a second quote']);
 assert.deepEqual(await page.locator('.bvPath').innerText().then(t=>t.split(/\s*›\s*/)),['Top','Boiler replacement','Supplier quotes']);
 await page.locator('.bvCrumb',{hasText:'Boiler replacement'}).click();
 await page.waitForFunction(()=>document.querySelector('#calendarPeriodTitle')?.textContent==='Boiler replacement');
 await page.locator('.bvCrumb',{hasText:'Top'}).click();
 await page.waitForFunction(()=>document.querySelector('#calendarPeriodTitle')?.textContent==='Top level');
 assert.equal(await ev(()=>selected),null);

 // Columns and rows can be any of the fields; the choice is remembered.
 // From the Top board, selecting one of its cards keeps the Top board; its chip opens its own.
 await ev(()=>{selectAndReveal(ids.p)});
 assert.equal(await title(),'Top level');
 await page.locator('[data-board-open]',{hasText:'5 inside'}).click();
 await page.waitForFunction(()=>document.querySelector('#calendarPeriodTitle')?.textContent==='Boiler replacement');
 await page.selectOption('[data-board-axis="x"]','type');
 await page.selectOption('[data-board-axis="y"]','none');
 assert.deepEqual(await page.locator('.bvHead.col').evaluateAll(els=>els.map(e=>e.querySelector('span').textContent)),['Note','Todo']);
 assert.equal(await page.locator('.bvHead.row').count(),0);
 // Kept in the open board's view, in the library (this board's item).
 assert.deepEqual(await ev(()=>{const v=itemById(db,boardViewId).boardViews;const a=v.list.find(x=>x.id===v.active);return [a.x,a.y]}),['type','none']);
 await page.selectOption('[data-board-axis="x"]','tags');
 assert.deepEqual(await page.locator('.bvHead.col').evaluateAll(els=>els.map(e=>e.querySelector('span').textContent)),['#site','(none)']);
 await page.selectOption('[data-board-axis="x"]','status');await page.selectOption('[data-board-axis="y"]','scheduled-week');

 // Double-click opens the item in the editor; right-click shows the item menu.
 await page.locator('[data-board-card]',{hasText:'Order valves'}).dblclick();
 await page.waitForFunction(()=>editorIsOpen());
 assert.equal(await ev(()=>editorDocument()?.id),await ev(()=>ids.a));
 await ev(()=>{showCalendar()});
 await page.click('#boardMode');
 await page.locator('[data-board-card]',{hasText:'Install valves'}).click({button:'right'});
 await page.waitForSelector('.planMenu',{state:'visible'});assert.match(await page.locator('.planMenu').innerText(),/Open/);
 await page.keyboard.press('Escape');

 // A change to an item shows on its card at once.
 await ev(()=>{const b=itemById(db,ids.b);b.status='Done';touch(db,b);render()});
 assert.ok(await inCol('Install valves','Done'));

 // History remembers the Board view; Calendar and Targets come back as before.
 assert.equal(await ev(()=>focusHistoryState().view),'board');
 await page.click('#weekMode');
 assert.equal(await ev(()=>calendarMode),'weeks');
 for(const id of ['#weeksNavigation','#today'])assert.ok(!(await page.locator(id).evaluate(e=>e.classList.contains('hidden'))),id+' is back');

 // Dark theme.
 await page.click('#boardMode');
 await ev(()=>{document.body.dataset.theme='dark'});
 await page.waitForTimeout(600);
 await page.screenshot({path:shot('board-dark.png')});
 assert.deepEqual(errors,[]);
 console.log('board view checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
