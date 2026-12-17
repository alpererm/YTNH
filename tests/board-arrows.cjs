// Board view, step 4: arrows between cards ("comes before" links kept on the items), stretching a card over
// several boxes by its edge, and cards keeping the spot they were dropped on inside a box. All with Undo.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const shot=name=>process.env.SHOT_DIR?process.env.SHOT_DIR+'/'+name:require('node:os').tmpdir()+'/'+name;
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:2000,height:1200}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const p=createItem(db,'Note');p.title='Boiler replacement';
   const mk=(t,f)=>{const x=createItem(db,'Todo',p.id);x.title=t;Object.assign(x,f);return x};
   window.ids={p:p.id,
     a:mk('Install valves',{scheduledDates:['2026-12-17']}).id,     // Thu, week 51
     b:mk('Pressure test',{scheduledDates:['2026-12-23']}).id,      // week 52
     c:mk('Commission boiler',{scheduledDates:['2026-12-30']}).id,  // week 53
     r:mk('Weekly check',{scheduledDates:['2026-12-16'],recurrence:{frequency:'weekly',interval:1,startDate:'2026-12-16',weekDays:[3]}}).id};
   selected=p.id;render();
 });
 const ev=(f,arg)=>page.evaluate(f,arg);
 const get=(k,f)=>ev(([k,f])=>{const v=itemById(db,ids[k])[f];return v===undefined?null:v},[k,f]);
 const card=name=>page.locator('[data-board-card]',{hasText:name}).first();
 const box=(x,y)=>page.locator(`[data-board-box="${x}\u0001${y}"]`);
 const center=async l=>{const b=await l.boundingBox();return [b.x+b.width/2,b.y+b.height/2]};
 async function dragPoints(from,to){
   await page.mouse.move(...from);await page.mouse.down();
   await page.mouse.move(from[0]+15,from[1]+15,{steps:3});
   await page.mouse.move(...to,{steps:8});
   await page.mouse.up();
 }
 // A handle shows when the card is hovered.
 const handle=async(name,sel)=>{await card(name).hover();return center(card(name).locator(sel))};
 const link=async(a,b)=>dragPoints(await handle(a,'[data-board-link]'),await center(card(b)));
 const undo=()=>ev(()=>{undo()});
 await page.click('#boardMode');
 await page.waitForSelector('[data-board-card]');

 // ---- Arrows ----
 await link('Install valves','Pressure test');
 assert.deepEqual(await get('a','precedes'),[await ev(()=>ids.b)]);
 assert.equal(await page.locator('.bvArrow').count(),1);
 assert.equal(await page.locator('.bvArrow').getAttribute('aria-label'),'Install valves comes before Pressure test');
 await undo();
 assert.equal(await get('a','precedes'),null,'one Undo removes the arrow');
 assert.equal(await page.locator('.bvArrow').count(),0);
 await link('Install valves','Pressure test');
 await link('Pressure test','Commission boiler');
 assert.equal(await page.locator('.bvArrow').count(),2);
 // The same arrow twice says so; one the other way round replaces it.
 await link('Install valves','Pressure test');
 assert.match(await page.locator('#toast').innerText(),/already there/);
 await link('Pressure test','Install valves');
 assert.equal(await get('a','precedes'),null);
 assert.deepEqual(await get('b','precedes'),await ev(()=>[ids.c,ids.a]));
 // Right-click an arrow: Reverse; click and Delete removes it.
 const arrowTo=async(from,to)=>page.locator(`[data-arrow="${await ev(([a,b])=>ids[a]+'\u0001'+ids[b],[from,to])}"]`);
 const hit=async l=>{const p=await l.locator('.bvArrowHit').evaluate(path=>{const n=path.getTotalLength(),pt=path.getPointAtLength(n/2),m=path.getScreenCTM();return [pt.x*m.a+m.e,pt.y*m.d+m.f]});return p};
 await page.mouse.click(...await hit(await arrowTo('b','a')),{button:'right'});
 await page.locator('.planMenu button',{hasText:'Reverse arrow'}).click();
 assert.deepEqual(await get('a','precedes'),[await ev(()=>ids.b)]);
 await page.mouse.click(...await hit(await arrowTo('b','c')));
 assert.equal(await (await arrowTo('b','c')).getAttribute('class'),'bvArrow selected');
 await page.keyboard.press('Delete');
 assert.equal(await get('b','precedes'),null);
 assert.equal(await page.locator('.bvArrow').count(),1);
 // Arrows can be hidden in the view (and come back).
 await page.click('.bvShow summary');
 await page.locator('[data-board-arrows]').uncheck();
 assert.equal(await page.locator('.bvArrow').count(),0);
 await page.locator('[data-board-arrows]').check();
 assert.equal(await page.locator('.bvArrow').count(),1);
 await page.keyboard.press('Escape');

 // ---- Stretching Scheduled over weeks: a date in each week it covers, same weekday ----
 await dragPoints(await handle('Install valves','.bvEdge.b'),await center(box('Todo','2026-W53')));
 assert.deepEqual(await get('a','scheduledDates'),['2026-12-17','2026-12-24','2026-12-31']);
 const cb=await card('Install valves').boundingBox(),w51=await box('Todo','2026-W51').boundingBox(),w53=await box('Todo','2026-W53').boundingBox();
 assert.ok(cb.y<w51.y+w51.height&&cb.y+cb.height>w53.y,'the card reaches from week 51 into week 53');
 assert.equal(await page.locator('[data-board-card]',{hasText:'Install valves'}).count(),1,'one stretched card, not three');
 assert.match(await card('Install valves').innerText(),/Sched 17\/12\/2026 → 31\/12\/2026/);
 await page.screenshot({path:shot('board-arrows.png')});
 // Shrinking drops the weeks it leaves; one Undo step each.
 await dragPoints(await handle('Install valves','.bvEdge.b'),await center(box('Todo','2026-W52')));
 assert.deepEqual(await get('a','scheduledDates'),['2026-12-17','2026-12-24']);
 await undo();
 assert.deepEqual(await get('a','scheduledDates'),['2026-12-17','2026-12-24','2026-12-31']);
 await undo();
 assert.deepEqual(await get('a','scheduledDates'),['2026-12-17']);
 await ev(()=>redo());
 // Moving a stretched card moves all its weeks together.
 await dragPoints([...(await card('Install valves').boundingBox().then(b=>[b.x+40,b.y+14]))],await center(box('Waiting for','2026-W52')));
 assert.deepEqual(await get('a','scheduledDates'),['2026-12-24','2026-12-31','2027-01-07']);
 assert.equal(await get('a','status'),'Waiting for');
 // A repeating Todo can't be stretched; it says why.
 await dragPoints(await handle('Weekly check','.bvEdge.b'),await center(box('Todo','2026-W52')));
 assert.match(await page.locator('#toast').innerText(),/repeating Todo/);
 assert.deepEqual(await get('r','scheduledDates'),['2026-12-16']);
 // Status can't be stretched: no side edges with Status as columns.
 assert.equal(await card('Pressure test').locator('.bvEdge.l,.bvEdge.r').count(),0);

 // ---- Spots in a box: a card keeps where it was dropped; onto another card they swap ----
 await page.selectOption('[data-board-axis="y"]','none');
 const pos=async n=>{const b=await card(n).boundingBox();return [Math.round(b.x),Math.round(b.y)]};
 const before={b:await pos('Pressure test'),c:await pos('Commission boiler')};
 await dragPoints(await card('Commission boiler').boundingBox().then(b=>[b.x+40,b.y+14]),await card('Pressure test').boundingBox().then(b=>[b.x+40,b.y+14]));
 assert.deepEqual(await pos('Commission boiler'),before.b,'swapped into the other card’s spot');
 assert.deepEqual(await pos('Pressure test'),before.c);
 assert.ok(await ev(()=>{const v=itemById(db,ids.p).boardViews;return Object.keys(v.list.find(x=>x.id===v.active).positions||{}).length===1}),'kept in the view, for these axes');
 await undo();
 assert.deepEqual(await pos('Commission boiler'),before.c);
 // A free spot further down the box.
 const tb=await box('Todo','*').boundingBox();
 await dragPoints(await card('Commission boiler').boundingBox().then(b=>[b.x+40,b.y+14]),[tb.x+60,tb.y+tb.height-30]);
 const moved=await pos('Commission boiler');
 assert.ok(moved[1]>before.c[1],'lower in the box');
 // The spot belongs to these axes: Scheduled rows lay the box out afresh, and coming back keeps it.
 await page.selectOption('[data-board-axis="y"]','scheduled-week');
 await page.selectOption('[data-board-axis="y"]','none');
 assert.deepEqual(await pos('Commission boiler'),moved);

 // ---- A date field stretched over weeks becomes a range ----
 await ev(()=>{db.boardFields=[{id:'s',name:'Start',type:'date'}];const a=itemById(db,ids.a);a.boardValues={s:'2026-12-17'};render()});
 await page.selectOption('[data-board-axis="y"]','f:s:week');
 await dragPoints(await handle('Install valves','.bvEdge.b'),await center(box('Waiting for','2026-W52')));
 assert.deepEqual(await get('a','boardValues'),{s:{from:'2026-12-17',to:'2026-12-27'}});
 // and moves as a whole.
 await dragPoints(await card('Install valves').boundingBox().then(b=>[b.x+40,b.y+14]),await center(box('Waiting for','2026-W52')));
 assert.deepEqual(await get('a','boardValues'),{s:{from:'2026-12-24',to:'2027-01-03'}});

 // ---- The editor's Properties list the arrows; ✕ removes one ----
 await card('Pressure test').dblclick();
 await page.waitForSelector('#boardFieldsBox .bvArrowList');
 assert.equal(await page.locator('#boardFieldsBox .bvArrowRow').innerText().then(t=>t.replace(/\s+/g,' ').trim()),'Waits for Install valves ✕');
 assert.equal(await page.locator(`#boardFieldsBox input[data-part="to"]`).count(),1,'a date field has an end date');
 await page.locator('#boardFieldsBox .bvArrowRemove').click();
 assert.equal(await get('a','precedes'),null);
 assert.equal(await page.locator('#boardFieldsBox .bvArrowRow').count(),0,'no order left; a Todo keeps + Comes after… / before…');
 // The range in the editor: a start and an end.
 await page.keyboard.press('Escape');
 await ev(()=>{openSelectedInFullEditor(ids.a)});
 await page.waitForSelector('#boardFieldsBox [data-part="to"]');
 assert.equal(await page.locator('#boardFieldsBox [data-part="to"]').inputValue(),'2027-01-03');
 await page.locator('#boardFieldsBox [data-part="to"]').fill('');await page.locator('#boardFieldsBox [data-part="to"]').dispatchEvent('change');
 assert.deepEqual(await get('a','boardValues'),{s:'2026-12-24'},'without an end it is one date again');

 // Kept through saving and opening.
 assert.ok(await ev(()=>{const copy=migrateDatabase(JSON.parse(JSON.stringify(db)));validateDatabase(copy);return copy.items.find(i=>i.id===ids.p).boardViews.list[0].positions!==undefined}));
 assert.deepEqual(errors,[]);
 console.log('board arrows checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
