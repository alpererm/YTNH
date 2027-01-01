// Tasks written in a note stay out of the Outline until its button shows them; the Planned / Unplanned filter.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const engines=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await engines[process.env.BROWSER_ENGINE||'chromium'].launch({headless:true}),errors=[];
 const p=await browser.newPage({viewport:{width:1400,height:850}});p.on('pageerror',e=>errors.push(e.message));
 await p.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const settle=()=>p.waitForTimeout(120),rows=()=>p.evaluate(()=>[...document.querySelectorAll('#tree .row .title')].map(x=>x.textContent.trim()));
 const test=async(name,run)=>{await run();await settle();assert.deepEqual(errors,[],name);console.log('PASS '+name)};
 await p.evaluate(()=>{
  autosaveEnabled=false;installDatabase(createEmptyDatabase());const t=today(),all=window.ids={};
  const add=(title,parent,f=()=>{},type='Todo')=>{const i=createItem(db,type,parent?all[parent]:null);i.title=title;all[title]=i.id;f(i);touch(db,i);return i};
  const write=(host,...names)=>{itemById(db,all[host]).content=names.map(n=>'- '+inlineTodoMarkup(all[n],uuid(),n)).join('\n')};
  add('Minutes',null,()=>{},'Note');add('plain','Minutes');add('dated','Minutes',i=>{i.scheduledDates=[t]});add('with text','Minutes',i=>{i.content='more'});add('with items','Minutes');add('below','with items');
  write('Minutes','plain','dated','with text','with items');
  add('By hand',null);add('Lone note',null,()=>{},'Note');add('only one','Lone note');write('Lone note','only one');
  add('Site',null,i=>{i.target={startMonth:t.slice(0,7),endMonth:t.slice(0,7)}});add('project task','Site',i=>{i.content='long text'});add('inside','project task');add('due task','Site',i=>{i.dueDate=whenShift(t,3)});
  closeRightEditor();selected=null;render()});await settle();
 await test('hidden at first: Tasks in notes, and every Task of a Project',async()=>{
  assert.deepEqual(await rows(),['Site','Minutes','with text','with items','below','By hand','Lone note']);
  assert.equal(await p.evaluate(()=>!!document.querySelector(`#tree .row[data-id="${ids['Lone note']}"] .outlineChevron:not(.hidden)`)),false,'no arrow on a note whose only Tasks are hidden');
  assert.match(await p.evaluate(()=>document.querySelector(`#tree .row[data-id="${ids.Minutes}"]`).textContent),/0\/5/);
  assert.equal(await p.locator('.osTasks').count(),0);
 });
 await test('the button, the shortcut and Show in Outline',async()=>{
  const all=['Site','project task','inside','due task','Minutes','plain','dated','with text','with items','below','By hand','Lone note','only one'];
  await p.click('#outlineTasksButton');await settle();assert.deepEqual(await rows(),all);
  assert.equal(await p.getAttribute('#outlineTasksButton','aria-pressed'),'true');
  await p.evaluate(()=>document.activeElement.blur());await p.keyboard.press('Alt+Shift+I');await settle();assert.equal((await rows()).includes('plain'),false);
  await p.evaluate(()=>{selected=ids.plain;outlineRevealId=ids.plain;renderTree()});assert.ok((await rows()).includes('plain'));
  await p.evaluate(()=>{selected=null;outlineRevealId=null;renderTree()});
  // Mentioned in a note but kept elsewhere: it stays in its own place.
  await p.evaluate(()=>{const n=itemById(db,ids.Minutes);window.was=n.content;n.content+='\n- '+inlineTodoMarkup(ids['By hand'],uuid(),'By hand');touch(db,n);render()});assert.ok((await rows()).includes('By hand'));
  await p.evaluate(()=>{const n=itemById(db,ids.Minutes);n.content=was;touch(db,n);render()});
  // A Task no longer written in the note has no other place, so it is listed.
  await p.evaluate(()=>{const n=itemById(db,ids['Lone note']);window.kept=n.content;n.content='';touch(db,n);render()});assert.ok((await rows()).includes('only one'));
  await p.evaluate(()=>{const n=itemById(db,ids['Lone note']);n.content=kept;touch(db,n);render()});
 });
 await test('Unplanned and Planned show hidden Tasks; the Calendar stays complete',async()=>{
  await p.evaluate(()=>{setView('calendar');showCalendar()});const chips=()=>p.evaluate(()=>[...document.querySelectorAll('#calendarBody .calendarItemTitle')].map(x=>x.textContent).sort());const before=await chips();assert.ok(before.includes('dated'));
  await p.click('#filtersToggle');await p.check('[data-plan-filter=unplanned]');await settle();
  assert.deepEqual(await rows(),['Site','project task','inside','Minutes','plain','with text','with items','below','By hand','Lone note','only one']);
  assert.deepEqual(await chips(),before);assert.equal(await p.getAttribute('#outlineTasksButton','aria-disabled'),'true');
  await p.evaluate(()=>{moveDatesOf([ids.plain],{to:today(),label:'to today'})});await settle();assert.equal((await rows()).includes('plain'),false,'a planned Task leaves the list');
  await p.check('[data-plan-filter=planned]');await settle();assert.equal(await p.isChecked('[data-plan-filter=unplanned]'),false);
  assert.deepEqual(await rows(),['Site','due task','Minutes','plain','dated']);
  assert.match(await p.textContent('#activeFilterChips'),/Planned/);await p.click('#activeFilterChips button');await settle();
  assert.equal(await p.evaluate(()=>planFilter()),'');assert.equal((await rows()).includes('dated'),false);
  await p.check('[data-status-filter="Todo"]');await settle();assert.ok((await rows()).includes('dated'),'a status filter shows them too');
  await p.evaluate(()=>clearAllFilters());
 });
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
