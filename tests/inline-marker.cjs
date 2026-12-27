// Outline marker for Todos written inside a note: which rows get it, the badge on the Todo's circle, the Settings switch,
// and the jump to the Todo in the editor by click and Alt+I (with flash, cycling and no stale saves).
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
const p=await browser.newPage({viewport:{width:1400,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
await p.evaluate(()=>localStorage.removeItem('ytnh-inline-marker'));
await p.evaluate(()=>{
  installDatabase(createEmptyDatabase());
  const project=createItem(db,'Note');project.title='Project X';
  const meeting=createItem(db,'Note');meeting.title='Weekly meeting';
  const todo=createItem(db,'Todo',project.id);todo.title='Call supplier';
  const plain=createItem(db,'Todo',project.id);plain.title='Plain Task';
  // Enough text around the occurrence that showing it has to scroll.
  const filler=Array.from({length:60},(_,i)=>'Paragraph '+(i+1)+'.').join('\n\n');
  meeting.content=filler+'\n\nWe agreed to '+inlineTodoMarkup(todo.id,uuid(),'call the supplier')+' soon.\n\n'+filler;
  const second=createItem(db,'Note');second.title='Notes 2';second.content='Also: '+inlineTodoMarkup(todo.id,uuid(),'Call supplier')+'.';
  Object.assign(window,{T:todo.id,P:plain.id,M:meeting.id,S:second.id});renderTree();
});
const marker=p.locator('#tree .inlineTodoIndicator');
const snapshot=()=>p.evaluate(()=>JSON.stringify(db.items.map(i=>[i.id,i.title,i.content])));

// Only the Todo that is written inside a note gets the marker; its label names the notes and the shortcut.
assert.equal(await marker.count(),1);
assert.equal(await marker.getAttribute('data-inline-host-todo'),await p.evaluate(()=>T));
assert.match(await marker.getAttribute('aria-label'),/^Written in Weekly meeting, Notes 2 · Show it in the editor \(/);
// It is a badge on the top-right of the Todo's circle: no column of its own, and the row is laid out as without it.
const geo=await p.evaluate(()=>{const m=document.querySelector('#tree .inlineTodoIndicator'),row=m.closest('.row'),b=m.getBoundingClientRect(),c=row.querySelector(':scope>.itemMarker').getBoundingClientRect(),t=row.querySelector('.outlineText').getBoundingClientRect(),plain=[...document.querySelectorAll('#tree .row')].find(r=>r!==row&&r.dataset.indent===row.dataset.indent&&r.querySelector(':scope>.itemMarker')&&!r.querySelector('.inlineTodoIndicator'));
 return {parent:m.parentElement===row,afterMarker:m.previousElementSibling?.classList.contains('itemMarker'),onCircle:b.left<c.right&&b.right>c.left+c.width/2&&b.top<c.top+c.height/2&&b.bottom>c.top-6,textX:Math.round(t.left-row.getBoundingClientRect().left),plainX:plain?Math.round(plain.querySelector('.outlineText').getBoundingClientRect().left-plain.getBoundingClientRect().left):null,pad:getComputedStyle(row).paddingLeft}});
assert.ok(geo.parent&&geo.afterMarker,'right after the Task marker, in the row: '+JSON.stringify(geo));
assert.ok(geo.onCircle,'over the circle\'s top-right corner: '+JSON.stringify(geo));
if(geo.plainX!==null)assert.equal(geo.textX,geo.plainX,'the title starts where it does on rows without the badge');
assert.equal(geo.pad,'31px','depth 1: 6 + 25, no column for the marker');

// Clicking it opens the first note, shows the Todo in view with the flash and flashes the note's Outline row.
const before=await snapshot();
await marker.click();
assert.equal(await p.evaluate(()=>selected),await p.evaluate(()=>M));
assert.equal(await p.evaluate(()=>editorIsOpen()&&editorDisplayedId===M),true);
const flashed=p.locator('#richEditor .inlineTodo.inlineRevealFlash');
assert.equal(await flashed.count(),1);assert.equal(await flashed.textContent(),'call the supplier');
assert.equal(await flashed.evaluate(e=>getComputedStyle(e).animationName),'inlineRevealFlash');
assert.equal(await flashed.evaluate(e=>{const r=e.getBoundingClientRect(),box=$('richEditor').closest('.editorScroll,#editor')?.getBoundingClientRect()||{top:0,bottom:innerHeight};return r.top>=box.top&&r.bottom<=Math.min(box.bottom,innerHeight)}),true);
assert.equal(await p.locator(`#tree .row[data-id="${await p.evaluate(()=>M)}"].navigationFlash`).count(),1);
await p.waitForFunction(()=>!document.querySelector('#richEditor .inlineRevealFlash'),null,{timeout:4000});

// Clicking again goes on to the next note; a third click wraps around to the first.
await marker.click();
assert.equal(await p.evaluate(()=>selected),await p.evaluate(()=>S));
assert.equal(await p.locator('#richEditor .inlineTodo.inlineRevealFlash').textContent(),'Call supplier');
await marker.click();
assert.equal(await p.evaluate(()=>selected),await p.evaluate(()=>M));
assert.equal(await snapshot(),before,'jumping must not change any item');

// Alt+I with the editor closed and the Todo selected: the editor still holds another note,
// and nothing of it may be saved into the Todo (title or text).
// Reached the way a person does it: Escape closes the editor, then a click selects the Todo's row.
await p.evaluate(()=>{selected=S;edit(S);setView('editor');$('richEditor').focus()});
await p.keyboard.press('Escape');assert.equal(await p.evaluate(()=>editorIsOpen()),false);
await p.locator(`#tree .row[data-id="${await p.evaluate(()=>T)}"] .title`).click();
await p.waitForFunction(()=>selected===T&&editorDisplayedId===S&&!editorIsOpen());
assert.equal(await snapshot(),before,'selecting the Task must not change any item');
await p.keyboard.press('Alt+KeyI');
assert.equal(await p.evaluate(()=>selected),await p.evaluate(()=>M));
assert.equal(await p.locator('#richEditor .inlineTodo.inlineRevealFlash').count(),1);
assert.equal(await snapshot(),before,'Alt+I must not write the closed editor into the selected Task');
// Pressing it again from the note it opened cycles to the next one.
await p.keyboard.press('Alt+KeyI');
assert.equal(await p.evaluate(()=>selected),await p.evaluate(()=>S));

// Alt+I on a Todo that is not written anywhere explains and stays put.
await p.keyboard.press('Escape');
await p.locator(`#tree .row[data-id="${await p.evaluate(()=>P)}"] .title`).click();
await p.waitForFunction(()=>selected===P&&!editorIsOpen());
await p.keyboard.press('Alt+KeyI');
assert.equal(await p.evaluate(()=>selected),await p.evaluate(()=>P));
assert.match(await p.locator('#toast').textContent(),/written inside a note/);
assert.equal(await snapshot(),before,'Alt+I on a plain Task must not change any item');

// Settings: one switch, on by default; Off removes the marker and its column, and the choice is kept on this device.
await p.evaluate(()=>{closeRightEditor();$('settingsBtn').click()});
const box=p.locator('#settingsInlineMarker');
assert.equal(await box.getAttribute('type'),'checkbox');
assert.equal(await box.isChecked(),true);
await box.uncheck();assert.equal(await marker.count(),0);
assert.equal(await p.evaluate(()=>localStorage.getItem('ytnh-inline-marker')),'off');
assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('#tree .row[data-id="'+T+'"]')).paddingLeft),'31px','no column when off');
await box.check();assert.equal(await marker.count(),1);
// An earlier style (¶ and so on) counts as on and shows the dot.
await p.evaluate(()=>{localStorage.setItem('ytnh-inline-marker','pilcrow');renderTree()});
assert.equal(await marker.count(),1);assert.equal(await marker.textContent(),'');
await p.keyboard.press('Escape');

// Once the Todo is no longer written in any note, the marker goes away.
await p.evaluate(()=>{for(const id of [M,S]){const n=itemById(db,id);n.content=n.content.replace(/<span data-inline-todo="[\w-]+" data-occurrence="[\w-]+">([\s\S]*?)<\/span>/g,'$1')}renderTree()});
assert.equal(await marker.count(),0);

assert.deepEqual(errors,[]);await browser.close();
console.log('PASS inline marker: rows, label, click and Alt+I jumps with flash, cycling, no stale editor saves, Settings on/off, a badge on the circle');
})().catch(e=>{console.error(e);process.exit(1)});
