// Outline: clicking the marker of a Todo that isn't selected marks it done (and back) without selecting it,
// opening it in the editor, revealing it in the calendar or scrolling the Outline. The selected Todo's own marker
// still works like Space.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:800}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const n=createItem(db,'Note');n.title='Plan';n.content='Notes about the plan.';
   const d=new Date();d.setDate(d.getDate()+40);const far=d.toISOString().slice(0,10);
   const a=createItem(db,'Todo',n.id);a.title='Order pumps';a.scheduledDates=[far];
   const b=createItem(db,'Todo',n.id);b.title='Call installer';
   window.ids={n:n.id,a:a.id,b:b.id,far};selected=n.id;render();edit(n.id);
 });
 const ev=f=>page.evaluate(f);
 const marker=id=>page.locator(`#tree .row[data-id="${id}"] .itemMarker`).first();
 const ids=await ev(()=>ids);
 const before=await ev(()=>({cal:calendarCursorDate,top:$('calendarBody').scrollTop}));
 // Done items are hidden here (the default): the row fades out after the pause; the selection stays on the note.
 await marker(ids.a).click();
 assert.equal(await ev(()=>itemById(db,ids.a).status),'Done');
 assert.equal(await ev(()=>selected),ids.n,'still the note');
 assert.ok(await ev(()=>editorIsOpen()&&editorDisplayedId===ids.n),'the editor still shows the note');
 assert.equal(await ev(()=>calendarCursorDate),before.cal,'the calendar didn’t move to its date');
 await page.waitForTimeout(2600);
 assert.equal(await ev(()=>selected),ids.n,'still the note after the pause');
 assert.ok(await ev(()=>editorDisplayedId===ids.n));
 // Done items shown: a click toggles back to Todo, still without selecting it.
 await ev(()=>{undo()});
 await marker(ids.b).click();
 assert.equal(await ev(()=>itemById(db,ids.b).status),'Done');
 assert.equal(await ev(()=>selected),ids.n);
 await ev(()=>{undo()});
 // The selected Todo's own marker: as Space (it stays selected and shown).
 await ev(()=>{selected=ids.b;render();edit(ids.b)});
 await marker(ids.b).click();
 assert.equal(await ev(()=>itemById(db,ids.b).status),'Done');
 assert.deepEqual(errors,[]);
 console.log('PASS outline done click: another Todo’s marker marks it done without selecting, opening or revealing it');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
