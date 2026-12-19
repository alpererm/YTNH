// The Board view's side panel has YTNH's tabs: Board (the view's Layout, Cards and Text settings, without
// Totals, Tidy and grid lines), Card (YTNH's own card editor: changes are YTNH changes with Undo) and Arrows
// (arrow types in this view, without calculations; the selected arrow's editor). Selecting a card shows Card,
// an arrow Arrows; the tab is remembered. Board settings has only Properties and Arrow types. Like the editor's
// panel it runs from the top, beside YTNH's top row, with no ✕ (the side-panel button closes it); the board's own
// search and filter buttons are gone (YTNH's apply).
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const MOD=process.platform==='darwin'?'Meta':'Control';
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
  autosaveEnabled=false;installDatabase(createEmptyDatabase());localStorage.removeItem('ytnh-board-panel-tab');
  const p=createItem(db,'Note');p.title='Project';
  const mk=(t,f)=>{const x=createItem(db,'Todo',p.id);x.title=t;Object.assign(x,f);return x};
  const a=mk('Order valves',{scheduledDates:['2026-12-21']}),b=mk('Install valves',{scheduledDates:['2026-12-28']});a.precedes=[b.id];
  window.ids={p:p.id,a:a.id,b:b.id};selected=p.id;render();focusAppArea(5);setBoardPanel(true);
 });
 await page.waitForFunction(()=>document.querySelectorAll('#calendarBody .bx-root .card').length===2);
 const tabs=()=>page.evaluate(()=>[...document.querySelectorAll('#bx-paneTabs button')].filter(b=>b.getClientRects().length).map(b=>b.textContent+(b.classList.contains('on')?'*':'')));
 const card=t=>page.locator('#calendarBody .bx-root .card',{hasText:t});
 assert.equal(await page.evaluate(()=>boardPanelShown()),true);
 // Selecting a card shows YTNH's Card tab with its title, status and dates.
 await card('Order valves').click();
 assert.deepEqual(await tabs(),['Board','Card*','Arrows']);
 {const r=await page.evaluate(()=>{const g=s=>document.querySelector(s).getBoundingClientRect();return {pane:g('#bx-pane'),head:g('#mainPaneHead'),tabs:g('#bx-paneTabs'),bar:g('.bx-root .bar')}});
  assert.ok(Math.abs(r.pane.top-r.head.top)<=1,'the panel starts at the top');
  assert.ok(Math.abs(r.tabs.bottom-r.head.bottom)<=1,'its tabs share the top row');
  assert.ok(r.head.right<=r.pane.left+1&&r.bar.right<=r.pane.left+1,'the top row and the toolbar end at the panel');
  assert.equal(await page.locator('#bx-paneTabs>button.on').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)','no shading');
  assert.equal(await page.locator('#bx-searchRow').isVisible(),false,'no board search');
  assert.equal(await page.locator('#bx-filterBtn').isVisible(),false,'no board filter');}
 const title=page.locator('#bx-paneBody .bxCard [data-bp=title]');
 assert.equal(await title.inputValue(),'Order valves');
 assert.equal(await page.locator('#bx-paneBody .bxCard [data-bp=status]').inputValue(),'Todo');
 // A change there is a YTNH change, with one Undo step, and the board shows it.
 await title.fill('Order the valves');await title.press('Enter');
 await page.waitForFunction(()=>itemById(db,ids.a).title==='Order the valves');
 await card('Order the valves').waitFor();
 await page.locator('#bx-paneBody .bxCard [data-bp=status]').selectOption('Waiting for');
 await page.waitForFunction(()=>itemById(db,ids.a).status==='Waiting for');
 await page.evaluate(()=>undo());
 await page.waitForFunction(()=>itemById(db,ids.a).status==='Todo'&&itemById(db,ids.a).title==='Order the valves');
 // Several cards: Boards' editor for all of them, under "Cards" with a count.
 await card('Install valves').click({modifiers:['Shift']});
 assert.deepEqual(await tabs(),['Board','Cards2*','Arrows']);
 // Board: Layout, Cards and Text; no Totals, Tidy or grid lines; a change goes into the board's view.
 await page.locator('#bx-paneTabs [data-host-tab=board]').click();
 assert.deepEqual(await tabs(),['Board*','Cards2','Arrows']);
 assert.deepEqual(await page.locator('#bx-paneBody .segstrip button').allTextContents(),['Layout','Cards','Text']);
 const labels=await page.locator('#bx-paneBody .row > label').allTextContents();
 assert.ok(labels.includes('Columns')&&labels.includes('Rows')&&!labels.includes('Totals'),JSON.stringify(labels));
 assert.equal(await page.locator('#bx-paneBody button',{hasText:'Tidy'}).count(),0);
 await page.locator('#bx-paneBody .segstrip button',{hasText:'Text'}).click();
 assert.equal(await page.locator('#bx-paneBody',{hasText:'Lines between rows and columns'}).count(),0);
 await page.locator('#bx-paneBody .segstrip button',{hasText:'Layout'}).click();
 await page.locator('#bx-paneBody .row',{hasText:'Columns'}).locator('select').selectOption({label:'Tags'});
 await page.waitForFunction(()=>itemById(db,ids.p).boardsViews?.views?.[0]?.x==='tags');
 assert.equal(await page.evaluate(()=>localStorage.getItem('ytnh-board-panel-tab')),'board','the tab is remembered');
 // Freeze is two checkboxes, one under the other (the editor's design; tests/board-panel-editor-style.cjs).
 const lefts=await page.locator('#bx-paneBody .row',{hasText:'Freeze'}).locator('.chip').evaluateAll(els=>els.map(e=>Math.round(e.getBoundingClientRect().left)));
 assert.equal(lefts.length,2);assert.equal(new Set(lefts).size,1,'Freeze checkboxes one under the other');
 // Arrows: the types in this view, no calculations; selecting an arrow shows its editor there.
 await page.locator('#bx-paneTabs [data-host-tab=arrows]').click();
 assert.ok((await page.locator('#bx-paneBody .row > label').allTextContents()).includes('Relates to'));
 assert.equal(await page.locator('#bx-paneBody',{hasText:'Calculate along arrows'}).count(),0);
 await page.locator('#bx-paneTabs [data-host-tab=board]').click();
 await page.locator('#bx-paneBody .row',{hasText:'Columns'}).locator('select').selectOption({label:'Status'});
 await page.waitForFunction(()=>itemById(db,ids.p).boardsViews.views[0].x==='todo-status');
 await page.evaluate(()=>{const id=BoardsHost.app.doc.connections[0].id;document.querySelector(`#calendarBody g.arrow[data-arrow="${id}"]`)?.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,clientX:0,clientY:0}))});
 await page.waitForFunction(()=>document.querySelector('#bx-paneTabs [data-host-tab=arrows]')?.classList.contains('on'));
 assert.ok(await page.locator('#bx-paneBody select').count()>0,'the arrow editor');
 // Board settings: only what belongs to the board.
 await page.locator('#bx-paneTabs [data-host-tab=board]').click();
 await page.locator('#bx-paneBody .settings-link').click();
 const pages=await page.evaluate(()=>[...document.querySelectorAll('.bx-root dialog[open] nav button, .bx-root dialog[open] .sd-nav button, .bx-root [role=dialog] .sd-nav button')].map(b=>b.textContent.trim()));
 assert.deepEqual(pages,['Properties','Arrow types'],JSON.stringify(pages));
 await page.keyboard.press('Escape');
 // YTNH's side-panel button closes the panel and opens it again.
 await page.click('#plannerToggle');
 assert.equal(await page.evaluate(()=>boardPanelShown()),false);
 assert.equal(await page.locator('#mainPaneHead').evaluate(e=>getComputedStyle(e).marginRight),'0px','closed, the top row is full width');
 await page.click('#plannerToggle');
 assert.equal(await page.evaluate(()=>boardPanelShown()),true);
 assert.deepEqual(errors,[]);
 console.log('PASS board side panel: YTNH tabs (Board, Card, Arrows), YTNH card editor with Undo, Boards settings without the left-out parts');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
