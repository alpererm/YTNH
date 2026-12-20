// The editor's top row keeps its icons at the right edge, as the other views do, also with Limit editor width on
// and the side panel closed; the limit still narrows the text.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1900,height:860}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const n=createItem(db,'Note');n.title='Note';selected=n.id;render()});
 const rightmost=()=>page.evaluate(()=>Math.max(...[...document.querySelectorAll('button,summary')].map(e=>e.getBoundingClientRect()).filter(r=>r.width&&r.top>=0&&r.top<50).map(r=>Math.round(r.right))));
 const panelOpen=()=>page.evaluate(()=>!!document.querySelector('#sidebarTab-details')?.getBoundingClientRect().width);
 await page.evaluate(()=>focusAppArea(3));await page.waitForTimeout(100);
 const calendar=await rightmost();
 await page.evaluate(()=>{$('editor').classList.add('limit-editor-width');edit(selected);setView('editor')});await page.waitForTimeout(200);
 if(await panelOpen())await page.evaluate(()=>toggleEditorSidebar());
 await page.waitForTimeout(200);
 assert.equal(await panelOpen(),false,'side panel closed');
 assert.equal(await rightmost(),calendar,'the editor’s icons end where the calendar’s do');
 assert.ok(await page.evaluate(()=>$('richEditor').closest('.writingArea').getBoundingClientRect().width)<=900,'the text is still limited');
 assert.deepEqual(errors,[]);
 console.log('PASS The editor’s top row stays at the right edge with Limit editor width on');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
