// !date inside an inline Todo sets its due date; typing after [[ searches every Todo; Down moves from the
// search field into the results however search was opened.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 const p=await browser.newPage({viewport:{width:1500,height:950},timezoneId:'Europe/Amsterdam'});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.clock.install({time:new Date('2026-11-30T12:00:00+01:00')});
 await p.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await p.evaluate(()=>{installDatabase(createEmptyDatabase());autosaveEnabled=false;
  const far=createItem(db,'Note');far.title='Elsewhere';const needle=createItem(db,'Todo',far.id);needle.title='Renew passport';window.needleId=needle.id;
  for(const t of ['Alpha one','Alpha two']){const i=createItem(db,'Todo');i.title=t}
  const note=createItem(db,'Note');note.title='Meeting';window.noteId=note.id;edit(note.id);focusBodyStart()});
 const end=()=>p.evaluate(()=>{const r=document.createRange();r.selectNodeContents($('richEditor').lastElementChild);r.collapse(false);$('richEditor').focus();getSelection().removeAllRanges();getSelection().addRange(r)});

 // {Pay invoice !tomorrow @friday} creates a Todo due tomorrow and scheduled on Friday.
 await end();await p.keyboard.type('Then {Pay invoice !tomorrow');
 assert.match(await p.locator('#dateSuggestions').textContent(),/Due · 01\/12\/2026/);
 await p.keyboard.press('Enter');await p.keyboard.type('@friday');await p.keyboard.press('Enter');await p.keyboard.type('}');
 const made=await p.evaluate(()=>{const i=db.items.at(-1);return [i.title,i.dueDate,i.scheduledDates]});
 assert.deepEqual(made,['Pay invoice','2026-12-01',['2026-12-04']]);
 // [[ points to an existing Todo (it was !<), and typing finds Todos anywhere in the library.
 await end();await p.keyboard.type(' [[');await p.locator('#caretPopover').waitFor();
 await p.keyboard.type('passport');
 assert.equal(await p.evaluate(()=>caretPopover.choices[0].item.id),await p.evaluate(()=>needleId));
 await p.keyboard.press('Enter');
 await p.waitForFunction(id=>[...document.querySelectorAll('#richEditor .mdref')].some(e=>e.dataset.refId===id&&e.querySelector('.todoLinkMarker')),await p.evaluate(()=>needleId));
 console.log('PASS !date in inline Todos and [[ to an existing Todo');

 // Down moves from the search field into the results: opened with / from the Outline,
 // and with Cmd/Ctrl+Shift+F from the editor.
 for(const how of ['slash','shortcut']){
  await p.evaluate(()=>{closeOutlineSearch(false);setView('outline');render()});
  if(how==='slash'){await p.evaluate(()=>focusOutlineItem(db.items[0].id));await p.keyboard.press('/')}
  else{await p.evaluate(id=>edit(id),await p.evaluate(()=>noteId));await p.locator('#richEditor').click();await p.clock.runFor(50);await p.keyboard.press(process.platform==='darwin'?'Meta+Shift+KeyF':'Control+Shift+KeyF')}
  await p.waitForFunction(()=>document.activeElement?.id==='search');
  await p.keyboard.type('alpha');await p.waitForTimeout(150);
  await p.keyboard.press('ArrowDown');
  assert.equal(await p.evaluate(()=>$('search').value),'alpha',how+': the search stays');
  assert.equal(await p.evaluate(()=>itemById(db,selected)?.title),'Alpha one',how+': first result selected');
  await p.keyboard.press('ArrowDown');
  assert.equal(await p.evaluate(()=>itemById(db,selected)?.title),'Alpha two',how+': Down moves to the next result');
  await p.keyboard.press('ArrowUp');
  assert.equal(await p.evaluate(()=>itemById(db,selected)?.title),'Alpha one',how+': Up moves back');
  assert.equal(await p.evaluate(()=>$('search').value),'alpha');
 }
 console.log('PASS Down from the search field into results');
 assert.deepEqual(errors,[]);
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
