// Board: Ctrl/Cmd+Down opens the board inside the selected card, Ctrl/Cmd+Up goes up to the board outside with
// the card you came from selected (as in the Boards app); a heading in between is skipped; at the top level it says so.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:860}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const M=await page.evaluate(()=>IS_MAC)?'Meta':'Control';
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const p=createItem(db,'Note');p.title='Plant';
   const h=createItem(db,'Note',p.id);h.title='Phase 1';h.heading=true;
   const l=createItem(db,'Note',h.id);l.title='Line 3';
   const t=createItem(db,'Todo',l.id);t.title='Order pumps';
   createItem(db,'Note').title='Office';
   window.ids={p:p.id,l:l.id,t:t.id};selected=null;render();focusAppArea(5);
 });
 await page.waitForSelector('[data-board-card]');
 const ev=f=>page.evaluate(f);
 const board=()=>page.locator('#calendarPeriodTitle').innerText();
 const toast=()=>page.locator('#toast, .toast').last().innerText().catch(()=>'');
 assert.equal(await board(),'Top level');

 // Down: into Plant (its card selected), then into Line 3 (under the heading Phase 1).
 await page.locator('[data-board-card]',{hasText:'Plant'}).click();
 await page.keyboard.press(M+'+ArrowDown');
 assert.equal(await board(),'Plant');
 assert.equal(await ev(()=>selected),await ev(()=>ids.p));
 await page.locator('[data-board-card]',{hasText:'Line 3'}).click();
 await page.keyboard.press(M+'+ArrowDown');
 assert.equal(await board(),'Line 3');
 assert.equal(await page.locator('[data-board-card]',{hasText:'Order pumps'}).count(),1);

 // Up: back to Plant (past the heading) with Line 3 selected and focused; again to the top with Plant selected.
 await page.keyboard.press(M+'+ArrowUp');
 assert.equal(await board(),'Plant');
 assert.equal(await ev(()=>selected),await ev(()=>ids.l));
 assert.equal(await ev(()=>document.activeElement?.dataset?.boardCard),await ev(()=>ids.l));
 await page.keyboard.press(M+'+ArrowDown');
 assert.equal(await board(),'Line 3','Down again goes back in');
 await page.keyboard.press(M+'+ArrowUp');await page.keyboard.press(M+'+ArrowUp');
 assert.equal(await board(),'Top level');
 assert.equal(await ev(()=>selected),await ev(()=>ids.p));
 await page.keyboard.press(M+'+ArrowUp');
 assert.match(await toast(),/top level/);
 assert.deepEqual(errors,[]);
 console.log('PASS board levels: Ctrl/Cmd+Down opens the card’s board, Ctrl/Cmd+Up goes up with the card selected, headings skipped');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
