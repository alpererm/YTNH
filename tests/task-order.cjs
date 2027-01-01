// Task order (mockup C): a Todo can wait for other Todos ("comes before" links, the same as Board arrows).
// Order column chips (← before / ← 2 before with a menu, Ready to start, → next, ⚠ on clashing dates), a dashed marker, the Ready to start
// filter, What comes before this / What comes after this / Remove order in the item menu and Properties, Mod+Alt+A, loops refused,
// a warning when a waiting Todo is marked done, Undo, and the same link drawn as a Board arrow.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:860}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.clock.setFixedTime(new Date('2026-12-10T09:00:00')); // before every date in the fixture: nothing is late
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const M=await page.evaluate(()=>IS_MAC)?'Meta':'Control';
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const p=createItem(db,'Note');p.title='Boiler replacement';
   const mk=(t,f)=>{const x=createItem(db,'Todo',p.id);x.title=t;Object.assign(x,f);return x};
   const a=mk('Order valves',{status:'Done',scheduledDates:['2026-12-14']});
   const b=mk('Install valves',{scheduledDates:['2026-12-18']});
   const c=mk('Pressure test',{scheduledDates:['2026-12-22']});
   const d=mk('Commission boiler',{scheduledDates:['2026-12-21']});
   const n=mk('Write report',{});
   a.precedes=[b.id];b.precedes=[c.id];
   window.ids={p:p.id,a:a.id,b:b.id,c:c.id,d:d.id,n:n.id};selected=null;render();
 });
 const ev=f=>page.evaluate(f);
 const row=t=>page.locator('#tree .row',{has:page.locator('.title',{hasText:new RegExp('^'+t+'$')})}).first();
 // The chips are the Order column's (Outline rows show ⧗ / ⚠ / →N signs, tests/calm-rows.cjs): read from its markup.
 await page.evaluate(require('node:fs').readFileSync(require('node:path').join(__dirname,'fixtures/order-chips.js'),'utf8'));
 const chipEls=t=>page.evaluate(t=>{const it=db.items.find(i=>i.title===t&&!i.archived),d=document.createElement('div');d.innerHTML=it?orderOutlineChips(it):'';return [...d.querySelectorAll('.orderChip')].map(c=>({text:c.textContent.replace(/\s+/g,' ').trim(),cls:c.className,tip:c.dataset.tip||''}))},t);
 const chips=async t=>(await chipEls(t)).map(c=>c.text);
 const toast=()=>page.locator('#toast, .toast').last().innerText().catch(()=>'');

 // Chips: Install valves is ready (Order valves is done) and comes before Pressure test, which waits.
 assert.deepEqual(await chips('Install valves'),['→ Pressure test']);
 assert.deepEqual(await chips('Pressure test'),['← Install valves']);
 assert.equal((await chipEls('Pressure test')).filter(c=>/orderWaits/.test(c.cls)).length,1,'still waiting: dashed');
 assert.equal((await chipEls('Pressure test'))[0].tip,'Install valves','one item: the tooltip is its full title');
 assert.equal(await row('Pressure test').locator('.itemMarker[data-marker-waits]').count(),1,'a waiting Task has a dashed marker');
 assert.equal(await row('Install valves').locator('.itemMarker[data-marker-waits]').count(),0);
 assert.match(await row('Pressure test').locator('.itemMarker').getAttribute('aria-label'),/waits for Install valves/);
 assert.deepEqual(await chips('Write report'),[]);

 // Clicking a sign lists what it waits for, also when it is one Todo; choosing one selects it.
 await row('Pressure test').locator('.orderSign').click();
 assert.deepEqual(await page.locator('.orderMenu [data-order-pick]').allInnerTexts(),['Install valves']);
 await page.locator('.orderMenu [data-order-pick]').click();
 assert.equal(await ev(()=>selected),await ev(()=>ids.b));

 // What comes before this from the item menu: Commission boiler waits for Pressure test; its date (21 Dec) comes
 // before Pressure test (22 Dec), so the chip is red with ⚠.
 await row('Commission boiler').click({button:'right'});
 await page.locator('.planMenu [role=menuitem]',{hasText:'What comes before this'}).click();
 await page.locator('#refSearch').fill('Pressure test');await page.keyboard.press('Enter');
 assert.deepEqual(await ev(()=>itemById(db,ids.c).precedes),[await ev(()=>ids.d)]);
 assert.deepEqual(await chips('Commission boiler'),['⚠ ← Pressure test']);
 assert.equal((await chipEls('Commission boiler')).filter(c=>/orderClash/.test(c.cls)).length,1);
 assert.equal(await row('Commission boiler').locator('.orderSign.orderClash').innerText(),'⚠','the row shows a red ⚠');
 assert.deepEqual(await chips('Pressure test'),['← Install valves','→ Commission boiler']);

 // A loop is refused: Install valves can't come after Commission boiler.
 await ev(()=>chooseOrder(ids.b,true));
 await page.locator('#refSearch').fill('Commission boiler');await page.keyboard.press('Enter');
 assert.match(await toast(),/would make a loop/);
 assert.deepEqual(await ev(()=>itemById(db,ids.d).precedes||[]),[]);
 if(await page.locator('#modalbg.open').count())await page.keyboard.press('Escape');

 // Ready to start (Filters): hides the Todos that still wait; its chip clears it.
 await ev(()=>{$('filterReady').checked=true;$('filterReady').dispatchEvent(new Event('change'))});
 const titles=()=>page.locator('#tree .row .title').allInnerTexts();
 assert.deepEqual(await titles(),['Boiler replacement','Install valves','Write report']);
 assert.ok((await page.locator('#activeFilterChips').innerText()).includes('Ready to start'));
 await page.locator('#activeFilterChips button[data-remove-filter="ready"]').click();
 assert.equal((await titles()).length,5);

 // Marking a waiting Todo done is allowed, with a warning.
 await ev(()=>applyTodoStatus(itemById(db,ids.d),'Done'));
 await page.waitForTimeout(50);
 assert.match(await toast(),/waited for “Pressure test”/);
 await ev(()=>undo());
 assert.equal(await ev(()=>itemById(db,ids.d).status),'Todo');

 // Properties: Before this / After this, ✕ removes one link (Undo brings it back), + What comes after this.
 await ev(()=>{selected=ids.c;edit(ids.c)});
 const order=()=>page.locator('#boardFieldsBox .orderList .bvArrowRow').evaluateAll(rs=>rs.map(r=>r.dataset.orderWord+': '+r.querySelector('.bvArrowItem>span:last-child').textContent));
 assert.deepEqual(await order(),['Before this: Install valves','After this: Commission boiler']);
 await page.locator('#boardFieldsBox .bvArrowRow',{hasText:'Commission boiler'}).locator('.bvArrowRemove').click();
 assert.deepEqual(await order(),['Before this: Install valves']);
 assert.deepEqual(await chips('Commission boiler'),[]);
 await ev(()=>undo());
 assert.deepEqual(await chips('Commission boiler'),['⚠ ← Pressure test']);
 await ev(()=>{selected=ids.n;edit(ids.n)});
 // Nothing set: one + Order link with both choices.
 await page.locator('#boardFieldsBox [data-order-new]').click();await page.getByRole('menuitem',{name:'What comes after this'}).click();
 await page.locator('#refSearch').fill('Commission boiler');await page.keyboard.press('Enter');
 assert.deepEqual(await chips('Write report'),['→ Commission boiler']);
 assert.deepEqual(await chips('Commission boiler'),['⚠ ← 2 before']);
 // Several: a click opens a menu of them (hovering shows the full title); picking one selects it.
 await ev(()=>{setView('outline');focusOutlineItem(ids.d)});
 await row('Commission boiler').locator('.orderSign.orderBefore').click();
 assert.deepEqual(await page.locator('.orderMenu [data-order-pick]').allInnerTexts(),['Pressure test','Write report']);
 await page.locator('.orderMenu [data-order-pick]').first().hover();
 await page.waitForFunction(()=>!formatTooltip.classList.contains('hidden'));
 assert.equal(await ev(()=>formatTooltip.textContent),'Pressure test · not done yet');
 await page.locator('.orderMenu [data-order-pick]',{hasText:'Write report'}).click();
 assert.equal(await ev(()=>selected),await ev(()=>ids.n));
 assert.equal(await page.locator('.orderMenu').count(),0);
 // → 2 next works the same way, from the keyboard too.
 await ev(()=>{itemById(db,ids.n).precedes.push(ids.c);render()});
 await row('Write report').locator('.orderSign.orderNext').click();
 assert.deepEqual(await page.locator('.orderMenu [data-order-pick]').allInnerTexts(),['Commission boiler','Pressure test']);
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 assert.equal(await ev(()=>selected),await ev(()=>ids.c));
 await ev(()=>{itemById(db,ids.n).precedes=[ids.d];render()});

 // Mod+Alt+A on the selected item opens What comes before this.
 await ev(()=>{selectAndReveal(ids.n);setView('outline');focusOutlineItem(ids.n)});
 await page.keyboard.press(M+'+Alt+KeyA');
 assert.equal(await page.locator('#modalTitle').innerText(),'What comes before this');
 await page.keyboard.press('Escape');

 // Remove order ▸ in the item menu.
 await row('Write report').click({button:'right'});
 await page.locator('.planMenu [role=menuitem]',{hasText:'Remove order'}).click();
 await page.locator('.planSubmenu [role=menuitem]',{hasText:'After this: “Commission boiler”'}).click();
 assert.deepEqual(await chips('Write report'),[]);

 // On the Board the same links are arrows.
 // Show inactive: Order valves is done, and the board follows YTNH's filters.
 await ev(()=>{$('filterReady').checked=false;$('showDone').checked=true;$('showDone').dispatchEvent(new Event('change'))});
 await ev(()=>{selected=ids.p;render();focusAppArea(5)});await page.waitForSelector('#calendarBody .bx-root .card');
 assert.equal(await page.locator('#calendarBody .bx-root g.arrow[data-arrow]').count(),3,'Order valves → Install valves → Pressure test → Commission boiler');
 assert.deepEqual(errors,[]);
 console.log('PASS task order: chips, dashed marker, clash ⚠, Ready to start filter, Comes after/before (menu, Properties, Mod+Alt+A), loops refused, done warning, Undo, Board arrows');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
