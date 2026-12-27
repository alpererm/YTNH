// Title marks ^ < > everywhere a Todo is made: Outline titles (lists at the cursor, preview line), Quick Open's
// Create row, inline Todos in {…} (preview, order, parent), [[ links to Todos with a status box to tick, the
// Daily Planner / board parser, loops refused, and old marks converted when a library is opened.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
const p=await browser.newPage({viewport:{width:1500,height:950}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
await p.waitForFunction(()=>typeof installDatabase==='function'&&typeof parseCaptureTitle==='function');
await p.evaluate(()=>{
 installDatabase(createEmptyDatabase());
 const mk=(type,title,parent=null)=>{const i=createItem(db,type,parent);i.title=title;return i};
 const delivery=mk('Note','Delivery'),site=mk('Note','Site visit');
 window.ids={delivery:delivery.id,site:site.id,valves:mk('Todo','Install valves',delivery.id).id,hand:mk('Todo','Hand over to client',delivery.id).id,note:mk('Note','Valve manual',delivery.id).id};
 const m=mk('Todo','Handover complete',delivery.id);m.milestone={targetWeek:isoWeekKey(today())};ids.milestone=m.id;
 renderTree();
});
const byTitle=t=>p.evaluate(t=>db.items.find(i=>i.title===t)?.id,t);
const after=(a,b)=>p.evaluate(([a,b])=>(itemById(db,a).precedes||[]).includes(b),[a,b]);

// ---- Parser (Quick Open, Planner, board) ----
const plan=await p.evaluate(()=>{const x=parseCaptureTitle('Pressure test ^delivery <Install valves >hand over to client @tomorrow #site','Todo');return {title:x.title,parent:x.parent?.title,after:x.after.map(a=>a.item?.title),before:x.before.map(a=>a.item?.title),dates:x.dates,summary:x.summary}});
assert.equal(plan.title,'Pressure test #site');assert.equal(plan.parent,'Delivery');assert.deepEqual(plan.after,['Install valves']);assert.deepEqual(plan.before,['Hand over to client']);
assert.equal(plan.dates.length,1);assert.match(plan.summary.join(' · '),/under Delivery · after Install valves · before Hand over to client · .+ · #site/);
// Comparisons and arrows stay text; a Note keeps order marks as text; < with no match makes a new Todo.
assert.equal(await p.evaluate(()=>parseCaptureTitle('3 > 2 and a -> b','Todo').title),'3 > 2 and a -> b');
assert.equal(await p.evaluate(()=>parseCaptureTitle('Read <Install valves','Note').title),'Read <Install valves');
assert.deepEqual(await p.evaluate(()=>parseCaptureTitle('Order parts <Supplier quote','Todo').after),[{create:'Todo',title:'Supplier quote'}]);
// Not picked from a list: only an exact name (any case) matches; otherwise a new item is made (^ a Note, < > a Todo).
assert.deepEqual(await p.evaluate(()=>{const x=parseCaptureTitle('Call ^Nowhere-zzqx <Install val','Todo');return [x.title,x.parent,x.parentCreate,x.after,x.warn]}),['Call',null,{create:'Note',title:'Nowhere-zzqx'},[{create:'Todo',title:'Install val'}],[]]);
// Applying a plan makes the missing Todo beside the new one and links both ways; a loop is refused.
await p.evaluate(()=>{const it=createItem(db,'Todo');it.title='x';const pl=parseCaptureTitle('Order parts ^Delivery <Supplier quote >Install valves','Todo');it.title=pl.title;applyCapturePlan(it,pl);window.ids.order=it.id});
const quote=await byTitle('Supplier quote');assert.ok(quote);assert.equal(await p.evaluate(id=>itemById(db,id).parentId,quote),await p.evaluate(()=>ids.delivery));
assert.ok(await after(quote,await p.evaluate(()=>ids.order)));assert.ok(await after(await p.evaluate(()=>ids.order),await p.evaluate(()=>ids.valves)));
assert.equal(await p.evaluate(()=>orderLinkRaw(ids.valves,ids.order)),true,'a link the other way round is replaced');
assert.equal(await p.evaluate(()=>{orderLinkRaw(ids.order,ids.hand);return orderLinkRaw(ids.hand,quote=db.items.find(i=>i.title==='Supplier quote').id)}),false,'a longer loop is refused');

// ---- Outline title: lists at the cursor and the preview line ----
await p.evaluate(()=>{selected=ids.valves;renderTree();focusOutlineItem(ids.valves)});
await p.evaluate(()=>quickCreateRoot('Todo'));
await p.waitForSelector('#tree .inlineEdit');
// Tab takes a row and goes on typing (Enter would also save the title).
await p.keyboard.type('Pressure test <Install valves');
await p.locator('#caretPopover').waitFor();
assert.match(await p.locator('#caretPopover').innerText(),/What comes before this[\s\S]*Install valves/);
assert.doesNotMatch(await p.locator('#caretPopover').innerText(),/Valve manual/,'Notes are not offered');
await p.keyboard.press('Tab');
const fresh=await p.evaluate(()=>$('tree').querySelector('.inlineEdit')?.dataset.itemId||selected);
assert.ok(await after(await p.evaluate(()=>ids.valves),fresh));
await p.waitForSelector('.markPreview.titlePreview:not(.hidden)');
assert.match(await p.locator('.markPreview.titlePreview').innerText(),/New Task[\s\S]*after Install valves/);
await p.keyboard.type('>Handover complete');await p.locator('#caretPopover').waitFor();
assert.match(await p.locator('#caretPopover').innerText(),/Handover complete[\s\S]*Milestone/);
await p.keyboard.press('Tab');assert.ok(await after(fresh,await p.evaluate(()=>ids.milestone)));
await p.keyboard.type('>Brand new step');await p.locator('#caretPopover').waitFor();
assert.match(await p.locator('#caretPopover').innerText(),/Create Task: “Brand new step”[\s\S]*Create Milestone[\s\S]*Create Project/);
await p.evaluate(()=>{caretPopover.index=caretPopover.choices.findIndex(c=>c.create==='Project');updateCaretPopover()});await p.keyboard.press('Tab');
const target=await byTitle('Brand new step');assert.ok(await p.evaluate(id=>!!itemById(db,id).target,target));assert.ok(await after(fresh,target));
await p.keyboard.type('^Site visit');await p.locator('#caretPopover').waitFor();await p.keyboard.press('Tab');
assert.equal(await p.evaluate(id=>itemById(db,id).parentId,fresh),await p.evaluate(()=>ids.site));
assert.match(await p.locator('.markPreview.titlePreview').innerText(),/under Site visit/);
await p.keyboard.press('Enter');
assert.equal(await p.evaluate(id=>itemById(db,id).title,fresh),'Pressure test');
assert.equal(await p.locator('.markPreview.titlePreview:not(.hidden)').count(),0,'the preview goes once the item is made');

// ---- Quick Open: the Create row reads every mark; ">" first still lists commands ----
await p.evaluate(()=>QuickOpen.open());await p.locator('#refSearch').waitFor();
await p.locator('#refSearch').fill('> theme');await p.waitForTimeout(50);
assert.match(await p.locator('#refResults').innerText(),/theme/i);
await p.locator('#refSearch').fill('Call plumber ^Delivery <Install valves');await p.locator('#refSearch').dispatchEvent('input');
await p.waitForFunction(()=>/under Delivery · after Install valves/.test($('refResults').innerText));
await p.evaluate(()=>{closeCaretPopover();[...document.querySelectorAll('#refResults [data-kind=create],#refResults button')].find(b=>/Create Task/.test(b.innerText))?.click()});
await p.waitForFunction(()=>db.items.some(i=>i.title==='Call plumber'));
const plumber=await byTitle('Call plumber');assert.equal(await p.evaluate(id=>itemById(db,id).parentId,plumber),await p.evaluate(()=>ids.delivery));assert.ok(await after(await p.evaluate(()=>ids.valves),plumber));
await p.evaluate(()=>closeModalShell?.());

// ---- Inline Todo in braces: preview, ^ parent, < order, } makes it ----
await p.evaluate(()=>{const n=createItem(db,'Note');n.title='Meeting';window.ids.meeting=n.id;edit(n.id);focusBodyStart()});
// Tab takes a row and goes on typing; Enter takes it and makes the Todo (below).
await p.keyboard.type('Before the visit w{phone call the inspector ^Site visit');await p.locator('#caretPopover').waitFor();await p.keyboard.press('Tab');
await p.keyboard.type(' <Install valves');await p.locator('#caretPopover').waitFor();await p.keyboard.press('Tab');
await p.waitForSelector('.inlineDraftChip.markPreview:not(.hidden)');
assert.match(await p.locator('.inlineDraftChip').innerText(),/New inline Task[\s\S]*phone call the inspector[\s\S]*Waiting for · under Site visit · after Install valves/);
await p.keyboard.type('}');
const call=await byTitle('phone call the inspector');assert.ok(call);
assert.deepEqual(await p.evaluate(id=>{const i=itemById(db,id);return [i.status,i.parentId]},call),['Waiting for',await p.evaluate(()=>ids.site)]);
assert.ok(await after(await p.evaluate(()=>ids.valves),call));
assert.equal(await p.locator('#richEditor .inlineTodo').count(),1);
assert.doesNotMatch(await p.evaluate(()=>$('richEditor').innerText),/[{}]/,'the braces leave the text');
assert.equal(await p.locator('.inlineDraftChip.markPreview:not(.hidden)').count(),0);
// Enter also makes it; old <…> stays plain text.
await p.keyboard.type(' {Book the van');await p.keyboard.press('Enter');assert.ok(await byTitle('Book the van'));
await p.keyboard.type(' a <b> c ');assert.equal(await p.locator('#richEditor .inlineTodo').count(),2);

// "}" without picking from the list: ^ < > take the item with exactly that name or make a new one, never a near
// match (the Todo being written in included); it works with the list open, after Escape; a comparison stays text.
const inlineTry=async(text,close='}')=>{await p.evaluate(()=>placeCaretAtEnd($('richEditor').lastElementChild));await p.keyboard.type(text);await p.waitForTimeout(60);if(close==='esc'){await p.keyboard.press('Escape');await p.keyboard.type('}')}else await p.keyboard.type(close);await p.waitForTimeout(60)};
await inlineTry(' {Order sealant <Sealant quote');
const sealant=await byTitle('Order sealant'),sq=await byTitle('Sealant quote');assert.ok(sealant&&sq,'both are made');assert.ok(await after(sq,sealant));
assert.equal(await p.evaluate(id=>itemById(db,id).parentId,sq),await p.evaluate(id=>itemById(db,id).parentId,sealant),'the new one sits beside it');
await inlineTry(' {Test the pump >install valves');assert.ok(await after(await byTitle('Test the pump'),await p.evaluate(()=>ids.valves)),'an exact name in any case');
await inlineTry(' {Drain the pump >Install val');assert.ok(await after(await byTitle('Drain the pump'),await byTitle('Install val')),'a partial name makes a new Task');assert.ok(!await after(await byTitle('Drain the pump'),await p.evaluate(()=>ids.valves)));
await inlineTry(' {Flush lines <Rinse plan','esc');assert.ok(await after(await byTitle('Rinse plan'),await byTitle('Flush lines')),'after Escape too');
await inlineTry(' {Check seals ^Site vis');const sv=await byTitle('Site vis');assert.ok(sv&&sv!==await p.evaluate(()=>ids.site),'^ with a new name makes a Note');assert.equal(await p.evaluate(id=>itemById(db,id).type,sv),'Note');assert.equal(await p.evaluate(id=>itemById(db,id).parentId,await byTitle('Check seals')),sv);
// Written inside a Todo, the new Todo gets no order link to it (or to anything) by itself.
await p.evaluate(()=>{const t=createItem(db,'Todo');t.title='Supplier management';window.ids.host=t.id;edit(t.id);focusBodyStart()});
await p.keyboard.type('Then {Sub step <Supp}');await p.waitForTimeout(80);await p.keyboard.type(' {Plain one}');await p.waitForTimeout(80);
assert.equal(await p.evaluate(()=>(itemById(db,ids.host).precedes||[]).length+db.items.filter(i=>(i.precedes||[]).includes(ids.host)).length),0,'nothing links to the host');
assert.equal(await p.evaluate(()=>(db.items.find(i=>i.title==='Plain one').precedes||[]).length+db.items.filter(i=>(i.precedes||[]).includes(db.items.find(x=>x.title==='Plain one').id)).length),0,'a plain inline Task has no order');
await p.evaluate(()=>edit(ids.meeting));await p.evaluate(()=>placeCaretAtEnd($('richEditor').lastElementChild));
const before=await p.evaluate(()=>db.items.length);await inlineTry(' {3 > 2');assert.equal(await p.evaluate(()=>db.items.length),before,'a comparison is not a Task');
await p.keyboard.type(' {Seal joints <Joint ki');await p.waitForSelector('.inlineDraftChip.markPreview:not(.hidden)').catch(()=>{});
await p.keyboard.press('Escape');await p.waitForSelector('.inlineDraftChip.markPreview:not(.hidden)');
assert.match(await p.locator('.inlineDraftChip').innerText(),/Seal joints[\s\S]*after new Task “Joint ki”/,'the preview says what } will do');
await p.keyboard.type('}');

// ---- [[ links to a Todo: a status box to tick ----
await p.keyboard.type(' [[Install valv');await p.locator('#caretPopover').waitFor();await p.keyboard.press('Enter');
await p.waitForSelector('#richEditor .mdref .itemMarker');
await p.evaluate(()=>refreshInlineTodos());
await p.locator('#richEditor .mdref .itemMarker').first().click();
assert.equal(await p.evaluate(()=>itemById(db,ids.valves).status),'Done');
await p.locator('#richEditor .mdref .itemMarker').first().click();
assert.equal(await p.evaluate(()=>itemById(db,ids.valves).status),'Todo');

// The reported case: inside the Todo "Parent1", {test <before >after} and one Enter (the "}" was added with "{").
// The lists match titles only, so Parent1, whose body holds these words, is not offered; Enter takes the
// highlighted Create row and makes the Todo; "before" and "after" are both made; Parent1 gets no link.
await p.evaluate(()=>{const t=createItem(db,'Todo');t.title='Parent1';window.ids.p1=t.id;selected=t.id;edit(t.id);focusBodyStart()});
for(const ch of '{test <before >after')await p.keyboard.type(ch);
await p.locator('#caretPopover').waitFor();
assert.doesNotMatch(await p.locator('#caretPopover').innerText(),/Parent1/,'the Task being written in is not offered for a name it does not have');
await p.keyboard.press('Enter');await p.waitForTimeout(100);
const test=await byTitle('test'),bf=await byTitle('before'),af=await byTitle('after');
assert.ok(test&&bf&&af,'test, before and after are all made with one Enter');assert.ok(await after(bf,test));assert.ok(await after(test,af));
assert.equal(await p.evaluate(()=>(itemById(db,ids.p1).precedes||[]).length+db.items.filter(i=>(i.precedes||[]).includes(ids.p1)).length),0,'Parent1 has no order links');
assert.equal(await p.evaluate(id=>itemById(db,id).parentId,test),await p.evaluate(()=>ids.p1),'it is still made inside Parent1');

// ---- Titles: marks typed but not picked act when the title is saved; the preview says so first ----
await p.evaluate(()=>{document.activeElement.blur();showCalendar();quickCreateRoot('Todo')});await p.waitForSelector('#tree .inlineEdit');
await p.keyboard.type('Row task ^Other project');await p.keyboard.press('Escape');await p.keyboard.type(' <Before thing');await p.keyboard.press('Escape');
await p.waitForSelector('.markPreview.titlePreview:not(.hidden)');
assert.match(await p.locator('.markPreview.titlePreview').innerText(),/Row task[\s\S]*under new Note “Other project” · after new Task “Before thing”/);
await p.keyboard.press('Enter');await p.waitForFunction(()=>db.items.some(i=>i.title==='Row task'));
const row=await byTitle('Row task'),other=await byTitle('Other project'),bt=await byTitle('Before thing');
assert.ok(other&&bt);assert.equal(await p.evaluate(id=>itemById(db,id).parentId,row),other);assert.ok(await after(bt,row));
// The editor title: Enter applies them too.
await p.evaluate(id=>{edit(id);$('editorTitle').focus()},row);await p.locator('#editorTitle').press('End');
await p.keyboard.type(' >Wrap up');await p.keyboard.press('Escape');await p.keyboard.press('Enter');
assert.equal(await p.evaluate(id=>itemById(db,id).title,row),'Row task');assert.ok(await after(row,await byTitle('Wrap up')));

// ---- A before item done: the Todo after it stops waiting in the Outline (⧗ and marker) ----
await p.evaluate(()=>{showCalendar();renderTree()});
const waitSign=id=>p.evaluate(id=>{const r=document.querySelector(`#tree .row[data-id="${id}"]`);return r?!!r.querySelector('.orderWaits,[data-marker-waits="true"]'):null},id);
assert.equal(await waitSign(row),true,'Row task waits for Before thing');
await p.locator(`#tree .row[data-id="${bt}"] .itemMarker`).first().click();await p.waitForTimeout(150);
assert.equal(await p.evaluate(id=>itemById(db,id).status,bt),'Done');
const rowNow=await waitSign(row);assert.ok(rowNow===false||rowNow===null,'no ⧗ once the item before it is done');
assert.ok(!(await p.evaluate(id=>itemMarker(itemById(db,id),{}),row)).includes('data-marker-waits'));

// ---- Right-click: order entries only on Todos ----
assert.equal(await p.evaluate(()=>orderMenuActions(itemById(db,ids.note)).length),0);
assert.ok(await p.evaluate(()=>orderMenuActions(itemById(db,ids.valves)).some(a=>a[0]==='What comes before this…')));

// ---- Old marks converted when a library is opened ----
const converted=await p.evaluate(()=>{const d=JSON.parse(JSON.stringify(db));delete d.settings.titleMarks;const n=d.items.find(i=>i.id===ids.meeting);
 n.content='Try `<buy stamps @tomorrow>` and `w<call>` or `!<` and `>>Project`, but a < b > c stays. Type the task between angle brackets, anywhere in a sentence:';
 const m=migrateDatabase(d);return [m.items.find(i=>i.id===ids.meeting).content,m.settings.titleMarks]});
assert.equal(converted[0],'Try `{buy stamps @tomorrow}` and `w{call}` or `[[` and `^Project`, but a < b > c stays. Type the task between braces, anywhere in a sentence:');
assert.equal(converted[1],true);
assert.equal(await p.evaluate(()=>{const d=JSON.parse(JSON.stringify(db));d.items.find(i=>i.id===ids.meeting).content='`<kept>`';return migrateDatabase(d).items.find(i=>i.id===ids.meeting).content}),'`<kept>`','converted once only');

assert.deepEqual(errors,[]);await browser.close();
console.log('PASS ^ < > marks: parser, lists, previews, Quick Open, inline {…}, [[ Task links, order menu, loops and conversion');
})().catch(e=>{console.error(e);process.exit(1)});
