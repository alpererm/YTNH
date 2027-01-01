// The right panel is about the selected item in every view, with the tabs Properties, Outline and Files; the Daily
// Planner has its own button (the clock) and takes the panel's place while it is open. Outside the editor,
// Properties ends with the first lines of the text (checkboxes work, links open, a click opens the item) and a
// folded History and links. The board's look is under Display; its properties and arrow types in Settings → Board.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const MOD=process.platform==='darwin'?'Meta':'Control';
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await (await browser.newContext({viewport:{width:1500,height:900}})).newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
  autosaveEnabled=false;installDatabase(createEmptyDatabase());
  const p=createItem(db,'Note');p.title='Project';
  const mk=(t,f)=>{const x=createItem(db,'Todo',p.id);x.title=t;Object.assign(x,f);return x};
  const a=mk('Order valves',{scheduledDates:['2026-12-21']}),b=mk('Install valves',{scheduledDates:['2026-12-28']}),c=mk('No notes',{});
  a.precedes=[b.id];b.content='After [['+refToken(a.id)+']].';
  a.content='## Sizes\n```\n- [ ] not a checkbox\n```\n- [ ] Check the flange\n- [x] Call the supplier\n\n'+Array.from({length:20},(_,i)=>'Line '+i).join('\n\n')+'\n\n## Prices\nLater';
  window.ids={p:p.id,a:a.id,b:b.id,c:c.id};selected=a.id;render();focusAppArea(3);
 });
 const ev=(f,a)=>page.evaluate(f,a),settle=()=>page.waitForTimeout(80);
 const tabs=sel=>ev(s=>[...document.querySelectorAll(s)].filter(b=>b.getClientRects().length).map(b=>b.textContent.trim()),sel);
 const panel=page.locator('#itemPanel');
 // Calendar: closed at first; the button and Mod+\ open it.
 assert.equal(await panel.isVisible(),false);
 await page.click('#itemPanelToggle');assert.equal(await panel.isVisible(),true);
 assert.deepEqual(await tabs('#itemPanel [role=tab]'),['Properties','Headings','Files']);
 assert.equal(await panel.locator('[data-bp=title]').inputValue(),'Order valves');
 await page.keyboard.press(MOD+'+Backslash');assert.equal(await panel.isVisible(),false);
 await page.keyboard.press(MOD+'+Backslash');assert.equal(await panel.isVisible(),true);
 // The clock is left of the panel button; the two panels take turns, and closing the planner brings this one back.
 {const [clock,button]=await ev(()=>['plannerToggle','itemPanelToggle'].map(i=>$(i).getBoundingClientRect().left));assert.ok(clock<button)}
 await page.click('#plannerToggle');await settle();assert.equal(await panel.isVisible(),false);assert.equal(await ev(()=>dailyPlanner.visible),true);
 await page.click('#plannerToggle');await settle();assert.equal(await panel.isVisible(),true);
 await page.click('#plannerToggle');await page.click('#itemPanelToggle');await settle();
 assert.equal(await panel.isVisible(),true);assert.equal(await ev(()=>dailyPlanner.visible),false);
 // One width for the planner and every panel at the right; resizing one resizes all.
 const left=sel=>page.locator(sel).evaluate(async e=>{await Promise.all(e.getAnimations().map(a=>a.finished.catch(()=>{})));return Math.round(e.getBoundingClientRect().left)});/* after it slid in */
 {const at=await left('#itemPanel');await page.click('#plannerToggle');await settle();assert.equal(await left('#dailyPlanner'),at,'the planner opens at the panel\'s width');
  await page.locator('#dailyPlanner .planGrip').focus();for(let i=0;i<4;i++)await page.keyboard.press('ArrowLeft');
  const wide=await left('#dailyPlanner');assert.equal(wide,at-40);await page.click('#plannerToggle');await page.waitForTimeout(400);assert.equal(await left('#itemPanel'),wide,'resizing the planner resizes the panel');
  await ev(()=>edit(ids.a));await page.waitForTimeout(400);assert.ok(Math.abs(await left('#editorSidebar')-wide)<=1,'the editor\'s panel');
  await ev(()=>{selected=ids.p;render();focusAppArea(5);setBoardPanel(true)});await page.waitForTimeout(700);assert.ok(Math.abs(await left('#bx-pane')-wide)<=1,'the board\'s panel');
  // The board's own handle does the same, and the width is there again after a restart.
  {const r=await page.locator('#bx-paneResize').boundingBox();await page.mouse.move(r.x+r.width/2,r.y+200);await page.mouse.down();await page.mouse.move(r.x+r.width/2-60,r.y+200,{steps:4});await page.mouse.up();
   const [now,stored]=await ev(()=>[rightPanelWidth,Number(localStorage.getItem('ytnh-right-panel-width'))]);assert.ok(now>380&&now<420,'dragged on the board: '+now);assert.equal(stored,now)
   const again=await page.context().newPage();await again.goto(page.url());assert.equal(await again.evaluate(()=>rightPanelWidth),now,'kept after a restart');await again.close()}
  await ev(()=>{setRightPanelWidth(300);setBoardPanel(false);focusAppArea(3);selected=ids.a;render();setItemPanel(true)});await settle();}
 // Order: the words are headings with the Todos below them.
 {const r=await ev(()=>{const g=e=>e.getBoundingClientRect(),b=document.querySelector('#itemPanel [data-order-group=before]');return {word:g(b.querySelector('.orderWord')),row:g(b.querySelector('.bvArrowItem')),text:b.querySelector('.orderWord').textContent}});
  assert.equal(r.text,'After this');assert.ok(r.row.top>=r.word.bottom);assert.ok(Math.abs(r.row.left-r.word.left)<8)}
 // Notes: cut with Show all; a checkbox changes its own line and nothing in code; one Undo step.
 const notes=panel.locator('.bpNotesText');
 await page.waitForFunction(()=>!document.querySelector('#itemPanel .bpNotesAll').hidden);
 const cut=(await notes.boundingBox()).height;assert.ok(cut<200);
 await panel.locator('.bpNotesAll').click();assert.ok((await notes.boundingBox()).height>cut*2);
 await notes.locator('input.md-check').first().click();await settle();
 assert.match(await ev(()=>itemById(db,ids.a).content),/- \[ \] not a checkbox\n```\n- \[x\] Check the flange\n- \[x\] Call/);
 assert.equal(await panel.isVisible(),true,'ticking does not open the item');
 await ev(()=>undo());await settle();assert.match(await ev(()=>itemById(db,ids.a).content),/- \[ \] Check the flange/);
 // History and links: folded, no ID or counters; it lists what links here.
 const history=panel.locator('.itemHistory');
 assert.equal(await history.evaluate(e=>e.open),false);await history.locator('summary').click();
 assert.match(await history.innerText(),/Created[\s\S]*Changed[\s\S]*Linked from[\s\S]*Install valves/);
 assert.doesNotMatch(await history.innerText(),/ID|Copy|Children|Parent/);
 // Selecting another item changes the panel; without notes there is no Notes part.
 await page.locator('#tree .row[data-id="'+await ev(()=>ids.c)+'"] .title').click();await settle();
 assert.equal(await panel.locator('[data-bp=title]').inputValue(),'No notes');assert.equal(await panel.locator('.bpNotes').count(),0);
 assert.equal(await panel.locator('.linkedFrom').count(),0);
 // The title is edited in place.
 await panel.locator('[data-bp=title]').fill('Still no notes');await panel.locator('[data-bp=title]').press('Tab');await settle();
 assert.equal(await ev(()=>itemById(db,ids.c).title),'Still no notes');
 // Outline tab: the headings; one opens the item. Alt+1–3 choose the tabs here too.
 await page.locator('#tree .row[data-id="'+await ev(()=>ids.a)+'"] .title').click();
 await page.keyboard.press('ControlOrMeta+Alt+Digit2');await settle();
 assert.deepEqual(await tabs('#itemPanel .bpHeadingLink'),['Sizes','Prices']);
 await panel.locator('.bpHeadingLink').nth(1).click();await settle();
 assert.equal(await ev(()=>editorIsOpen()&&selected===ids.a),true);assert.equal(await panel.isVisible(),false);
 // The editor: the same tabs, no preview, History and links folded in Properties, and its own clock.
 assert.deepEqual(await tabs('#editorSidebar [role=tab]'),['Properties','Headings','Files']);
 assert.equal(await page.locator('#editorSidebar .bpNotes').count(),0);
 assert.equal(await page.locator('#editorHistory').count(),1);
 await page.click('#editorPlannerToggle');await settle();assert.equal(await ev(()=>dailyPlanner.visible&&editorIsOpen()),true);
 await page.click('#editorPlannerToggle');await settle();assert.equal(await ev(()=>dailyPlanner.visible),false);
 // Targets keeps the panel; clicking the preview text opens the item.
 await ev(()=>document.activeElement.blur());await page.keyboard.press('Alt+Digit4');await settle();assert.equal(await panel.isVisible(),true);
 await page.keyboard.press('ControlOrMeta+Alt+Digit1');await settle();
 await panel.locator('.bpNotesText [data-mdblock=p]').last().click();await settle();assert.equal(await ev(()=>editorIsOpen()),true);
 // Board: the planner button and the panel take turns there too.
 await ev(()=>{selected=ids.p;render();document.activeElement.blur()});await page.keyboard.press('Alt+Digit5');
 await page.waitForFunction(()=>document.querySelectorAll('#calendarBody .bx-root .card').length===3);
 await ev(()=>setBoardPanel(true));await settle();
 assert.deepEqual(await tabs('#bx-paneTabs [data-host-tab]'),['Properties','Headings','Files']);
 await page.click('#plannerToggle');await settle();assert.equal(await page.locator('#bx-pane').isVisible(),false);
 await page.click('#plannerToggle');await settle();assert.equal(await page.locator('#bx-pane').isVisible(),true);
 // Display: four parts, one at a time; Esc and a click outside close it.
 const pop=page.locator('#bx-displayPop');
 await page.click('#bx-displayBtn');assert.equal(await pop.isVisible(),true);
 assert.deepEqual(await tabs('#bx-displayPop [role=tab]'),['Layout','Cards','Text','Arrows']);
 await page.keyboard.press('Escape');assert.equal(await pop.isVisible(),false);
 await page.click('#bx-displayBtn');await page.locator('#mainPaneHead').click({position:{x:60,y:10}});assert.equal(await pop.isVisible(),false);
 // Board settings opens Settings → Board; so it does with the Board never shown (Calendar after a reload).
 await page.click('#bx-displayBtn');await pop.locator('.settings-link').click();
 await page.locator('.boardSettings [data-page=props] .prop-row').first().waitFor();
 assert.equal(await page.locator('#settingsTab-board').getAttribute('aria-selected'),'true');
 // A property's own dialog: Esc closes only that.
 await page.locator('.boardSettings .prop-row',{hasText:'Status'}).click();await page.locator('dialog[open]').waitFor();
 await page.keyboard.press('Escape');await settle();
 assert.equal(await page.locator('dialog[open]').count(),0);assert.equal(await page.locator('.boardSettings').isVisible(),true,'Settings stays open');
 // A new arrow type is saved in the library.
 const add=page.locator('.boardSettings [data-page=arrows]').locator('input[placeholder]').last();
 await add.fill('Blocks');await add.press('Enter');await settle();
assert.match(await ev(()=>JSON.stringify(db)),/Blocks/);
 // The Board never shown: a fresh page, in the Calendar.
 await page.reload();
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());createItem(db,'Todo').title='One';render();focusAppArea(3);openSettings();$('settingsTab-board').click()});
 await page.locator('.boardSettings [data-page=props] .prop-row').first().waitFor();
 assert.equal(await ev(()=>calendarMode),'weeks');
 await page.locator('.boardSettings .prop-row',{hasText:'Status'}).click();
 assert.equal(await page.locator('dialog[open] input').first().isVisible(),true,'the property dialog shows');
 // The Board then opens as usual.
 await page.keyboard.press('Escape');await page.keyboard.press('Escape');await settle();
 await ev(()=>focusAppArea(5));await page.locator('#calendarBody .bx-root .card',{hasText:'One'}).waitFor();
 assert.equal(await ev(()=>{const r=document.querySelector('#calendarBody .bxHost').getBoundingClientRect();return r.left>=0&&r.width>300}),true);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
