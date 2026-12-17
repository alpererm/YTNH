// Board: text on arrows (double-click, right-click Add text…, Enter on a selected arrow), dragging an arrow's end
// to another card (its text goes along; one Undo step), clicking a card's done marker (the board redraws: struck
// through, in Done), no colour bar on cards, and the Focus button shaped like the editor's.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const p=createItem(db,'Note');p.title='Boiler';
   const mk=t=>{const x=createItem(db,'Todo',p.id);x.title=t;return x};
   const a=mk('Install valves'),b=mk('Pressure test'),c=mk('Commission');
   a.precedes=[b.id];
   window.ids={a:a.id,b:b.id,c:c.id};selected=p.id;render();focusAppArea(5);
   setBoardAxes({x:'status',y:'none'});changeActiveView(v=>{v.arrows=true});
 });
 await page.waitForSelector('[data-arrow]',{state:'attached'});await page.waitForTimeout(300);
 const ev=f=>page.evaluate(f);
 const key=await ev(()=>ids.a+BOARD_SEP+ids.b);
 const arrow=()=>page.locator(`[data-arrow="${key}"]`);
 const hitPoint=async k=>page.evaluate(k=>{const p=document.querySelector(`[data-arrow="${k}"] .bvArrowHit`),l=p.getTotalLength(),pt=p.getPointAtLength(l/2),m=p.getScreenCTM();return [pt.x*m.a+m.e,pt.y*m.d+m.f]},k);

 // Double-click the arrow: type text, Save; it is drawn on the arrow and kept on the earlier item.
 const [mx,my]=await hitPoint(key);
 await page.mouse.dblclick(mx,my);
 await page.waitForSelector('#boardNameInput');
 await page.fill('#boardNameInput','after drying');await page.keyboard.press('Enter');
 assert.equal(await ev(()=>itemById(db,ids.a).arrowLabels?.[ids.b]),'after drying');
 assert.equal(await page.locator('.bvArrowText').textContent(),'after drying');
 // Right-click → Edit text…; clearing it removes it.
 await page.mouse.click(mx,my,{button:'right'});
 await page.getByText('Edit text…').click();
 await page.fill('#boardNameInput','');await page.keyboard.press('Enter');
 assert.equal(await ev(()=>itemById(db,ids.a).arrowLabels??null),null);
 await ev(()=>undo());
 assert.equal(await ev(()=>itemById(db,ids.a).arrowLabels?.[ids.b]),'after drying','Undo brings the text back');

 // Select the arrow: its end handles show. Drag the head onto Commission.
 await page.mouse.click(mx,my);
 const end=arrow().locator('[data-arrow-end="to"]');
 assert.ok(await end.isVisible(),'handles on the selected arrow');
 const eb=await end.boundingBox(),cb=await page.locator('[data-board-card]',{hasText:'Commission'}).boundingBox();
 await page.mouse.move(eb.x+eb.width/2,eb.y+eb.height/2);await page.mouse.down();
 await page.mouse.move(eb.x+30,eb.y+30,{steps:3});await page.mouse.move(cb.x+cb.width/2,cb.y+cb.height/2,{steps:8});await page.mouse.up();
 assert.deepEqual(await ev(()=>itemById(db,ids.a).precedes),[await ev(()=>ids.c)]);
 assert.equal(await ev(()=>itemById(db,ids.a).arrowLabels?.[ids.c]),'after drying','the text moved with it');
 await ev(()=>undo());
 assert.deepEqual(await ev(()=>itemById(db,ids.a).precedes),[await ev(()=>ids.b)],'one Undo step');

 // Drag the tail from Install valves onto Commission: Commission comes before Pressure test.
 await page.waitForSelector(`[data-arrow="${key}"]`,{state:'attached'});
 const [nx,ny]=await hitPoint(key);await page.mouse.click(nx,ny);
 const tail=await arrow().locator('[data-arrow-end="from"]').boundingBox(),cb2=await page.locator('[data-board-card]',{hasText:'Commission'}).boundingBox();
 await page.mouse.move(tail.x+tail.width/2,tail.y+tail.height/2);await page.mouse.down();
 await page.mouse.move(tail.x+30,tail.y+30,{steps:3});await page.mouse.move(cb2.x+cb2.width/2,cb2.y+cb2.height/2,{steps:8});await page.mouse.up();
 assert.equal(await ev(()=>itemById(db,ids.a).precedes??null),null);
 assert.deepEqual(await ev(()=>itemById(db,ids.c).precedes),[await ev(()=>ids.b)]);
 await ev(()=>undo());

 // The done marker on a card: Done at once (struck through, in the Done column); again: back to Todo.
 const marker=()=>page.locator('[data-board-card]',{hasText:'Commission'}).locator('.itemMarker').first();
 await marker().click();
 assert.equal(await ev(()=>itemById(db,ids.c).status),'Done');
 const c=page.locator('[data-board-card]',{hasText:'Commission'});
 assert.match(await c.getAttribute('class'),/\bdone\b/);
 assert.match(await c.getAttribute('data-box'),/^Done\u0001/);
 assert.equal(await c.locator('.bvTitle>span:last-child').evaluate(e=>getComputedStyle(e).textDecorationLine),'line-through');
 await page.waitForTimeout(2300); // past the Outline's completion pause: the card stays
 assert.equal(await c.count(),1);assert.equal(await c.locator('.itemMarker').evaluate(e=>getComputedStyle(e).opacity),'1');
 await marker().click();
 assert.equal(await ev(()=>itemById(db,ids.c).status),'Todo');

 // No colour bar on the left of a card; the Focus button is round like the editor's.
 const card=page.locator('[data-board-card]').first();
 assert.equal(await card.evaluate(e=>getComputedStyle(e).borderLeftWidth),await card.evaluate(e=>getComputedStyle(e).borderRightWidth));
 assert.equal(await page.locator('[data-board-full]').evaluate(e=>getComputedStyle(e).borderRadius),'50%');
 assert.deepEqual(errors,[]);
 console.log('PASS board arrow edit: arrow text, moving an arrow end (with its text, one Undo), done marker redraws the board, no colour bar, round Focus button');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
