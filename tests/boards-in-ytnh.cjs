// YTNH's Board view is the Boards app's board, working on the library: clicking a card selects its item,
// Delete deletes it, Enter opens it in the editor, YTNH's Undo takes changes back and the board follows,
// YTNH's new-item shortcut makes a card, Ctrl/⌘+↓ opens the board inside a card, and the theme follows YTNH's.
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
  autosaveEnabled=false;installDatabase(createEmptyDatabase());
  const p=createItem(db,'Note');p.title='Project';
  const mk=(t,f,parent=p.id)=>{const x=createItem(db,'Todo',parent);x.title=t;Object.assign(x,f);return x};
  const a=mk('Order valves',{scheduledDates:['2026-12-21']}),b=mk('Install valves',{scheduledDates:['2026-12-28']}),c=mk('Old idea',{scheduledDates:['2026-12-21']});
  mk('Inner step',{},b.id);
  window.ids={p:p.id,a:a.id,b:b.id,c:c.id};selected=p.id;render();focusAppArea(5);
 });
 await page.waitForFunction(()=>document.querySelectorAll('#calendarBody .bx-root .card').length===3);
 const card=t=>page.locator('#calendarBody .bx-root .card',{hasText:t});
 // The Boards app's file menu and projects pane are not shown.
 assert.equal(await page.locator('#bx-menuBtn').isVisible(),false);assert.equal(await page.locator('#bx-nav').isVisible(),false);
 // Clicking a card selects its item in YTNH.
 await card('Order valves').click();
 await page.waitForFunction(()=>selected===ids.a);
 // Delete: the item goes to Recently deleted; YTNH's Undo brings it back on the board.
 await card('Old idea').click();await page.keyboard.press('Delete');
 await page.waitForFunction(()=>itemById(db,ids.c)?.archived===true);
 assert.equal(await page.evaluate(()=>document.querySelector('#modalbg')?.classList.contains('open')||false),false,'YTNH’s delete dialog did not open too');
 await page.keyboard.press(MOD+'+z');
 await page.waitForFunction(()=>!itemById(db,ids.c)?.archived&&[...document.querySelectorAll('.bx-root .card')].some(c=>c.textContent.includes('Old idea')));
 // A change in YTNH shows on the board.
 await page.evaluate(()=>{checkpoint();itemById(db,ids.a).title='Order the valves';render()});
 await card('Order the valves').waitFor();
 // Ctrl/⌘+↓ opens the board inside a card; the item is selected in YTNH.
 await card('Install valves').click();await page.keyboard.press(MOD+'+ArrowDown');
 await page.waitForFunction(()=>boardViewId===ids.b&&[...document.querySelectorAll('.bx-root .card')].some(c=>c.textContent.includes('Inner step')));
 await page.keyboard.press(MOD+'+ArrowUp');
 await page.waitForFunction(()=>boardViewId===ids.p);
 // Enter opens the selected card in the editor.
 await card('Order the valves').click();await page.keyboard.press('Enter');
 await page.waitForFunction(()=>editorIsOpen()&&selected===ids.a);
 // Esc goes back to the board the card is on (the Board button would open the board inside the card).
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#calendarBody').classList.contains('hidden')&&document.querySelector('.bx-root')?.isConnected);
 assert.equal(await page.evaluate(()=>boardViewItem()?.id===ids.p),true);
 // The theme follows YTNH's.
 await page.evaluate(()=>applyTheme('dark'));
 assert.equal(await page.evaluate(()=>document.querySelector('.bx-root').dataset.theme),'dark');
 await page.evaluate(()=>applyTheme('light'));
 // YTNH's side-panel button shows and hides the board's side panel.
 const paneShown=()=>page.evaluate(()=>!BoardsHost.root.classList.contains('no-pane'));
 const was=await paneShown();
 await page.locator('#itemPanelToggle').click();
 assert.equal(await paneShown(),!was,'the button toggles the board’s panel');
 await page.locator('#itemPanelToggle').click();
 assert.equal(await paneShown(),was);
 // YTNH's new-item shortcut works on the board: the new item is a card on it.
 const count=await page.evaluate(()=>db.items.length);
 await card('Order the valves').click();await page.keyboard.press(MOD+'+t');
 await page.waitForFunction(n=>db.items.length===n+1,count);
 const made=await page.evaluate(()=>{const it=db.items.at(-1);return {parent:it.parentId===ids.p,type:it.type}});
 assert.deepEqual(made,{parent:true,type:'Todo'},'the new Task is on this board');
 // Leaving the Board view: the board no longer takes keys.
 await page.evaluate(()=>{calendarMode='week';renderCalendarContents()});
 assert.equal(await page.evaluate(()=>BoardsHost.active),false);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
