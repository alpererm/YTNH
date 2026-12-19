// The editor's side panel opens as it was last left in the editor: closed stays closed when the editor is opened
// again (from Calendar, another item, or after a restart), and open stays open.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const url=require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href;
 await page.goto(url);await page.evaluate(()=>localStorage.removeItem('ytnh-editor-panel-open'));
 const setup=()=>page.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const a=createItem(db,'Note');a.title='One';const b=createItem(db,'Note');b.title='Two';window.ids={a:a.id,b:b.id};selected=a.id;render()});
 const open=()=>page.evaluate(()=>sidebarIsVisible());
 await setup();
 await page.evaluate(()=>focusAppArea(2));
 assert.equal(await open(),true,'open the first time');
 await page.click('#sidebarToggle');
 assert.equal(await open(),false);
 // Calendar and back, and another item: still closed.
 await page.evaluate(()=>focusAppArea(3));await page.evaluate(()=>focusAppArea(2));
 assert.equal(await open(),false,'closed after Calendar');
 await page.evaluate(()=>{showCalendar();openSelectedInFullEditor(ids.b)});
 assert.equal(await open(),false,'closed for another item');
 // After a restart too.
 await page.reload();await setup();await page.evaluate(()=>focusAppArea(2));
 assert.equal(await open(),false,'closed after a restart');
 // Opening it (the button or a tab) is remembered as well.
 await page.click('#sidebarToggle');
 await page.evaluate(()=>focusAppArea(3));await page.evaluate(()=>focusAppArea(2));
 assert.equal(await open(),true,'open again');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
