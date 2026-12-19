// Mod+Alt+Up / Mod+Alt+Down in the right pane selects the Outline item above or below, and focus stays there:
// the editor opens that item with the cursor in its text; Calendar keeps focus without opening the editor (even
// with the editor as the default view); on the board a card of the open board is selected and the board stays.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const combo=(await page.evaluate(()=>IS_MAC))?'Meta+Alt+':'Control+Alt+';
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const p=createItem(db,'Note');p.title='Boiler';
   const mk=t=>{const x=createItem(db,'Todo',p.id);x.title=t;x.content=t+' notes';return x};
   const a=mk('Install valves'),b=mk('Pressure test'),c=mk('Commission');
   window.ids={p:p.id,a:a.id,b:b.id,c:c.id};selected=a.id;render();focusAppArea(2);
 });
 const ev=f=>page.evaluate(f);
 await page.waitForFunction(()=>editorIsOpen()&&editorDisplayedId===ids.a);
 await page.locator('#richEditor').click();

 // Editor: down opens the next item, the cursor stays in the editor.
 await page.keyboard.press(combo+'ArrowDown');
 assert.equal(await ev(()=>selected),await ev(()=>ids.b));
 assert.equal(await ev(()=>editorDisplayedId),await ev(()=>ids.b));
 assert.equal(await ev(()=>$('editor').contains(document.activeElement)),true,'focus stays in the editor');
 assert.equal(await ev(()=>$('tree').querySelector('.row.sel')?.dataset.id),await ev(()=>ids.b),'the Outline shows the new selection');
 await page.keyboard.press(combo+'ArrowUp');await page.keyboard.press(combo+'ArrowUp');
 assert.equal(await ev(()=>editorDisplayedId),await ev(()=>ids.p),'up again reaches the parent');
 // Typing still goes into the editor, and nothing was typed by the shortcut.
 assert.equal(await ev(()=>itemById(db,ids.b).content),'Pressure test notes');

 // Calendar: the selection moves, the editor stays closed even with the editor as the default view, focus stays.
 await ev(()=>{appearance.defaultView='editor';focusAppArea(3)});
 await page.waitForFunction(()=>!editorIsOpen());
 await ev(()=>{selected=ids.a;render()});
 await page.locator('#calendarBody').focus();
 await page.keyboard.press(combo+'ArrowDown');
 assert.equal(await ev(()=>selected),await ev(()=>ids.b));
 assert.equal(await ev(()=>editorIsOpen()),false);
 assert.equal(await ev(()=>document.querySelector('.mainpanel').contains(document.activeElement)),true,'focus stays in the Calendar');
 assert.equal(await ev(()=>appearance.defaultView),'editor','the default view is left as it was');

 // Board: on the Boiler board the next card is selected and the board stays.
 await ev(()=>focusAppArea(5));
 await page.waitForFunction(()=>calendarMode==='board');
 await ev(()=>openBoardOf(ids.p));
 assert.deepEqual(await ev(()=>db.items.map(i=>i.title)),['Boiler','Install valves','Pressure test','Commission'],'no title changed on the way');
 await page.waitForSelector('#calendarBody .bx-root .card');
 await page.locator('#calendarBody .bx-root .card',{hasText:'Install valves'}).click();
 const boardBefore=await ev(()=>boardViewId);
 await page.keyboard.press(combo+'ArrowDown');
 assert.equal(await ev(()=>selected),await ev(()=>ids.b));
 assert.equal(await ev(()=>boardViewId),boardBefore,'same board');
 assert.equal(await ev(()=>BoardsHost.app.selected.has(ids.b)&&BoardsHost.app.selected.size===1),true,'the card is selected on the board');
 assert.equal(await ev(()=>document.querySelector('.mainpanel').contains(document.activeElement)),true,'focus stays on the board');

 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
