// "Open its board (N inside)" in the board's Card tab opens the card's own board. Once that board is shown, the Card tab still
// shows the same item (it stays selected), so the button is left out there: it would open the board already shown.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:800}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').join(__dirname,'..','app.html')).href);
 await page.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());
  const p=createItem(db,'Todo');p.title='Find your way';for(const t of ['One','Two','Three'])createItem(db,'Todo',p.id).title=t;
  createItem(db,'Todo').title='Organise';selected=null;render();focusAppArea(5)});
 await page.waitForSelector('#calendarBody .bx-root .card');
 if(!await page.evaluate(()=>boardPanelShown()))await page.evaluate(()=>setBoardPanel(true));
 await page.locator('#calendarBody .bx-root .card',{hasText:'Find your way'}).first().click();
 const btn=page.locator('#bx-pane [data-board-open]');
 assert.equal((await btn.textContent()).trim(),'Open its board (3 inside) ›');
 await btn.click();
 await page.waitForFunction(()=>boardViewItem()?.title==='Find your way');
 assert.deepEqual(await page.locator('#calendarBody .bx-root .card').evaluateAll(c=>c.map(x=>x.textContent.trim()).sort()),['One','Three','Two']);
 assert.equal(await page.locator('#bx-pane .bpTitle').inputValue(),'Find your way','the Card tab still shows the item');
 assert.equal(await btn.count(),0,'no button for the board already shown');
 assert.equal(await page.locator('#bx-pane [data-bp-open-editor]').count(),1,'Open in editor stays');
 assert.deepEqual(errors,[]);
 console.log('PASS board Card tab: "Open its board (N inside)" opens the inner board and is left out once it is shown');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
