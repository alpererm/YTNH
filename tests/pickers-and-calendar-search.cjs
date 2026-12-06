// One date picker everywhere (month and year overviews, Today, keys), item menus at the cursor for
// [, !< and >>, and search/zoom dimming the Calendar while Filters hide.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 const p=await browser.newPage({viewport:{width:1400,height:950}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const evalp=(fn,arg)=>p.evaluate(fn,arg);
 await evalp(()=>{installDatabase(createEmptyDatabase());autosaveEnabled=false;db.settings.hideWeekends=false;
  const project=createItem(db,'Note');project.title='Project X';
  const passport=createItem(db,'Todo',project.id);passport.title='Renew passport';passport.scheduledDates=[today()];
  const other=createItem(db,'Todo');other.title='Water plants';other.scheduledDates=[today()];
  const done=createItem(db,'Todo');done.title='Filed taxes';done.status='Done';done.scheduledDates=[today()];
  const todo=createItem(db,'Todo');todo.title='Pay';const note=createItem(db,'Note');note.title='Meeting notes';
  window.ids={project:project.id,passport:passport.id,other:other.id,done:done.id,todo:todo.id,note:note.id};render()});
 const ids=await evalp(()=>ids),todayIso=await evalp(()=>today());

 // Every date field opens YTNH's picker: the month title opens the months, the year opens the years.
 await evalp(id=>edit(id),ids.todo);
 const popup=p.locator('.toolbarDatePopup');
 await p.locator('#dueDateBox .dayPickerGlyph').click();await popup.waitFor();
 assert.equal(await popup.locator('.titleCalGrid [data-pick-date]').count(),42);
 await popup.locator('.calTitle').click();
 assert.equal(await popup.locator('[data-cal-pick-month]').count(),12);
 await popup.locator('.calTitle').click();
 assert.equal(await popup.locator('[data-cal-pick-year]').count(),12);
 await popup.locator('[data-cal-pick-year="2028"]').click();await popup.locator('[data-cal-pick-month="2028-03"]').click();
 assert.match(await popup.locator('.calTitle').textContent(),/March 2028/);
 await popup.locator('[data-pick-date="2028-03-15"]').click();
 assert.equal(await evalp(id=>itemById(db,id).dueDate,ids.todo),'2028-03-15');
 // Keys: Shift+Page Down moves a year, Escape leaves an overview before closing; Today picks today.
 await p.locator('#dueDateBox .dayPickerGlyph').click();await popup.waitFor();
 await p.keyboard.press('Shift+PageDown');assert.match(await popup.locator('.calTitle').textContent(),/March 2029/);
 await p.keyboard.press('PageUp');assert.match(await popup.locator('.calTitle').textContent(),/February 2029/);
 await popup.locator('.calTitle').click();await p.keyboard.press('ArrowRight');assert.equal(await popup.locator('[data-cal-pick-month].active').getAttribute('data-cal-pick-month'),'2029-03');
 await p.keyboard.press('Escape');assert.equal(await popup.locator('.titleCalGrid').count(),1,'Escape returns to the days');
 await popup.locator('.calToday').click();
 assert.equal(await evalp(id=>itemById(db,id).dueDate,ids.todo),todayIso);
 // Scheduled uses the same picker.
 await p.locator('.scheduledDateBox:not(.dueDateBox) .dayPickerGlyph').click();await popup.waitFor();
 await popup.locator('.calToday').click();
 assert.deepEqual(await evalp(id=>itemById(db,id).scheduledDates,ids.todo),[todayIso]);
 // Jump to Date and the @ suggestions in titles have the same overviews.
 await evalp(()=>{showCalendar();openJumpToDate()});
 await p.locator('#jumpDateCalendar .calTitle').click();assert.equal(await p.locator('#jumpDateCalendar [data-cal-pick-month]').count(),12);
 await p.keyboard.press('Escape');assert.equal(await p.locator('#jumpDateCalendar .titleCalGrid').count(),1);
 await p.keyboard.press('Escape');assert.equal(await p.locator('#modalbg').evaluate(e=>e.classList.contains('open')),false);
 await evalp(id=>edit(id),ids.todo);
 const title=p.locator('#editorTitle');await title.click();await title.press('End');await title.pressSequentially(' @');
 await p.locator('#dateSuggestions .calTitle').click();
 assert.equal(await p.locator('#dateSuggestions [data-cal-pick-month]').count(),12);
 await title.press('Escape');await title.fill('Pay');
 console.log('PASS one date picker with month and year overviews, Today and keys');

 // [ inside an inline Todo, !< and >> open the item menu at the cursor.
 await evalp(id=>{edit(id);focusBodyStart()},ids.note);
 const menu=p.locator('#caretPopover');
 await p.keyboard.type('Call <Call supplier [proj');
 assert.equal(await menu.locator('.caretPopoverTitle').textContent(),'Parent of the new Todo');
 assert.equal(await menu.locator('.caretPopoverItem[aria-selected="true"] > span:not(.itemMarker)').evaluate(s=>s.firstChild.textContent),'Project X');
 await p.keyboard.press('Enter');await p.keyboard.type('>');
 assert.deepEqual(await evalp(()=>{const i=db.items.at(-1);return [i.title,itemById(db,i.parentId)?.title]}),['Call supplier','Project X']);
 await p.keyboard.type(' !<pass');
 assert.equal(await menu.locator('.caretPopoverTitle').textContent(),'Reference a Todo');
 assert.match(await menu.locator('.caretPopoverHint').first().textContent(),/Todo · Project X/);
 await p.keyboard.press('Enter');
 assert.ok(await evalp(id=>[...document.querySelectorAll('#richEditor .inlineTodo')].some(e=>e.dataset.inlineTodo===id),ids.passport));
 await title.click();await title.press('End');await title.pressSequentially(' >>proj');
 assert.equal(await menu.locator('.caretPopoverTitle').textContent(),'Move under…');
 await title.press('Enter');
 assert.deepEqual(await evalp(id=>[itemById(db,id).title.trim(),itemById(db,itemById(db,id).parentId)?.title],ids.note),['Meeting notes','Project X']);
 // Escape closes the menu and leaves the text. While a menu is open, macOS corrections are paused on that field.
 const corrections=sel=>p.locator(sel).evaluate(e=>[e.getAttribute('spellcheck'),e.getAttribute('autocorrect')]);
 const before=await corrections('#editorTitle');
 await title.press('End');await title.pressSequentially(' >>');
 assert.deepEqual(await corrections('#editorTitle'),['false','off']);
 await title.press('Escape');
 assert.deepEqual(await corrections('#editorTitle'),before,'restored when the menu closes');
 await evalp(id=>{edit(id);focusBodyStart()},ids.note);await p.keyboard.type('x [[');
 assert.deepEqual(await corrections('#richEditor'),['false','off']);await p.keyboard.press('Escape');
 assert.deepEqual(await corrections('#richEditor'),['true',null]);
 for(const sel of ['#search','#tagInput'])assert.deepEqual(await corrections(sel),['false','off'],sel);
 assert.equal(await menu.isHidden(),true);await title.fill('Meeting notes');await title.press('Tab');
 console.log('PASS item menus at the cursor for [, !< and >>');

 // Search and zoom dim the Calendar; Filters hide.
 await evalp(()=>{setView('outline');showCalendar();jumpToDate(today())});
 const chip=id=>p.locator(`#calendarBody .chip[data-cal-drag-item="${id}"]`).first();
 await evalp(()=>{$('search').value='passport';$('search').dispatchEvent(new Event('input',{bubbles:true}));renderCalendar()});
 assert.equal(await chip(ids.other).count(),1,'not hidden by search');
 assert.equal(await chip(ids.other).evaluate(e=>e.classList.contains('searchDim')),true,'dimmed by search');
 assert.equal(await chip(ids.passport).evaluate(e=>e.classList.contains('searchDim')),false);
 await evalp(()=>{$('search').value='';$('search').dispatchEvent(new Event('input',{bubbles:true}));renderCalendar()});
 assert.equal(await chip(ids.other).evaluate(e=>e.classList.contains('searchDim')),false);
 await evalp(id=>{selected=id;zoomIntoBranch();renderCalendar()},ids.project);
 assert.equal(await chip(ids.other).evaluate(e=>e.classList.contains('searchDim')),true,'dimmed outside the zoomed branch');
 await evalp(()=>{zoomOutBranch();renderCalendar()});
 assert.equal(await chip(ids.other).evaluate(e=>e.classList.contains('searchDim')),false);
 await evalp(()=>{$('showDone').checked=false;$('showDone').dispatchEvent(new Event('change'));renderCalendar()});
 assert.equal(await chip(ids.done).count(),0,'Filters still hide');
 await evalp(()=>{$('search').value='status:Done';$('search').dispatchEvent(new Event('input',{bubbles:true}));renderCalendar()});
 assert.equal(await chip(ids.other).evaluate(e=>e.classList.contains('searchDim')),true,'status: in the search dims other statuses');
 console.log('PASS search and zoom dim the Calendar, Filters hide');
 assert.deepEqual(errors,[]);
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
