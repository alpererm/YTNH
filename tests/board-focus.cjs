// Board Focus Mode: F11 (Ctrl+Cmd+F on macOS) or the bar's button hides the Outline so the board fills the
// window; Esc, the same key or leaving the Board brings it back. In the editor F11 stays the editor's Focus Mode.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:860}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const p=createItem(db,'Note');p.title='Plant move';
   for(const [t,st] of [['Pack','Todo'],['Ship','Done']]){const x=createItem(db,'Todo',p.id);x.title=t;x.status=st}
   window.pid=p.id;selected=p.id;render();
 });
 const outlineShown=()=>page.evaluate(()=>getComputedStyle(document.querySelector('.treepanel')).display!=='none');
 const boardWidth=()=>page.evaluate(()=>Math.round($('calendarBody').getBoundingClientRect().width));
 await page.click('#boardMode');
 await page.waitForSelector('[data-board-card]');
 const narrow=await boardWidth();
 assert.ok(await outlineShown());
 assert.equal(await page.locator('[data-board-full]').getAttribute('aria-pressed'),'false');

 // F11 on the board: the Outline steps aside and the board is wider.
 await page.keyboard.press('F11');
 assert.equal(await outlineShown(),false,'the Outline is hidden');
 assert.ok(await boardWidth()>narrow+200,'the board fills the window');
 assert.equal(await page.evaluate(()=>$('layout').classList.contains('editor-focus')),false,'not the editor’s Focus Mode');
 assert.equal(await page.evaluate(()=>calendarMode),'board');
 assert.equal(await page.locator('[data-board-full]').getAttribute('aria-pressed'),'true');
 // Esc brings the Outline back.
 await page.locator('#calendarBody').focus();
 await page.keyboard.press('Escape');
 assert.ok(await outlineShown(),'Esc leaves Focus Mode');

 // The bar's button, then F11 again.
 await page.click('[data-board-full]');
 assert.equal(await outlineShown(),false,'the button enters it');
 await page.keyboard.press('F11');
 assert.ok(await outlineShown(),'the same key leaves it');

 // Leaving the Board ends it; coming back starts normal.
 await page.click('[data-board-full]');
 assert.equal(await outlineShown(),false);
 await page.evaluate(()=>focusAppArea(3));await page.waitForTimeout(50);
 assert.ok(await outlineShown(),'the Calendar shows the Outline');
 assert.equal(await page.evaluate(()=>$('layout').classList.contains('board-focus')),false);
 await page.evaluate(()=>focusAppArea(5));await page.waitForTimeout(50);
 assert.ok(await outlineShown(),'back on the Board: not full screen');
 await page.click('[data-board-full]');
 await page.evaluate(()=>focusAppArea(1));await page.waitForTimeout(50);
 assert.ok(await outlineShown(),'Mod+1 shows the Outline');

 // In the editor F11 is still the editor's Focus Mode.
 await page.evaluate(()=>{edit(pid);setView('editor')});
 await page.keyboard.press('F11');
 assert.equal(await page.evaluate(()=>$('layout').classList.contains('editor-focus')),true);
 assert.equal(await page.evaluate(()=>$('layout').classList.contains('board-focus')),false);
 await page.keyboard.press('F11');

 assert.deepEqual(errors,[]);
 console.log('PASS Board Focus Mode: F11 and the button hide the Outline, Esc and the same key bring it back, leaving the Board ends it, the editor keeps its own');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
