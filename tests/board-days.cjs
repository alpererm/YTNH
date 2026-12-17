// Board: Scheduled · day and Due · day as columns or rows. Every day from the first card to one past the last
// (weekends only when shown or used), "Thu 17 Dec" headings, back-to-back days as one stretched card, and
// dragging moves a date by whole days (Scheduled and Due).
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 // Dates from a Monday three weeks ahead (so the board doesn't add rows back to today).
 const D=await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const x=new Date();x.setDate(x.getDate()+21);while(x.getDay()!==1)x.setDate(x.getDate()+1);
   const at=n=>{const d=new Date(x);d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
   const D={wed:at(2),thu:at(3),fri:at(4),mon:at(7),tue:at(8),wed2:at(9)};
   const p=createItem(db,'Note');p.title='Week plan';
   const mk=(t,f)=>{const y=createItem(db,'Todo',p.id);y.title=t;Object.assign(y,f);return y};
   window.ids={a:mk('Call vendor',{scheduledDates:[D.wed]}).id,b:mk('Two days',{scheduledDates:[D.mon,D.tue]}).id,c:mk('Due Friday',{dueDate:D.fri}).id,e:mk('Due Wednesday',{dueDate:D.wed}).id};
   selected=p.id;render();focusAppArea(5);
   return D;
 });
 const label=iso=>{const d=new Date(iso+'T12:00:00'),f=o=>d.toLocaleDateString('en-GB',o);return f({weekday:'short'})+' '+d.getDate()+' '+f({month:'short'})+(d.getFullYear()!==new Date().getFullYear()?' '+d.getFullYear():'')};
 await page.waitForSelector('[data-board-card]');
 const ev=f=>page.evaluate(f);
 assert.ok(await ev(()=>boardAxisList().some(a=>a[0]==='scheduled-day'&&a[1]==='Scheduled · day')));
 assert.ok(await ev(()=>boardAxisList().some(a=>a[0]==='due-day'&&a[1]==='Due · day')));
 assert.ok(await page.locator('.bvBar select option[value="scheduled-day"]').count()>0,'in the Columns and Rows lists');

 await ev(()=>setBoardAxes({x:'status',y:'scheduled-day'}));
 const rows=()=>page.locator('.bvHead.row').evaluateAll(es=>es.map(e=>e.querySelector('span').textContent));
 const r=await rows();
 // Wednesday to Tuesday and one day past the last card; the weekend is skipped (weekends hidden, nothing there).
 for(const d of [D.wed,D.thu,D.fri,D.mon,D.tue,D.wed2].map(label))assert.ok(r.includes(d),d+' in '+r.join(' | '));
 assert.ok(!r.some(x=>/^Sat|^Sun/.test(x)),'no empty weekend rows');
 assert.equal(await page.locator('[data-board-card]',{hasText:'Two days'}).count(),1,'back-to-back days are one card');
 assert.equal(await ev(()=>[...boardLastLayout.cards.values()].find(x=>x.card===ids.b).kind),'down');

 // Dragging moves a Scheduled date by days: Wednesday → Thursday.
 const card=t=>page.locator('[data-board-card]',{hasText:t}).first();
 const box=(x,y)=>page.locator(`[data-board-box="${x}\u0001${y}"]`);
 async function drag(from,to){
   const a=await from.boundingBox(),b=await to.boundingBox();
   await page.mouse.move(a.x+30,a.y+12);await page.mouse.down();
   await page.mouse.move(a.x+60,a.y+40,{steps:4});
   await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:8});
   await page.mouse.up();
 }
 await drag(card('Call vendor'),box('Todo',D.thu));
 assert.deepEqual(await ev(()=>itemById(db,ids.a).scheduledDates),[D.thu]);
 await ev(()=>undo());
 assert.deepEqual(await ev(()=>itemById(db,ids.a).scheduledDates),[D.wed]);

 // Due · day as columns: Due Friday moves to Thursday, and the Monday after is there to drop on.
 await ev(()=>setBoardAxes({x:'due-day',y:'none'}));
 const cols=await page.locator('.bvHead.col').evaluateAll(es=>es.map(e=>e.querySelector('span:not(.bvDot)').textContent));
 assert.ok(cols.includes(label(D.fri))&&cols.includes(label(D.mon)),cols.join(' | '));
 const yKey=await ev(()=>[...boardLastLayout.boxes.values()][0].key.split('\u0001')[1]);
 await drag(card('Due Friday'),box(D.thu,yKey));
 assert.equal(await ev(()=>itemById(db,ids.c).dueDate),D.thu);
 assert.deepEqual(errors,[]);
 console.log('PASS board days: Scheduled · day and Due · day axes, weekday headings, no empty weekends, stretched days, drag by days');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
