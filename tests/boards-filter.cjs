// YTNH's search and filters on the board, as in the Calendar: filters (type, status, Show inactive, Ready to start)
// leave cards off the board; search dims the cards that don't match. Hidden cards stay in the library: editing
// the board with a filter on loses nothing (their links stay).
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a);
 await ev(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const p=createItem(db,'Note');p.title='Plant move';
   const mk=(t,type='Todo')=>{const x=createItem(db,type,p.id);x.title=t;return x};
   const a=mk('Pack boxes'),b=mk('Ship crates'),c=mk('Insure load'),n=mk('Movers contact','Note');
   c.status='Done';a.precedes=[b.id];
   window.ids={p:p.id,a:a.id,b:b.id,c:c.id,n:n.id};selected=p.id;render();focusAppArea(5);
 });
 await page.waitForSelector('#calendarBody .bx-root .card');
 const cards=()=>page.locator('#calendarBody .bx-root .card[data-id]').evaluateAll(els=>[...new Set(els.map(e=>e.querySelector('.card-title,.title')?.textContent?.trim()||e.innerText.split('\n')[0].trim()))].sort());
 const dimmed=()=>page.locator('#calendarBody .bx-root .card.ytnhSearchMiss').evaluateAll(els=>[...new Set(els.map(e=>e.innerText.split('\n')[0].trim()))].sort());
 const settle=()=>page.waitForTimeout(150);
 // Done is inactive: hidden until Show inactive.
 assert.deepEqual(await cards(),['Movers contact','Pack boxes','Ship crates']);
 await ev(()=>{$('showDone').checked=true;$('showDone').dispatchEvent(new Event('change'))});await settle();
 assert.deepEqual(await cards(),['Insure load','Movers contact','Pack boxes','Ship crates'],'Show inactive shows the done card');
 // A status filter: Done only.
 await ev(()=>{const cb=[...document.querySelectorAll('[data-status-filter]')].find(c=>c.dataset.statusFilter==='Done');cb.checked=true;cb.dispatchEvent(new Event('change'))});await settle();
 assert.deepEqual(await cards(),['Insure load']);
 await ev(()=>{const cb=[...document.querySelectorAll('[data-status-filter]')].find(c=>c.dataset.statusFilter==='Done');cb.checked=false;cb.dispatchEvent(new Event('change'))});await settle();
 assert.equal((await cards()).length,4);
 // Search dims the others; nothing leaves the board.
 await ev(()=>{$('search').value='pack';$('search').dispatchEvent(new Event('input'))});await settle();
 assert.equal((await cards()).length,4);
 assert.deepEqual(await dimmed(),['Insure load','Movers contact','Ship crates']);
 await ev(()=>{$('search').value='';$('search').dispatchEvent(new Event('input'))});await settle();
 assert.deepEqual(await dimmed(),[]);
 // Type filter: Notes only.
 await ev(()=>{for(const o of $('filterType').options)o.selected=o.value==='notes';$('filterType').dispatchEvent(new Event('change'))});await settle();
 assert.deepEqual(await cards(),['Movers contact']);
 // Editing the board with a filter on (a card moved by the board) keeps the hidden items and their link.
 await ev(()=>{const d=JSON.parse(JSON.stringify(BoardsHost.app.doc));const c=d.cards.find(x=>x.id===ids.n);c.values.title='Movers list';BoardsHost.app.replaceDoc?BoardsHost.app.replaceDoc(d):null});
 await settle();
 assert.equal(await ev(()=>itemById(db,ids.n).title),'Movers list','the edit reached the library');
 assert.deepEqual(await ev(()=>[itemById(db,ids.a)?.precedes,!!itemById(db,ids.b),!!itemById(db,ids.c)]),[[await ev(()=>ids.b)],true,true],'hidden cards and their link stay');
 await ev(()=>{for(const o of $('filterType').options)o.selected=false;$('filterType').dispatchEvent(new Event('change'))});await settle();
 assert.equal((await cards()).length,4,'clearing the filter brings them back');
 // Ready to start hides the Todo that waits for another.
 await ev(()=>{$('filterReady').checked=true;$('filterReady').dispatchEvent(new Event('change'))});await settle();
 assert.ok(!(await cards()).includes('Ship crates'),'a waiting Todo is hidden');
 assert.ok((await cards()).includes('Pack boxes'));
 assert.deepEqual(errors,[]);
 console.log('PASS The board follows YTNH’s filters (cards left off) and search (cards dimmed); hidden cards are kept');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
