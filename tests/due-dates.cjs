// Due dates: the side panel field, the Outline flag, the Calendar's Due strip, dragging and Group by.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1400,height:950},timezoneId:'Europe/Amsterdam'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 // Monday 30 November 2026.
 await page.clock.install({time:new Date('2026-11-30T12:00:00+01:00')});
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const evalp=(fn,arg)=>page.evaluate(fn,arg);
 await evalp(()=>{
  installDatabase(createEmptyDatabase());autosaveEnabled=false;db.settings.hideWeekends=true;
  const make=(title,extra={})=>{const i=createItem(db,'Todo');i.title=title;Object.assign(i,extra);return i};
  window.ids={
   report:make('Draft report',{scheduledDates:['2026-11-30','2026-12-01'],dueDate:'2026-12-04'}).id,
   invoice:make('Pay invoice',{dueDate:'2026-11-30'}).id,
   tax:make('Tax form',{dueDate:'2026-11-25'}).id,
   venue:make('Book venue',{scheduledDates:['2026-12-02'],dueDate:'2026-12-02'}).id,
   later:make('Lease renewal',{dueDate:'2026-12-04'}).id,
   third:make('Insurance form',{dueDate:'2026-12-04'}).id,
   fourth:make('Visa photos',{dueDate:'2026-12-04'}).id,
   done:make('Finished',{dueDate:'2026-11-20',status:'Done'}).id,
   plain:make('No deadline').id,
   note:(()=>{const n=createItem(db,'Note');n.title='A note';return n.id})(),
   repeat:make('Weekly review',{recurrence:{frequency:'weekly',interval:1,startDate:'2026-11-30',weekDays:[1]}}).id
  };
  render();
 });
 const ids=await evalp(()=>window.ids);
 const flag=id=>page.locator(`#tree .row[data-id="${id}"] [data-outline-navigation="due"]`);

 // Outline (calm rows): one date per row. A passed Due date wins (red ⚑), then the next Scheduled date, then a
 // coming Due date (amber today or tomorrow); the other dates are in the tooltip.
 const when=id=>page.locator(`#tree .row[data-id="${id}"] .outlineWhen`);
 assert.equal(await page.locator(`#tree .row[data-id="${ids.report}"] .outlineWhen`).getAttribute('data-outline-navigation'),'calendar');
 assert.equal((await when(ids.report).innerText()).trim(),'Today','the next Scheduled day');
 assert.match(await when(ids.report).getAttribute('data-tip'),/Scheduled: 30\/11\/2026, 01\/12\/2026\nDue: 04\/12\/2026/);
 assert.equal((await when(ids.invoice).innerText()).trim(),'⚑ Today');
 assert.match(await flag(ids.invoice).getAttribute('class'),/due-soon/,'due today is amber');
 assert.equal((await when(ids.tax).innerText()).trim(),'⚑ 25 Nov');
 assert.match(await flag(ids.tax).getAttribute('class'),/due-overdue/,'past due is red');
 assert.equal(await flag(ids.tax).getAttribute('data-tip'),'Due: 25/11/2026 · overdue');
 assert.equal((await when(ids.later).innerText()).trim(),'⚑ Fri');
 assert.equal(await when(ids.done).count(),0,'finished Todos show no due date');
 assert.equal(await when(ids.plain).count(),0);
 const color=id=>when(id).evaluate(b=>getComputedStyle(b).color);
 assert.notEqual(await color(ids.tax),await color(ids.report));
 assert.notEqual(await color(ids.invoice),await color(ids.report));
 assert.notEqual(await color(ids.invoice),await color(ids.tax));
 console.log('PASS Outline flag, colours, tooltip and columns');

 // Calendar: the Due strip under the days, items as ordinary Todos, at most three a day.
 await evalp(()=>{showCalendar();jumpToDate('2026-11-30')});
 const week='[data-week="2026-11-30"]';
 const strip=await page.locator(week).evaluate(row=>{
  const days=[...row.querySelectorAll('.day')].filter(d=>getComputedStyle(d).display!=='none').map(d=>d.getBoundingClientRect());
  const cells=[...row.querySelectorAll('.dueCell')].filter(d=>getComputedStyle(d).display!=='none').map(d=>d.getBoundingClientRect());
  const flag=row.querySelector('.dueFlag').getBoundingClientRect(),num=row.querySelector('.weeknum').getBoundingClientRect();
  return {cells:cells.length,below:cells.every(c=>c.top>=days[0].bottom),columns:cells.every((c,i)=>Math.abs(c.left-days[i].left)<1&&Math.abs(c.width-days[i].width)<1),flagColumn:Math.abs(flag.left-num.left)<1&&flag.top>=days[0].bottom,label:row.querySelector('.dueFlag').textContent.trim()};
 });
 assert.deepEqual(strip,{cells:5,below:true,columns:true,flagColumn:true,label:''});
 const dueTitles=date=>page.locator(`${week} .dueCell[data-due-day="${date}"] .dueChip`).allTextContents();
 assert.deepEqual(await dueTitles('2026-11-30'),['Pay invoice']);
 assert.equal(await page.locator(`${week} .dueChip .itemMarker`).first().locator('svg circle').count()>0,true,'a Todo circle');
 assert.equal(await page.locator(`${week} .dueChip svg path[d^="M6.5 20.5"]`).count(),0,'no flags in the Calendar');
 assert.deepEqual((await dueTitles('2026-12-04')).length,3,'at most three a day');
 assert.equal(await page.locator(`${week} .dueCell[data-due-day="2026-12-04"] .hiddenDayItems`).textContent(),'···');
 assert.deepEqual(await dueTitles('2026-12-02'),['Book venue'],'scheduled and due the same day: in both');
 assert.equal(await page.locator(`${week} .day[data-date="2026-12-02"] [data-cal-drag-item="${ids.venue}"]`).count(),1);
 assert.equal(await page.locator('[data-week="2026-11-23"] .dueChip').count(),1,'the overdue Tax form stays on its day');
 assert.equal(await page.locator('[data-week="2026-12-07"] .dueCell').count(),0,'no strip in weeks without due items');
 // The week's +/− shows everything, due and scheduled; there is no separate "+N" button.
 await evalp(()=>{for(let n=0;n<6;n++){const i=createItem(db,'Todo');i.title='Busy '+n;i.scheduledDates=['2026-12-03']}expandedWeeks.clear();renderCalendar()});
 assert.equal(await page.locator(`${week} .day[data-date="2026-12-03"] .chip`).count(),5);
 assert.equal(await page.locator(`${week} .day[data-date="2026-12-03"] .hiddenDayItems`).evaluate(e=>[e.tagName,e.textContent]).then(x=>x.join(' ')),'SPAN ···');
 assert.equal(await page.locator('#calendarBody button.hiddenDayItems').count(),0);
 await page.locator(`${week} [data-expand-week]`).click();
 assert.equal((await dueTitles('2026-12-04')).length,4);assert.equal(await page.locator(`${week} .day[data-date="2026-12-03"] .chip`).count(),6);
 await page.locator(`${week} [data-expand-week]`).click();
 assert.equal((await dueTitles('2026-12-04')).length,3);
 // Due items line up with the scheduled items above them.
 const lefts=await page.evaluate(id=>[document.querySelector(`.day[data-date="2026-12-02"] [data-cal-drag-item="${id}"]`),document.querySelector(`.dueChip[data-due-item="${id}"]`)].map(e=>Math.round(e.querySelector('.itemMarker').getBoundingClientRect().left)),ids.venue);
 assert.equal(lefts[0],lefts[1]);
 console.log('PASS Due strip layout, alignment, limits, ellipsis and week +/−');

 // Clicking a due item highlights its scheduled days, like a Milestone; clicking again clears it.
 const dueChip=(id,date)=>page.locator(`.dueChip[data-due-item="${id}"][data-due-date="${date}"]`);
 await dueChip(ids.report,'2026-12-04').click();
 assert.equal(await page.locator('.chip.due-related').count(),2);
 assert.equal(await evalp(()=>selected),ids.report);
 assert.equal(await dueChip(ids.report,'2026-12-04').getAttribute('aria-pressed'),'true');
 await dueChip(ids.report,'2026-12-04').click();
 assert.equal(await page.locator('.chip.due-related').count(),0);
 // The Outline's ⚑ date opens the due day in the Calendar with the item highlighted.
 await evalp(()=>{setView('outline');render()});
 // (A Todo whose row shows its Due date: with a Scheduled date the row shows that, and opens the Calendar.)
 await flag(ids.invoice).click();
 await page.waitForFunction(id=>dueSelection===id&&calendarSelectionDate==='2026-11-30',ids.invoice);
 // Escape clears the highlight, as it does for a Milestone.
 await page.keyboard.press('Escape');
 assert.equal(await evalp(()=>dueSelection),null);assert.equal(await page.locator('.chip.due-related').count(),0);
 console.log('PASS due selection, Escape and Outline flag navigation');

 // Settings: always, never, or only weeks with due items.
 await evalp(()=>{setDueStripMode('always')});
 assert.ok(await page.locator('[data-week="2026-12-07"] .dueCell').count()>0);
 await evalp(()=>{setDueStripMode('never')});
 assert.equal(await page.locator('#calendarBody .dueCell').count(),0);
 await evalp(()=>{setDueStripMode('auto')});
 assert.equal(await evalp(()=>db.settings.dueStrip),undefined);
 console.log('PASS Due strip setting');

 // Dragging: into a Due box sets the due date; between Due boxes moves it; from the strip to a day schedules it.
 const transfer=await page.evaluateHandle(()=>new DataTransfer());
 await evalp(id=>{draggedItemId=id;draggedItemIds=[id]},ids.plain);
 await page.locator(`${week} .dueCell[data-due-day="2026-12-01"]`).dispatchEvent('drop',{dataTransfer:transfer});
 assert.equal(await evalp(id=>itemById(db,id).dueDate,ids.plain),'2026-12-01');
 await dueChip(ids.plain,'2026-12-01').dispatchEvent('dragstart',{dataTransfer:transfer});
 await page.locator(`${week} .dueCell[data-due-day="2026-12-02"]`).dispatchEvent('drop',{dataTransfer:transfer});
 assert.equal(await evalp(id=>itemById(db,id).dueDate,ids.plain),'2026-12-02');
 await dueChip(ids.plain,'2026-12-02').dispatchEvent('dragstart',{dataTransfer:transfer});
 await page.locator(`${week} .day[data-date="2026-12-01"]`).dispatchEvent('drop',{dataTransfer:transfer});
 assert.deepEqual(await evalp(id=>[itemById(db,id).scheduledDates,itemById(db,id).dueDate],ids.plain),[['2026-12-01'],'2026-12-02'],'scheduled, due date kept');
 await evalp(()=>{dueDraggedId=null;draggedItemId=null});
 // A scheduled chip dropped in a Due box gets that due date and keeps its days.
 await page.locator(`${week} .day[data-date="2026-12-01"] [data-cal-drag-item="${ids.plain}"]`).dispatchEvent('dragstart',{dataTransfer:transfer});
 await page.locator(`${week} .dueCell[data-due-day="2026-12-04"]`).dispatchEvent('drop',{dataTransfer:transfer});
 assert.deepEqual(await evalp(id=>[itemById(db,id).scheduledDates,itemById(db,id).dueDate],ids.plain),[['2026-12-01'],'2026-12-04']);
 // Ctrl/Cmd+Shift while dropping on a day sets the due date instead of scheduling.
 await evalp(id=>{draggedItemId=id;draggedItemIds=[id]},ids.plain);
 await page.locator(`${week} .day[data-date="2026-12-03"]`).dispatchEvent('drop',{dataTransfer:transfer,ctrlKey:true,shiftKey:true});
 assert.deepEqual(await evalp(id=>[itemById(db,id).scheduledDates,itemById(db,id).dueDate],ids.plain),[['2026-12-01'],'2026-12-03']);
 await evalp(id=>{draggedItemId=id;draggedItemIds=[id]},ids.plain);
 await page.locator(`${week} .day[data-date="2026-12-02"]`).dispatchEvent('drop',{dataTransfer:transfer,metaKey:true,shiftKey:true});
 assert.equal(await evalp(id=>itemById(db,id).dueDate,ids.plain),'2026-12-02');
 // Notes and repeating Todos have no due date.
 await evalp(id=>{draggedItemId=id;draggedItemIds=[id]},ids.note);
 await page.locator(`${week} .dueCell[data-due-day="2026-12-01"]`).dispatchEvent('drop',{dataTransfer:transfer});
 assert.equal(await evalp(id=>itemById(db,id).dueDate,ids.note),undefined);
 // Undo restores the previous due date.
 await evalp(()=>undo());
 assert.equal(await evalp(id=>itemById(db,id).dueDate,ids.plain),'2026-12-03');
 console.log('PASS dragging into and between Due boxes, to days and with Ctrl/Cmd+Shift');

 // A Todo dropped on a week number becomes a Milestone in that week.
 await evalp(id=>{draggedItemId=id;draggedItemIds=[id]},ids.plain);
 await page.locator(`${week}>.weeknum`).dispatchEvent('drop',{dataTransfer:transfer});
 assert.deepEqual(await evalp(id=>itemById(db,id).milestone,ids.plain),{targetWeek:'2026-W49'});
 assert.equal(await evalp(id=>itemById(db,id).dueDate,ids.plain),'2026-12-03','its due date stays');
 await evalp(id=>{draggedItemId=id;draggedItemIds=[id]},ids.note);
 await page.locator(`${week}>.weeknum`).dispatchEvent('drop',{dataTransfer:transfer});
 assert.equal(await evalp(id=>itemById(db,id).milestone??null,ids.note),null);
 console.log('PASS week number drop makes a Milestone');

 // Side panel: a Due field for Todos, not for Notes or repeating Todos.
 await evalp(id=>{setView('outline');edit(id)},ids.later);
 await page.waitForFunction(()=>!$('dueDateBox').classList.contains('hidden'));
 const dueText=page.locator('#dueDateBox .dayFirstText');
 assert.equal(await dueText.inputValue(),'04/12/2026');
 await dueText.fill('10/12/2026');await dueText.press('Enter');
 assert.equal(await evalp(id=>itemById(db,id).dueDate,ids.later),'2026-12-10');
 await dueText.fill('');await dueText.press('Enter');await dueText.blur();
 assert.equal(await evalp(id=>'dueDate' in itemById(db,id),ids.later),false,'clearing removes it');
 await evalp(id=>edit(id),ids.note);assert.equal(await page.locator('#dueDateBox').evaluate(e=>e.classList.contains('hidden')),true);
 await evalp(id=>edit(id),ids.repeat);assert.equal(await page.locator('#dueDateBox').evaluate(e=>e.classList.contains('hidden')),true);
 console.log('PASS side panel Due field');

 // Group by due date: earliest first, then no due date, repeating Todos and Notes (the Done Todo is hidden).
 await evalp(()=>{setView('outline');db.settings.groupBy='due';render()});
 const heads=await page.locator('#tree .outlineGroupHead .groupHeadTitle').allTextContents();
 assert.deepEqual(heads,['25/11/2026','30/11/2026','02/12/2026','03/12/2026','04/12/2026','No due date','Repeating Todos','Notes']);
 console.log('PASS Group by due date');

 // !date in a title sets the due date (@date still schedules).
 await evalp(id=>{db.settings.groupBy='';edit(id)},ids.third);
 const title=page.locator('#editorTitle');await title.click();await title.press('End');
 await title.pressSequentially(' !tomorrow');
 assert.match(await page.locator('#dateSuggestions').textContent(),/Due · 01\/12\/2026/);
 await title.press('Enter');
 assert.deepEqual(await evalp(id=>[itemById(db,id).title.trim(),itemById(db,id).dueDate],ids.third),['Insurance form','2026-12-01']);
 await title.pressSequentially(' @tomorrow');await title.press('Enter');
 assert.deepEqual(await evalp(id=>[itemById(db,id).dueDate,itemById(db,id).scheduledDates],ids.third),['2026-12-01',['2026-12-01']]);
 await evalp(id=>edit(id),ids.note);await title.click();await title.press('End');await title.pressSequentially(' !tomorrow');
 assert.equal(await page.locator('#dateSuggestions').isHidden(),true,'Notes have no due date');
 await title.fill('A note');await title.press('Escape');
 console.log('PASS !date in titles');

 // Real mouse drags from the Outline: plain schedules, Cmd adds a day, Cmd+Shift sets the due date.
 // A due item's drag that never ended (its box was redrawn) must not change what a later drop does.
 await evalp(()=>{setView('outline');db.settings.groupBy='';const i=createItem(db,'Todo');i.title='Mouse drag';ids.mouse=i.id;render();showCalendar();jumpToDate('2026-11-30');dueDraggedId=ids.report;calendarDragDue=true});
 const mouse=await evalp(()=>ids.mouse),mod=await evalp(()=>IS_MAC?'Meta':'Control');
 const middle=async sel=>{const r=await page.locator(sel).first().boundingBox();return [r.x+r.width/2,r.y+r.height/2]};
 const mouseDrag=async(to,mods=[])=>{const [x1,y1]=await middle(`#tree .row[data-id="${mouse}"] .title`),[x2,y2]=await middle(to);
  for(const m of mods)await page.keyboard.down(m);
  await page.mouse.move(x1,y1);await page.mouse.down();await page.mouse.move(x1+10,y1+4,{steps:3});await page.mouse.move(x2,y2,{steps:12});await page.mouse.up();
  for(const m of mods)await page.keyboard.up(m);await page.waitForTimeout(100)};
 const dates=()=>evalp(id=>[itemById(db,id).scheduledDates,itemById(db,id).dueDate||null],mouse);
 await mouseDrag(`${week} .day[data-date="2026-12-01"] .daynum`);
 assert.deepEqual(await dates(),[['2026-12-01'],null],'a plain drop schedules');
 await mouseDrag(`${week} .day[data-date="2026-12-03"] .daynum`,[mod]);
 assert.deepEqual(await dates(),[['2026-12-01','2026-12-03'],null],'Cmd adds a day');
 await mouseDrag(`${week} .day[data-date="2026-12-04"] .daynum`,[mod,'Shift']);
 assert.deepEqual(await dates(),[['2026-12-01','2026-12-03'],'2026-12-04'],'Cmd+Shift sets the due date');
 // Onto a day it's already scheduled on, with Shift pressed only after the drag began: still the due date.
 {const [x1,y1]=await middle(`#tree .row[data-id="${mouse}"] .title`),[x2,y2]=await middle(`${week} .day[data-date="2026-12-01"] .daynum`);
  await page.keyboard.down(mod);await page.mouse.move(x1,y1);await page.mouse.down();await page.mouse.move(x1+10,y1+4,{steps:3});
  await page.keyboard.down('Shift');await page.mouse.move(x2,y2,{steps:12});await page.mouse.up();await page.keyboard.up('Shift');await page.keyboard.up(mod);await page.waitForTimeout(100)}
 assert.deepEqual(await dates(),[['2026-12-01','2026-12-03'],'2026-12-01'],'same day, late Shift');
 console.log('PASS mouse drags from the Outline');

 // Saved and loaded with the library.
 const copy=await evalp(()=>{const c=structuredClone(db);validateDatabase(c);return c.items.find(i=>i.id===ids.report).dueDate});
 assert.equal(copy,'2026-12-04');
 await assert.rejects(evalp(()=>{const c=structuredClone(db);c.items[0].dueDate='04/12/2026';validateDatabase(c)}),/Invalid due date/);
 assert.deepEqual(errors,[]);
 console.log('PASS validation');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
