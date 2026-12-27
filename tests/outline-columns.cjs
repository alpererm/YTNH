// The Outline with columns: ⤢ fills the window with the Outline and shows columns after each title; a heading
// sorts within each parent (asc, desc, own order); parent rows show progress and their children's date span;
// Status, date and list cells are edited in place (click, or Tab into the cells and Enter); typing picks a
// status; Delete clears a date; Esc or Ctrl/⌘+3 brings the right pane back; dragging the Outline wide also
// shows columns, as many as fit; ▦ chooses them.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{localStorage.removeItem('ytnh-outline-columns');localStorage.removeItem('ytnh-outline-sort');localStorage.removeItem('ytnh-outline-column-widths')});
 await page.reload();
 const mod=(await page.evaluate(()=>IS_MAC))?'Meta':'Control';
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const p=createItem(db,'Note');p.title='Boiler replacement';
   const mk=(t,par=p.id)=>{const x=createItem(db,'Todo',par);x.title=t;return x};
   const a=mk('Order valves'),b=mk('Install valves'),c=mk('Pressure test'),d=mk('Commission boiler');
   a.status='Done';a.scheduledDates=['2026-12-14'];b.scheduledDates=['2026-12-18'];c.scheduledDates=['2026-12-22'];d.scheduledDates=['2026-12-21'];d.dueDate='2026-12-20';
   a.precedes=[b.id];b.precedes=[c.id];c.precedes=[d.id];
   $('showDone').checked=true;db.settings.pinnedItems=[d.id];
   window.ids={p:p.id,a:a.id,b:b.id,c:c.id,d:d.id};selected=b.id;render();focusAppArea(3);
 });
 const ev=f=>page.evaluate(f);
 const order=()=>ev(()=>[...$('tree').querySelectorAll('.row[data-id]')].map(r=>itemById(db,r.dataset.id).title));
 const cell=(id,key)=>`#tree .row[data-id="${id}"] .ocCell[data-oc="${key}"]`;
 const id=n=>page.evaluate(k=>ids[k],n);

 // Narrow: no columns, no Columns button.
 assert.equal(await ev(()=>!!$('tree').querySelector('.ocCells')),false);
 assert.equal(await ev(()=>$('outlineColumnsButton').getClientRects().length),0,'the Columns button is not shown');

 // ⤢: the Outline fills the window and shows the default columns.
 await page.click('#outlineWideToggle');
 assert.equal(await ev(()=>$('layout').classList.contains('outline-wide')),true);
 assert.equal(await ev(()=>getComputedStyle(document.querySelector('.mainpanel')).display),'none');
 assert.deepEqual(await ev(()=>[...$('outlineColumnsHead').querySelectorAll('[data-oc-sort]')].map(b=>b.textContent)),['Title','Status','Scheduled','Due','Order','Tags']);
 assert.equal(await ev(()=>$('outlineColumnsButton').hidden),false);
 // Pinned items stay out of the table (they show again without columns).
 assert.equal(await ev(()=>$('pinnedOutline').getClientRects().length),0,'pinned items are hidden');
 // + at the end of the headings, and a right-click on them, choose the columns too.
 await page.click('#outlineColumnsHead [data-oc-more]');
 assert.equal(await ev(()=>!!document.querySelector('.ocColumnsMenu')),true);
 await page.keyboard.press('Escape');
 await page.click('#outlineColumnsHead [data-oc-sort="due"]',{button:'right'});
 assert.equal(await ev(()=>!!document.querySelector('.ocColumnsMenu')),true);
 await page.keyboard.press('Escape');
 assert.equal(await ev(()=>!!document.querySelector('.ocMenu')),false);
 // The heading cells sit above the row cells.
 const lefts=await ev(()=>['status','scheduled','due','order'].map(k=>[Math.round($('outlineColumnsHead').querySelector(`.ocCell[data-oc="${k}"]`).getBoundingClientRect().left),Math.round($('tree').querySelector(`.ocCell[data-oc="${k}"]`).getBoundingClientRect().left)]));
 for(const [h,r] of lefts)assert.ok(Math.abs(h-r)<=1,'heading above its cells: '+JSON.stringify(lefts));
 // Parent: progress and the span of dates; a clash is marked ⚠; order chips are in the Order column.
 {const late=await ev(()=>childrenOf(db,ids.p).filter(x=>whenGroupOf(x)==='1-overdue').length);
 assert.equal(await page.textContent(cell(await id('p'),'status')),late?`1/4 · ${late} late`:'1/4 done','progress, and how many are late');}
 assert.equal(await page.textContent(cell(await id('p'),'scheduled')),'Mon 14 Dec – Tue 22 Dec');
 assert.match(await page.textContent(cell(await id('d'),'scheduled')),/^⚠ Mon 21 Dec/);
 assert.equal(await page.textContent(cell(await id('b'),'order')),'→ Pressure test','a finished Task before it is not listed');
 assert.equal(await ev(()=>getComputedStyle($('tree').querySelector('.outlineMetadata .orderChip')||document.body).display==='none'||!$('tree').querySelector('.outlineMetadata .orderChip')),true,'no second set of order chips under the titles');

 // Sorting by Scheduled within the parent: ascending, descending, then your own order.
 const own=await order();
 await page.click('#outlineColumnsHead [data-oc-sort="scheduled"]');
 assert.deepEqual(await order(),['Boiler replacement','Order valves','Install valves','Commission boiler','Pressure test']);
 await page.click('#outlineColumnsHead [data-oc-sort="scheduled"]');
 assert.deepEqual(await order(),['Boiler replacement','Pressure test','Commission boiler','Install valves','Order valves']);
 assert.equal(await ev(()=>$('outlineColumnsHead').querySelector('[data-oc-sort="scheduled"]').getAttribute('aria-sort')),'descending');
 await page.click('#outlineColumnsHead [data-oc-sort="scheduled"]');
 assert.deepEqual(await order(),own);
 assert.equal(await ev(()=>db.items.find(i=>i.id===ids.d).order>db.items.find(i=>i.id===ids.c).order),true,'the saved order is untouched');

 // A click on a Status cell opens the list; picking Waiting for sets it (one undo step).
 await page.click(cell(await id('c'),'status'));
 assert.equal(await ev(()=>!!document.querySelector('.ocMenu')),true);
 await page.click('.ocMenu [data-oc-choice="Waiting for"]');
 assert.equal(await ev(()=>itemById(db,ids.c).status),'Waiting for');
 assert.equal(await ev(()=>selected),await id('c'),'the row is selected too');
 await ev(()=>undo());
 assert.equal(await ev(()=>itemById(db,ids.c).status||'Todo'),'Todo');

 // Keyboard: Tab goes from the row into its cells, → moves on, Enter edits, typing "on" picks On hold.
 await ev(()=>{selected=ids.c;renderTree();focusOutlineItem(ids.c)});
 await page.keyboard.press('Tab');
 assert.equal(await ev(()=>document.activeElement.dataset.oc),'status');
 await page.keyboard.press('o');await page.keyboard.press('n');await page.keyboard.press('Enter');
 assert.equal(await ev(()=>itemById(db,ids.c).status),'On hold');
 assert.equal(await ev(()=>document.activeElement.dataset.oc),'status','focus comes back to the cell');
 await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');
 assert.equal(await ev(()=>document.activeElement.dataset.oc),'due');
 // Enter on Due opens the date picker; choosing a day sets it; Delete clears it.
 await page.keyboard.press('Enter');
 assert.equal(await ev(()=>!!document.querySelector('.toolbarDatePopup')),true);
 await page.click('.toolbarDatePopup [data-pick-date="2026-12-24"]');
 assert.equal(await ev(()=>itemById(db,ids.c).dueDate),'2026-12-24');
 // A Todo after it would now be too early: the question (tests/order-push.cjs); afterwards the cell has the keys again.
 await page.locator('.orderPush [value=only]').click();await page.locator('.orderPush').waitFor({state:'detached'});
 await page.waitForFunction(()=>document.activeElement.dataset.oc==='due');
 await page.keyboard.press('Delete');
 assert.equal(await ev(()=>itemById(db,ids.c).dueDate||null),null);
 // Scheduled: the first date moves.
 await page.keyboard.press('ArrowLeft');await page.keyboard.press('Enter');
 await page.click('.toolbarDatePopup [data-pick-date="2026-12-23"]');
 assert.deepEqual(await ev(()=>itemById(db,ids.c).scheduledDates),['2026-12-23']);
 await page.locator('.orderPush [value=only]').click();await page.locator('.orderPush').waitFor({state:'detached'});await page.waitForFunction(()=>document.activeElement.dataset.oc==='scheduled');
 // ↓ goes to the same cell in the next row; Esc goes back to the row.
 await page.keyboard.press('ArrowDown');
 assert.equal(await ev(()=>[document.activeElement.closest('.row').dataset.id,document.activeElement.dataset.oc].join()),[await id('d'),'scheduled'].join());
 await page.keyboard.press('Escape');
 assert.equal(await ev(()=>document.activeElement.matches('.row')&&$('layout').classList.contains('outline-wide')),true);

 // Resizing: the line before a column follows the mouse; the column widens to the left (double-click resets).
 const grip=()=>page.locator('#outlineColumnsHead [data-oc-grip="scheduled"]').boundingBox();
 const width=()=>ev(()=>Math.round($('tree').querySelector('.ocCell[data-oc="scheduled"]').getBoundingClientRect().width));
 const g0=await grip(),w0=await width();
 await page.mouse.move(g0.x+g0.width/2,g0.y+g0.height/2);await page.mouse.down();
 await page.mouse.move(g0.x+g0.width/2-40,g0.y+g0.height/2,{steps:5});await page.mouse.up();
 const g1=await grip();
 assert.ok(Math.abs((g1.x-g0.x)+40)<=2,'the line moved with the mouse: '+(g1.x-g0.x));
 assert.equal(await width(),w0+40,'the column is 40 px wider');
 await page.locator('#outlineColumnsHead [data-oc-grip="scheduled"]').dblclick();
 assert.equal(await width(),w0,'double-click resets it');
 // ▦ Columns: turning Due off hides it; the choice is remembered.
 await page.click('#outlineColumnsButton');
 await page.click('.ocMenu [data-oc-choice="due"]');
 assert.equal(await ev(()=>!!$('tree').querySelector('.ocCell[data-oc="due"]')),false);
 assert.deepEqual(await ev(()=>JSON.parse(localStorage.getItem('ytnh-outline-columns'))),['status','scheduled','order','tags']);
 await page.keyboard.press('Escape');

 // Esc on the row brings the right pane back; columns go with it.
 await ev(()=>focusOutlineItem(ids.d));await page.keyboard.press('Escape');
 assert.equal(await ev(()=>$('layout').classList.contains('outline-wide')),false);
 assert.equal(await ev(()=>!!$('tree').querySelector('.ocCells')),false);
 assert.ok(await ev(()=>$('pinnedOutline').getClientRects().length>0),'pinned items are back');
 // Ctrl/⌘+3 from the wide Outline goes to the Calendar.
 await page.click('#outlineWideToggle');await ev(()=>focusOutlineItem(ids.d));
 await page.keyboard.press(mod+'+3');
 assert.equal(await ev(()=>$('layout').classList.contains('outline-wide')),false);

 // Dragging the Outline wide shows the columns that fit, without the wide mode.
 await ev(()=>$('layout').style.setProperty('--outline-pct','55%'));
 await page.waitForFunction(()=>!!$('tree').querySelector('.ocCells'));
 const shown=await ev(()=>[...$('outlineColumnsHead').querySelectorAll('.ocCell')].map(b=>b.dataset.oc));
 assert.ok(shown.length>=2&&shown.length<4&&shown[0]==='status','as many as fit: '+shown);
 await ev(()=>$('layout').style.setProperty('--outline-pct','34%'));
 await page.waitForFunction(()=>!$('tree').querySelector('.ocCells'));
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
