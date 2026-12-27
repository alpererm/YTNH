// Calm pass (docs/design/calm.md): Properties show only what is set (Status, Scheduled, Due and Tags always), no
// weekends chip, Calendar starts at last week, quiet toolbars, row motion and the control limits.
const assert=require('node:assert/strict');const{webkit,chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});try{
 const p=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.clock.setFixedTime(new Date(2026,10,13,12)); // Friday 13 Nov 2026
 await p.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await p.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());db.settings.hideWeekends=false;window.ids={};
   const mk=(title,extra={},type='Todo')=>{const i=createItem(db,type);i.title=title;Object.assign(i,extra);ids[title]=i.id;return i};
   mk('Today',{scheduledDates:['2026-11-13']});mk('Tomorrow',{scheduledDates:['2026-11-14']});mk('Weekday',{scheduledDates:['2026-11-17']});
   mk('Later',{scheduledDates:['2026-12-28']});mk('Next year',{scheduledDates:['2027-01-05']});mk('Past',{scheduledDates:['2026-11-02']});
   mk('Plain');mk('Tagged',{explicitTags:['home']});mk('Two dates',{scheduledDates:['2026-11-13','2026-11-20']});
   render();showCalendar();centerCurrentWeekRow({now:true})});
 const ids=await p.evaluate(()=>ids),row=t=>p.locator(`#tree .row[data-id="${ids[t]}"]`);

 await p.evaluate(()=>{showCalendar();render()});
 assert.equal(await p.locator('[data-remove-filter="weekends"]').count(),0);
 assert.equal(await p.locator('#filtersToggle').getAttribute('data-active'),'false');

 // 3. The Calendar starts with last week as its first row.
 await p.evaluate(()=>{calendarMode='weeks';weekAnchor=new Date();renderCalendar()});await p.waitForTimeout(300);await p.evaluate(()=>centerCurrentWeekRow({now:true}));
 // When the rows are short, the 21 rendered weeks may end before last week can reach the top: then the
 // Calendar is scrolled to its end, with last week still above today's week.
 const first=await p.evaluate(()=>{const body=$('calendarBody'),head=body.querySelector('.weekheader').getBoundingClientRect().bottom;return {week:[...body.querySelectorAll('.weekrow')].find(r=>r.getBoundingClientRect().bottom>head+4)?.dataset.week,atEnd:body.scrollTop>=body.scrollHeight-body.clientHeight-1}});
 assert.ok(first.week==='2026-11-02'||first.atEnd&&first.week<'2026-11-02','last week is the first row: '+JSON.stringify(first));
 await p.setViewportSize({width:1440,height:600});await p.evaluate(()=>centerCurrentWeekRow({now:true}));
 assert.equal(await p.evaluate(()=>{const body=$('calendarBody'),head=body.querySelector('.weekheader').getBoundingClientRect().bottom;return [...body.querySelectorAll('.weekrow')].find(r=>r.getBoundingClientRect().bottom>head+4)?.dataset.week}),'2026-11-02','with room to scroll, last week is exactly the first row');
 await p.setViewportSize({width:1440,height:900});

 // 5. Toolbar icons rest quietly; Search stays full; pointing at the toolbar brings them up.
 await p.mouse.move(1000,800);await p.locator('#calendarBody').focus();await p.waitForTimeout(250);
 const opacity=sel=>p.locator(sel).evaluate(e=>Number(getComputedStyle(e).opacity));
 assert.ok(await opacity('#filtersToggle')<.6,'filters icon rests');assert.equal(await opacity('#outlineSearchButton'),1,'Search stays full');
 await p.locator('#filtersToggle').hover();await p.waitForTimeout(250);assert.equal(await opacity('#filtersToggle'),1);

 // 8. Control limits (docs/design/calm.md): Outline + Calendar.
 const count=()=>p.evaluate(()=>[...document.querySelectorAll('button,summary,select,input,[role=button]')].filter(x=>{for(let d=x.parentElement?.closest('details');d;d=d.parentElement?.closest('details'))if(!d.open&&!(x.tagName==='SUMMARY'&&x.parentElement===d))return false;const r=x.getBoundingClientRect(),st=getComputedStyle(x);return r.width>0&&r.height>0&&st.visibility!=='hidden'&&Number(st.opacity)>.5&&!x.closest('[hidden],.hidden,#tree,#pinnedOutline,#calendarBody')}).map(x=>x.id||x.getAttribute('aria-label')||x.className));
 await p.mouse.move(1000,800);await p.waitForTimeout(250);
 {const c=await count();assert.ok(c.length<=8,'Outline + Calendar shows at most 8 full-strength controls: '+c.join(', '))}

 // 1. Properties: Plan as, Status, Scheduled and Due for a plain Todo; the rest behind + Add property.
 await p.evaluate(id=>edit(id),ids.Plain);await p.waitForTimeout(50);
 const unset=()=>p.evaluate(()=>[['tags','.editorOptionBlock:has(#tagField)'],['repeat','#recurrenceBox'],['plan','#planBox'],['backlinks','#backlinksBox']].filter(([,s])=>document.querySelector(s)?.classList.contains('calmUnset')).map(([k])=>k));
 assert.deepEqual(await unset(),['repeat','backlinks']);
 for(const id of ['status','dueDateBox'])assert.equal(await p.locator('#'+id).isVisible(),true,id+' always shows');
 await p.mouse.move(700,800);await p.waitForTimeout(250);
 // 26 since Plan as (three choices) always shows below the title and + New… under the Outline.
 {const c=await count();assert.ok(c.length<=26,'a Task open shows at most 26 full-strength controls: '+c.join(', '))}
 await p.locator('#calmAddButton').click();
 assert.deepEqual(await p.locator('#calmAddMenu [data-calm-add]').evaluateAll(b=>b.map(x=>x.dataset.calmAdd)),['repeat']);
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.calmAdd),'repeat','the menu takes focus');
 await p.keyboard.press('Enter');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'repeatFrequency','Repeat is shown and focused');
 assert.deepEqual(await unset(),['backlinks']);await p.locator('#tagInput').click(); // Tags always shows
 await p.keyboard.type('garden');await p.keyboard.press('Enter');
 assert.deepEqual(await p.evaluate(id=>itemById(db,id).explicitTags,ids.Plain),['garden']);
 await p.evaluate(id=>edit(id),ids.Later);await p.waitForTimeout(100);assert.deepEqual(await unset(),['repeat','backlinks']);
 await p.locator('#calmAddButton').click();await p.keyboard.press('Escape');
 assert.equal(await p.locator('#calmAddMenu').isHidden(),true);assert.equal(await p.evaluate(()=>document.activeElement.id),'calmAddButton');
 // Another item starts calm again; a set value shows without asking.
 await p.evaluate(id=>edit(id),ids.Tagged);await p.waitForTimeout(50);
 assert.deepEqual(await unset(),['repeat','backlinks']);
 await p.evaluate(()=>revealProperty('repeat'));assert.equal(await p.evaluate(()=>document.activeElement.id),'repeatFrequency');

 // 7. Rows slide after a move; nothing moves with Reduce motion.
 const slide=()=>p.evaluate(id=>{selected=id;edit(id);$('down').click();return document.getAnimations().filter(a=>a.effect?.target?.classList?.contains('row')).length},ids.Today);
 await p.evaluate(()=>document.activeElement?.blur());
 assert.ok(await slide()>0,'moved rows slide');
 await p.emulateMedia({reducedMotion:'reduce'});await p.waitForTimeout(250);
 assert.equal(await slide(),0,'Reduce motion: no slide');

 assert.deepEqual(errors,[]);console.log('PASS calm pass: only set properties, + Add property, no weekends chip, Calendar from last week, quiet toolbars, row slide, control limits');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
