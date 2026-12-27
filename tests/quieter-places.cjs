// Second UX round (12/2026): Quick Open reads date words at the end of a title and opens a view by name; "Marked
// done · Undo"; the type is called Task while the status stays Todo; Before this / After this and + Order; empty
// Scheduled and Due share a line; the library's name; empty Board rows fold; one Import and export submenu.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2026-12-23T09:30:00')); // a Wednesday
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=()=>page.waitForTimeout(150),M=await ev(()=>IS_MAC?'Meta':'Control');
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.name='Work plan.ytnh';
   const mk=(type,title,parent,p={})=>{const i=createItem(db,type,parent?.id||null);i.title=title;Object.assign(i,p);return i};
   const o=mk('Note','Office move'),a=mk('Todo','Desks',o,{scheduledDates:['2026-12-22']}),b=mk('Todo','Chairs',o,{scheduledDates:['2027-01-12']}),c=mk('Todo','Lamps',o);
   window.ids={o:o.id,a:a.id,b:b.id,c:c.id};render();renderStatus()});

 // The words that end a title and read as a date; words that belong to the title stay.
 const end=t=>ev(t=>{const r=titleEndDate(t);return r&&[r.title,r.date]},t);
 for(const [t,r] of [['Call Sam tomorrow',['Call Sam','2026-12-24']],['Call Sam on Friday',['Call Sam','2026-12-25']],['Dentist 12 Jan',['Dentist','2027-01-12']],['Pay in 2 weeks',['Pay','2027-01-06']],['Rapor yarın',['Rapor','2026-12-24']],['Visit next monday',['Visit','2026-12-28']]])assert.deepEqual(await end(t),r,t);
 for(const t of ['tomorrow','Call Tom','Enjoy the sun','Release 1.5','Today is fine','On Friday','Chapter 12'])assert.equal(await end(t),null,t);

 // Quick Open: the chip, its ×, and what is made.
 const open=async()=>{await page.keyboard.press(M+'+KeyK');await page.waitForFunction(()=>document.activeElement.id==='refSearch')};
 const last=()=>ev(()=>{const i=db.items.at(-1);return [i.type,i.title,i.scheduledDates]});
 await open();await page.keyboard.type('Call Sam tomorrow');
 assert.match(await page.locator('#qoDate').innerText(),/^Scheduled: tomorrow/);
 assert.deepEqual(await page.locator('#refResults [data-create-reference] .qoTitle').allInnerTexts(),['Create Task: “Call Sam”','Create Note: “Call Sam”']);
 await page.keyboard.press('Enter');await settle();assert.deepEqual(await last(),['Todo','Call Sam',['2026-12-24']]);
 await ev(()=>closeRightEditor());
 await open();await page.keyboard.type('Read Friday');await page.keyboard.press('Shift+Tab');assert.equal(await ev(()=>document.activeElement.className),'qoDateOff');
 await page.keyboard.press('Enter');assert.equal(await page.locator('#qoDate').isVisible(),false);assert.equal(await ev(()=>document.activeElement.id),'refSearch');
 await page.keyboard.press('Enter');await settle();assert.deepEqual(await last(),['Todo','Read Friday',[]]);
 await ev(()=>closeRightEditor());
 // A date mark wins; words after ^ are the parent's name.
 await open();await page.keyboard.type('Water plants tomorrow @friday ');assert.equal(await page.locator('#qoDate').isVisible(),false);
 await page.fill('#refSearch','Buy tape tomorrow ^Office move');assert.match(await page.locator('#refResults [data-create-reference] .qoSub').first().innerText(),/under Office move · on .*24/);
 // A view by its name.
 const count=await ev(()=>db.items.length);
 await page.fill('#refSearch','board');await page.keyboard.press('Enter');await settle();
 assert.deepEqual(await ev(()=>[calendarMode,$('layout').dataset.view,db.items.length]),['board','calendar',count]);

 // Marked done · Undo.
 await ev(()=>{focusAppArea(1);selected=ids.a;render()});
 const toast=()=>ev(()=>$('toast').classList.contains('hidden')?'':$('toast').textContent);
 await page.locator(`#tree .row[data-id="${await ev(()=>ids.a)}"] .itemMarker`).first().click();await settle();
 assert.equal(await toast(),'Marked done · Undo');assert.equal(await ev(()=>itemById(db,ids.a).status),'Done');
 await page.locator('.toastAction').click();await settle();assert.equal(await ev(()=>itemById(db,ids.a).status),'Todo');
 await page.waitForTimeout(2500);assert.equal(await page.locator(`#tree .row[data-id="${await ev(()=>ids.a)}"]`).count(),1,'it stays after the pause for done Tasks');
 // Another change takes the message away, so Undo never reverses something else.
 await ev(()=>applyTodoStatus(itemById(db,ids.a),'Done'));await settle();assert.equal(await toast(),'Marked done · Undo');
 await ev(()=>{checkpoint();itemById(db,ids.b).title='Chairs 2';touch(db,itemById(db,ids.b));render()});assert.equal(await toast(),'');
 await ev(()=>{undo();undo()});
 // Done while it waits: the reason, with Undo.
 await ev(()=>{orderLink(ids.a,ids.b);applyTodoStatus(itemById(db,ids.b),'Done')});await settle();
 assert.equal(await toast(),'Done, though it waited for “Desks”, which isn’t done · Undo');await page.locator('.toastAction').click();await settle();
 assert.equal(await ev(()=>itemById(db,ids.b).status),'Todo');

 // The type is Task, the status Todo.
 await ev(()=>{$('weekMode').click();focusAppArea(3)});await ev(()=>{setItemPanel(true);selected=ids.c;render()});await settle();
 assert.deepEqual(await page.locator('#itemPanel [data-plan]').allInnerTexts(),['Task','Milestone','Project']);
 assert.equal(await ev(()=>document.querySelector('#itemPanel [data-bp=status]').selectedOptions[0].textContent),'Todo');
 assert.match(await ev(()=>itemMarker(itemById(db,ids.c))),/Task · Todo/);
 const said=await ev(()=>{const w=document.createTreeWalker($('app'),NodeFilter.SHOW_TEXT),out=[];while(w.nextNode()){const t=w.currentNode;if(/\bTodos\b|\bTodo\b/.test(t.data)&&!t.parentElement.closest('script,style'))out.push(t.data.trim())}return [...new Set(out)]});
 assert.deepEqual(said,['Todo'],'Todo is only the status');

 // Order: one link when nothing is set, then two lists. Scheduled and Due empty: one line.
 const top=s=>ev(s=>Math.round(document.querySelector(s).closest('.bpSection').getBoundingClientRect().top),s);
 assert.equal(await top('#itemPanel [data-bp=schedule]'),await top('#itemPanel [data-bp=due]'));
 const order=page.locator('#itemPanel .orderList');assert.equal((await order.innerText()).trim(),'+ Order');
 await order.getByRole('button').click();
 assert.deepEqual((await page.getByRole('menuitem').allInnerTexts()).map(t=>t.split('\n')[0]).slice(0,2),['What comes before this…','What comes after this…']);
 await page.keyboard.press('Escape');
 await page.clock.setFixedTime(new Date('2026-12-23T09:31:00'));
 await ev(()=>{orderLink(ids.a,ids.c);boardPanelChange(itemById(db,ids.c),x=>{x.dueDate='2026-12-30'})});await settle();
 assert.deepEqual(await page.locator('#itemPanel .orderWord').allInnerTexts(),['Before this','After this']);
 assert.notEqual(await top('#itemPanel [data-bp=schedule]'),await top('#itemPanel [data-bp=due]'));
 // The editor: Tags always there; the same one line for empty dates.
 await ev(()=>{edit(ids.c);selectSidebarTab('properties')});await settle();
 assert.equal(await page.locator('#tagInput').isVisible(),true);assert.equal(await ev(()=>document.querySelector('.datesEmpty')),null);
 await ev(()=>{const i=itemById(db,ids.c);checkpoint();delete i.dueDate;edit(ids.c)});await settle();
 assert.equal(await ev(()=>Math.round($('dateInput').closest('.scheduledDateBox').getBoundingClientRect().top)===Math.round($('dueDateBox').getBoundingClientRect().top)),true);
 assert.deepEqual(await page.locator('#editorSidebar [role=tab]').allInnerTexts(),['Properties','Headings','Files']);

 // The library's name; a single Import and export submenu; Recurrence under More.
 assert.equal(await page.locator('#libraryName').innerText(),'Work plan');
 await ev(()=>{closeRightEditor();$('appMenu').open=true});await settle();
 assert.deepEqual((await page.locator('#appMenu .appSubmenu:not([hidden])>summary').allInnerTexts()).filter(t=>/port/.test(t)),['Import and export']);
 await ev(()=>{$('appMenu').open=false});
 assert.equal(await ev(()=>!!$('moreFilters').querySelector('[data-recurrence-filter]')),true);

 // The wide Outline: — only in the row pointed at.
 await ev(()=>setOutlineWide(true));await settle();
 const dash=page.locator(`#tree .row[data-id="${await ev(()=>ids.o)}"] .ocDash`).first();
 if(await dash.count()){await page.mouse.move(1400,900);await settle();assert.equal(await dash.evaluate(e=>getComputedStyle(e).opacity),'0');await dash.hover({force:true});await settle();assert.notEqual(await dash.evaluate(e=>getComputedStyle(e).opacity),'0')}
 await ev(()=>setOutlineWide(false));

 // The Board: rows without cards fold, not this week and the next; the hint goes after a move.
 await ev(()=>{const i=itemById(db,ids.b);i.scheduledDates=['2027-01-26'];itemById(db,ids.a).scheduledDates=['2026-12-08'];selected=ids.o;render();focusAppArea(5);setItemPanel(false)});
 await page.locator('.bx-root .card',{hasText:'Desks'}).waitFor();await page.waitForTimeout(300);
 const rows=()=>ev(()=>[...document.querySelectorAll('.bx-root .rowhead .lbl')].map(h=>h.textContent)),folded=page.locator('.bx-root .foldrow');
 const r0=await rows();assert.ok(r0.includes('This week')&&r0.includes('Next week'),r0.join());
 const n=await folded.count();assert.ok(n>0,'empty weeks fold');
 assert.equal(await folded.first().evaluate(e=>e.offsetHeight),28);
 const name=await folded.first().innerText();await folded.first().click({position:{x:30,y:10}});assert.equal(await folded.count(),n-1);assert.ok((await rows()).includes(name));
 await page.locator('.bx-root .rowhead .foldbtn').first().click();assert.equal(await folded.count(),n);
 assert.match(await page.locator('#bx-hint').textContent(),/^Drag cards/);
 const from=await page.locator('.bx-root .card',{hasText:'Desks'}).boundingBox(),to=await folded.first().boundingBox();
 await page.mouse.move(from.x+40,from.y+42);await page.mouse.down();await page.mouse.move(from.x+50,from.y+50,{steps:3});await page.mouse.move(from.x+42,to.y+14,{steps:8});await page.mouse.up();await settle();
 assert.notEqual(await ev(()=>itemById(db,ids.a).scheduledDates[0]),'2026-12-08','dropped on a folded row, it moves to that week');
 assert.equal(await page.locator('#bx-hint').textContent(),'');
 assert.deepEqual(errors,[]);
 console.log('PASS dates in words, Board by name, Undo after done, Task, order lists, quieter empty places');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
