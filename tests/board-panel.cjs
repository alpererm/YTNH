// Board: the sidebar button opens a card panel beside the board (not the Daily Planner). It follows the selected
// card; title, status, scheduled dates and tags change from it with Undo; Mod+\ and ✕ close it; it is gone in other
// views and in the editor, where the button is the Daily Planner's again.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const M=await page.evaluate(()=>IS_MAC)?'Meta':'Control';
 await page.evaluate(()=>{
   try{localStorage.removeItem('ytnh-board-panel')}catch{}
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const p=createItem(db,'Note');p.title='Boiler';
   const mk=(t,f)=>{const x=createItem(db,'Todo',p.id);x.title=t;Object.assign(x,f);return x};
   window.ids={a:mk('Install valves',{scheduledDates:['2026-12-17','2026-12-18'],explicitTags:['site']}).id,b:mk('Pressure test').id};
   selected=p.id;render();focusAppArea(5);
 });
 await page.waitForSelector('[data-board-card]');
 const ev=f=>page.evaluate(f);
 const panel=page.locator('#boardPanel');
 const shown=()=>ev(()=>!!document.querySelector('#calendarBody:not(.hidden)~#boardPanel:not([hidden])')&&getComputedStyle($('boardPanel')).display!=='none');
 const planner=()=>ev(()=>!!$('dailyPlanner')&&!$('dailyPlanner').hidden);

 await page.locator('[data-board-card]',{hasText:'Install valves'}).click();
 await page.click('#plannerToggle');
 assert.ok(await shown(),'the card panel opens');
 assert.equal(await planner(),false,'not the Daily Planner');
 assert.equal(await page.locator('#plannerToggle').getAttribute('aria-pressed'),'true');
 assert.equal(await panel.locator('[data-bp="title"]').inputValue(),'Install valves');
 const pr=await panel.boundingBox(),br=await page.locator('#calendarBody').boundingBox();
 assert.ok(br.x+br.width<=pr.x+1,'the board makes room for it');

 // Another card: the panel follows.
 await page.locator('[data-board-card]',{hasText:'Pressure test'}).click();
 assert.equal(await panel.locator('[data-bp="title"]').inputValue(),'Pressure test');
 await page.locator('[data-board-card]',{hasText:'Install valves'}).click();

 // Title (Enter), status, removing a date, adding a tag: each changes the item; Undo goes back one step.
 await panel.locator('[data-bp="title"]').fill('Install valves now');await panel.locator('[data-bp="title"]').press('Enter');
 assert.equal(await ev(()=>itemById(db,ids.a).title),'Install valves now');
 assert.equal(await page.locator('[data-board-card]',{hasText:'Install valves now'}).count(),1);
 await panel.locator('[data-bp="status"]').selectOption('Waiting for');
 assert.equal(await ev(()=>itemById(db,ids.a).status),'Waiting for');
 await panel.locator('[data-bp-unschedule="2026-12-18"]').click();
 assert.deepEqual(await ev(()=>itemById(db,ids.a).scheduledDates),['2026-12-17']);
 await panel.locator('[data-bp="tag"]').fill('urgent');await panel.locator('[data-bp="tag"]').press('Enter');
 assert.deepEqual(await ev(()=>itemById(db,ids.a).explicitTags),['site','urgent']);
 assert.equal(await panel.locator('[data-bp="tag"]').evaluate(e=>e===document.activeElement),true,'ready for the next tag');
 await ev(()=>undo());
 assert.deepEqual(await ev(()=>itemById(db,ids.a).explicitTags),['site']);
 assert.equal(await panel.locator('.bpChip',{hasText:'#urgent'}).count(),0,'the panel shows the Undo');
 await ev(()=>undo());await ev(()=>undo());await ev(()=>undo());
 assert.equal(await ev(()=>itemById(db,ids.a).title),'Install valves');
 assert.equal(await ev(()=>itemById(db,ids.a).status||'Todo'),'Todo');

 // Mod+\ closes and opens it; ✕ closes it; it stays closed or open across views as left.
 await page.locator('#calendarBody').focus();
 await page.keyboard.press(M+'+Backslash');assert.equal(await shown(),false);
 await page.keyboard.press(M+'+Backslash');assert.ok(await shown());
 await panel.locator('[data-bp-close]').click();assert.equal(await shown(),false);
 await page.click('#plannerToggle');assert.ok(await shown());

 // Another view: no panel, and the button is the Daily Planner's again.
 await ev(()=>focusAppArea(3));await page.waitForTimeout(200);
 assert.equal(await shown(),false);
 assert.match(await page.locator('#plannerToggle').getAttribute('aria-label'),/Daily Planner/);
 await ev(()=>focusAppArea(5));await page.waitForSelector('[data-board-card]');
 assert.ok(await shown(),'back on the board it is open again');
 // Open in editor: the editor takes the place, the panel goes.
 await panel.locator('[data-bp-open-editor]').click();
 assert.ok(await ev(()=>editorIsOpen()));
 assert.equal(await shown(),false);
 assert.deepEqual(errors,[]);
 console.log('PASS board panel: sidebar button opens the card panel on the board, follows the selection, edits with Undo, Mod+\\ and ✕, gone elsewhere');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
