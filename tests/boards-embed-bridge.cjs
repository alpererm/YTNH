// The Boards interface inside YTNH working on the library: what you do on the board (delete a card, rename it,
// move it to the next column, draw an arrow) lands in the items at once, each as one Undo step.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
  autosaveEnabled=false;installDatabase(createEmptyDatabase());
  const p=createItem(db,'Note');p.title='Project';
  const mk=(t,f)=>{const x=createItem(db,'Todo',p.id);x.title=t;Object.assign(x,f);return x};
  const a=mk('Order valves',{scheduledDates:['2026-12-21']}),b=mk('Install valves',{scheduledDates:['2026-12-21']}),c=mk('Old idea',{scheduledDates:['2026-12-21']});
  window.ids={p:p.id,a:a.id,b:b.id,c:c.id};render();
  const box=document.createElement('div');Object.assign(box.style,{position:'fixed',inset:'40px',zIndex:50});document.body.append(box);
  let prev=BoardsBridge.build(p.id);
  BoardsHost.mount(box,{load:()=>({doc:prev,name:'Project'}),save:()=>{},changed:d=>{BoardsBridge.apply(prev,d);prev=JSON.parse(JSON.stringify(d))}});
  BoardsHost.setActive(true);
 });
 await page.waitForFunction(()=>BoardsHost.root.querySelectorAll('.card').length===3);
 const card=t=>page.locator('.bx-root .card',{hasText:t});
 const undos=()=>page.evaluate(()=>undoStack.length);
 // Delete: the item goes to Recently deleted.
 let u=await undos();
 await card('Old idea').click();await page.keyboard.press('Delete');
 await page.waitForFunction(()=>itemById(db,ids.c)?.archived===true);
 assert.equal(await undos(),u+1,'one Undo step');
 // F2 renames in place.
 await card('Order valves').click();await page.keyboard.press('F2');
 await page.keyboard.press(process.platform==='darwin'?'Meta+a':'Control+a');await page.keyboard.type('Order the valves');await page.keyboard.press('Enter');
 await page.waitForFunction(()=>itemById(db,ids.a).title==='Order the valves');
 // Alt+→ moves it to the next column (Status: Todo → the next status).
 await card('Order the valves').click();await page.keyboard.press('Alt+ArrowRight');
 await page.waitForFunction(()=>itemById(db,ids.a).status!=='Todo');
 const status=await page.evaluate(()=>itemById(db,ids.a).status);
 // An arrow from a card's dot to another card is a "comes before" link.
 await card('Order the valves').hover();
 const dot=page.locator('.bx-root .card',{hasText:'Order the valves'}).locator('.connector').first();
 const target=await card('Install valves').boundingBox(),from=await dot.boundingBox();
 await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();
 await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:8});await page.mouse.up();
 await page.waitForFunction(()=>(itemById(db,ids.a).precedes||[]).includes(ids.b));
 // YTNH's Undo takes the arrow back.
 await page.evaluate(()=>undo());
 assert.equal(await page.evaluate(()=>(itemById(db,ids.a).precedes||[]).includes(ids.b)),false);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
