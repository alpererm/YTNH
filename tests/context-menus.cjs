// Right-click menus: the item menu's status row and submenus, New in the Outline, and the Calendar's day
// and week-number menus that create items.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1400,height:950},timezoneId:'Europe/Amsterdam'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-07T12:00:00+01:00')});
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const evalp=(fn,arg)=>page.evaluate(fn,arg);
 await evalp(()=>{installDatabase(createEmptyDatabase());autosaveEnabled=false;
  const t=createItem(db,'Todo');t.title='Write plan';t.scheduledDates=['2026-12-08'];const n=createItem(db,'Note');n.title='Ideas';
  window.ids={t:t.id,n:n.id};render();showCalendar()});
 const ids=await evalp(()=>window.ids);
 const menu=()=>page.locator('.planMenu:not(.planSubmenu)'),sub=()=>page.locator('.planSubmenu');
 const labels=async loc=>(await loc.locator(':scope > button, :scope > .menuStatusRow > button').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label')||(b.querySelector('span')?.textContent??b.textContent).trim())));

 // Item menu: status row first, then Open, Show in, New, Dates; destructive last.
 await page.locator(`#tree .row[data-id="${ids.t}"] .title`).click({button:'right'});
 const top=await labels(menu());
 assert.deepEqual(top.slice(0,5),['Todo','Done','Waiting for','On hold','Cancelled'],top.join('|'));
 assert.deepEqual(top.slice(5),['Open','Show in Calendar','New','Dates','What comes before this…','What comes after this…','Pin to top','Move to…','Copy link','Archive…','Delete…']);
 assert.equal(await menu().locator('.menuStatusRow button.on').getAttribute('aria-label'),'Todo');
 // Each status icon has a tooltip with its name, shown above the menu.
 await menu().locator('.menuStatusRow button[aria-label="Done"]').hover();
 await page.waitForFunction(()=>!$('formatTooltip').classList.contains('hidden'));
 assert.match(await page.locator('#formatTooltip').textContent(),/^Done(⌘↩|Ctrl\+Enter)$/); // with its shortcut
 assert.ok(await page.evaluate(()=>{const t=$('formatTooltip').getBoundingClientRect();return document.elementFromPoint(t.left+t.width/2,t.top+t.height/2)?.closest('#formatTooltip')||getComputedStyle($('formatTooltip')).pointerEvents==='none'}));
 await menu().locator('.menuStatusRow button[aria-label="Waiting for"]').hover();
 await page.waitForFunction(()=>$('formatTooltip').textContent==='Waiting for');
 await page.mouse.move(5,5);
 // Keyboard: Down from the status row goes to Open; Right on New opens its submenu.
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
 assert.equal(await evalp(()=>document.activeElement.querySelector('span').textContent),'New');
 await page.keyboard.press('ArrowRight');
 assert.deepEqual(await labels(sub()),['Note','Task','Heading','Child Note','Child Task','Milestone…','Project…'].map((l,i)=>i<3?l+' below':l).map(l=>l));
 await page.keyboard.press('ArrowLeft');assert.equal(await sub().count(),0);
 await page.keyboard.press('Escape');assert.equal(await menu().count(),0);
 // Status from the row.
 await page.locator(`#tree .row[data-id="${ids.t}"] .title`).click({button:'right'});
 await menu().locator('.menuStatusRow button[aria-label="Waiting for"]').click();
 assert.equal(await evalp(id=>itemById(db,id).status,ids.t),'Waiting for');
 // New ▸ Milestone… creates a Todo below planned for this week.
 await page.locator(`#tree .row[data-id="${ids.n}"] .title`).click({button:'right'});
 await menu().getByRole('menuitem',{name:'New'}).hover();await sub().getByRole('menuitem',{name:'Milestone…'}).click();
 await page.keyboard.type('Launch');await page.keyboard.press('Enter');
 assert.deepEqual(await evalp(()=>{const i=activeItems(db).find(x=>x.title==='Launch');return [i.type,i.milestone?.targetWeek]}),['Todo','2026-W50']);
 // Dates ▸ Set due date… uses the date picker.
 await page.locator(`#tree .row[data-id="${ids.t}"] .title`).click({button:'right'});
 await menu().getByRole('menuitem',{name:'Dates'}).click();await sub().getByRole('menuitem',{name:'Set due date…'}).click();
 await page.locator('.toolbarDatePopup').waitFor();await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
 assert.equal(await evalp(id=>itemById(db,id).dueDate,ids.t),'2026-12-08');

 // Calendar: an empty part of a day.
 await evalp(()=>{showCalendar();renderCalendar()});
 const day=page.locator('#calendarBody .day[data-date="2026-12-09"]');
 const box=await day.boundingBox();await page.mouse.click(box.x+box.width-6,box.y+box.height-6,{button:'right'});
 assert.deepEqual(await labels(menu()),['New Task on 9 Dec','New Note on 9 Dec','New Task due 9 Dec','Show this day in Outline','Move unfinished to tomorrow']);
 await menu().getByRole('menuitem',{name:'New Task on 9 Dec'}).click();await page.keyboard.type('Call bank');await page.keyboard.press('Enter');
 assert.deepEqual(await evalp(()=>activeItems(db).find(x=>x.title==='Call bank').scheduledDates),['2026-12-09']);
 // A day's "New Todo due" makes a Todo due that day, shown in the day with its flag.
 const d10=page.locator('#calendarBody .day[data-date="2026-12-10"]');const cb=await d10.boundingBox();
 await page.mouse.click(cb.x+cb.width-6,cb.y+cb.height-6,{button:'right'});
 await menu().getByRole('menuitem',{name:'New Task due 10 Dec'}).click();await page.keyboard.type('Renew passport');await page.keyboard.press('Enter');
 assert.deepEqual(await evalp(()=>{const i=activeItems(db).find(x=>x.title==='Renew passport');return [i.dueDate,i.scheduledDates||[]]}),['2026-12-10',[]]);
 assert.equal(await d10.locator('.dueChip .dueMark').count(),1);
 // The week number.
 await page.locator('#calendarBody .weekrow[data-week="2026-12-14"] > .weeknum strong').click({button:'right'});
 assert.equal((await labels(menu()))[0],'New Milestone in W51');
 await page.keyboard.press('Escape');
 assert.deepEqual(errors,[]);await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
