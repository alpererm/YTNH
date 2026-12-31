// Fixes from the review of the changes since 11.16.0: Enter on a listed item only picks it; items whose title
// starts with what was typed come before the Create rows; a title edit with marks is one Undo step; Ctrl/⌘+↑ on
// the board selects the card you came from; the Calendar opens with last week first (also back from the Board);
// weekend-only Todos stay in the Outline; the old [ mark in code becomes ^.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
const p=await browser.newPage({viewport:{width:1500,height:950}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
await p.waitForFunction(()=>typeof installDatabase==='function');
const MOD=await p.evaluate(()=>IS_MAC)?'Meta':'Control';
const toEnd=sel=>p.evaluate(sel=>{const e=document.querySelector(sel);e.setSelectionRange(e.value.length,e.value.length)},sel);

// 1. Enter on a listed parent takes it and leaves the inline Todo, Quick Open and the editor title open.
await p.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const g=createItem(db,'Note');g.title='Groceries';const n=createItem(db,'Note');n.title='Meeting';window.ids={g:g.id,n:n.id};selected=n.id;render();edit(n.id);focusBodyStart()});
await p.keyboard.type('{Buy milk ^Groc');await p.locator('#caretPopover').waitFor();
assert.match(await p.locator('#caretPopover [aria-selected="true"]').innerText(),/Groceries/,'Groceries (title starts with "Groc") is first');
await p.keyboard.press('Enter');await p.waitForTimeout(80);
assert.equal(await p.evaluate(()=>db.items.some(i=>/Buy milk/.test(i.title))),false,'inline: the first Enter only takes the parent');
await p.keyboard.type(' today');await p.keyboard.press('Enter');await p.waitForTimeout(80);
assert.deepEqual(await p.evaluate(()=>{const i=db.items.find(i=>/Buy milk/.test(i.title));return i&&[i.title,i.parentId===ids.g]}),['Buy milk today',true],'inline: the second Enter makes it, under Groceries');
await p.evaluate(()=>{showCalendar();QuickOpen.open()});await p.locator('#refSearch').waitFor();
await p.keyboard.type('Buy eggs ^Groc');await p.locator('#caretPopover').waitFor();await p.keyboard.press('Enter');await p.waitForTimeout(80);
assert.equal(await p.evaluate(()=>$('modalbg').classList.contains('open')&&!db.items.some(i=>/Buy eggs/.test(i.title))),true,'Quick Open stays open after taking the parent');
assert.match(await p.locator('#refSearch').inputValue(),/\^Groceries $/);
await p.keyboard.press('Escape');await p.keyboard.press('Escape');
await p.evaluate(()=>{const t=createItem(db,'Todo');t.title='Child';window.ids.c=t.id;selected=t.id;render();edit(t.id)});
await p.locator('#editorTitle').click();await toEnd('#editorTitle');await p.keyboard.type(' ^Groc');await p.locator('#caretPopover').waitFor();await p.keyboard.press('Enter');await p.waitForTimeout(80);
assert.equal(await p.evaluate(()=>itemById(db,ids.c).parentId===ids.g&&document.activeElement===$('editorTitle')),true,'editor title: parent taken, still typing');
assert.equal(await p.locator('#editorTitle').inputValue(),'Child ','the space before the mark is kept, so the next word is not joined on');
// No title starts with what was typed: the Create rows come first, so "1" doesn't pick "Parent1".
await p.evaluate(()=>{const h=createItem(db,'Todo');h.title='Parent1';selected=h.id;render();edit(h.id);focusBodyStart()});
await p.keyboard.type('{2 <1');await p.locator('#caretPopover').waitFor();
assert.match(await p.locator('#caretPopover [aria-selected="true"]').innerText(),/^Create Task/,'a Create row is first');
await p.keyboard.press('Escape');

// 3. A title edit with marks is one Undo step.
for(const word of ['Brand new','Exist']){
 await p.evaluate(()=>{installDatabase(createEmptyDatabase());const pr=createItem(db,'Note');pr.title='Project';const l=createItem(db,'Todo',pr.id);l.title='Late due';const x=createItem(db,'Todo',pr.id);x.title='Existing';window.ids={l:l.id};undoStack.length=0;selected=pr.id;render();showCalendar();focusOutlineItem(l.id);startInlineEdit(l.id)});
 await p.locator('#tree .inlineEdit').waitFor();await toEnd('#tree .inlineEdit');
 await p.keyboard.type(' <'+word);await p.keyboard.press('Enter');await p.waitForTimeout(100);
 if(await p.locator('#tree .inlineEdit').count()){await p.keyboard.press('Enter');await p.waitForTimeout(100)}
 assert.equal(await p.evaluate(()=>db.items.reduce((n,i)=>n+(i.precedes||[]).length,0)),1,word+': linked');
 await p.evaluate(()=>undo());
 assert.deepEqual(await p.evaluate(()=>[itemById(db,ids.l).title,db.items.reduce((n,i)=>n+(i.precedes||[]).length,0),db.items.filter(i=>!i.archived).length]),['Late due',0,3],word+': one Undo takes it all back');
}

// 4. A Todo planned only for a weekend stays in the Outline while weekends are hidden.
await p.evaluate(()=>{installDatabase(createEmptyDatabase());db.settings.hideWeekends=true;const s=createItem(db,'Todo');s.title='Saturday job';s.scheduledDates=['2026-12-19'];window.ids={s:s.id};render();showCalendar()});
assert.equal(await p.evaluate(()=>!!document.querySelector(`#tree .row[data-id="${ids.s}"]`)),true,'weekend-only Task shown');

// 5. Ctrl/⌘+↑ on the board selects the card you came from.
await p.evaluate(()=>{installDatabase(createEmptyDatabase());const pr=createItem(db,'Note');pr.title='Project';const a=createItem(db,'Todo',pr.id);a.title='A first';const b=createItem(db,'Todo',pr.id);b.title='B second';createItem(db,'Todo',b.id).title='Inner';window.ids={pr:pr.id,b:b.id};selected=pr.id;render();focusAppArea(5)});
await p.waitForFunction(()=>document.querySelectorAll('#calendarBody .bx-root .card').length>=2);
await p.locator('#calendarBody .bx-root .card',{hasText:'B second'}).click();
await p.keyboard.press(MOD+'+ArrowDown');await p.waitForFunction(()=>[...document.querySelectorAll('#calendarBody .bx-root .card')].some(c=>c.textContent.includes('Inner')));
await p.keyboard.press(MOD+'+ArrowUp');await p.waitForTimeout(300);
assert.deepEqual(await p.evaluate(()=>[[...document.querySelectorAll('#calendarBody .bx-root .card.selected')].map(c=>c.querySelector('.title').textContent.trim()),selected===ids.b,[...document.querySelectorAll('#calendarBody .bx-root .card')].length]),[['B second'],true,2],'back on Project’s board with B selected');

// 6. The Calendar opens with last week first, also back from the Board and Targets.
const firstWeek=()=>p.evaluate(()=>{const body=$('calendarBody'),head=body.querySelector('.weekheader').getBoundingClientRect().bottom;return [...body.querySelectorAll('.weekrow')].find(r=>r.getBoundingClientRect().bottom>head+4)?.dataset.week});
const lastWeek=await p.evaluate(()=>{const d=mondayOf(new Date());d.setDate(d.getDate()-7);return iso(d)});
await p.keyboard.press('Alt+Digit3');await p.waitForTimeout(400);
assert.equal(await firstWeek(),lastWeek,'back from the Board');
await p.keyboard.press('Alt+Digit4');await p.waitForTimeout(300);await p.keyboard.press('Alt+Digit3');await p.waitForTimeout(400);
assert.equal(await firstWeek(),lastWeek,'back from Targets');
await p.setViewportSize({width:1500,height:1300});await p.keyboard.press('Alt+Digit5');await p.waitForTimeout(300);await p.keyboard.press('Alt+Digit3');await p.waitForTimeout(400);
assert.equal(await firstWeek(),lastWeek,'in a tall window too');

// 8. The old [ mark in code becomes ^ (not [x], [[ or [a]).
assert.equal(await p.evaluate(()=>{const d=createEmptyDatabase();const n=createItem(d,'Note');n.content='Type `[` to pick; `<buy milk [Groceries>`; `[x]`, `[[`, `a [b] c`';delete d.settings.titleMarks;return migrateDatabase(JSON.parse(JSON.stringify(d))).items[0].content}),'Type `^` to pick; `{buy milk ^Groceries}`; `[x]`, `[[`, `a [b] c`');

assert.deepEqual(errors,[]);await browser.close();
console.log('PASS Enter takes a listed item, title-start matches first, one Undo for title marks, weekend Tasks shown, board ↑ keeps the card, Calendar last week first, [ converted');
})().catch(e=>{console.error(e);process.exit(1)});
