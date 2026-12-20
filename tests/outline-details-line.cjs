// The Outline's line under a title: the date (with the planned dot), Milestone week or Target, before/after signs and
// tags, left-aligned under the title; a row with none of them stays one line. In the columns view (⤢) the line leaves
// out what a shown column already says (When: date, week, Target; Order: signs; Tags: tags), and pinned rows keep all.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900},timezoneId:'Europe/Amsterdam'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-14T12:00:00+01:00')});
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{localStorage.removeItem('ytnh-outline-columns');localStorage.removeItem('ytnh-outline-column-widths');localStorage.setItem('ytnh-outline-tags','on')});
 await page.reload();
 await page.evaluate(()=>{
  autosaveEnabled=false;installDatabase(createEmptyDatabase());
  const mk=(t,x={})=>{const i=createItem(db,'Todo');i.title=t;Object.assign(i,x);return i};
  const a=mk('Book the hall',{scheduledDates:['2026-12-15'],explicitTags:['party']});
  const b=mk('Send invitations',{dueDate:'2026-12-18',milestone:{targetWeek:'2026-W51'}});
  const c=mk('Plain Todo');
  a.precedes=[b.id];
  window.ids={a:a.id,b:b.id,c:c.id};render();
 });
 const ids=await page.evaluate(()=>window.ids),row=id=>page.locator(`#tree .row[data-id="${id}"]`);
 const line=id=>row(id).locator('.outlineText>.outlineMetadata');
 // Normal Outline: everything on the line under the title, in order, left-aligned with it.
 assert.equal(await row(ids.a).locator(':scope>.outlineNavigation').count(),0,'no date at the right edge');
 assert.equal(await row(ids.a).locator('.outlineTitleLine .orderSigns').count(),0,'no signs after the title');
 assert.deepEqual(await line(ids.a).evaluate(m=>[...m.children].map(c=>c.className.split(' ')[0])),['outlineNavigation','orderSigns','tags']);
 assert.deepEqual(await line(ids.b).evaluate(m=>[...m.children].map(c=>c.className.split(' ')[0])),['outlineNavigation','outlineMilestone','orderSigns']);
 const left=await row(ids.a).evaluate(r=>Math.abs(r.querySelector('.outlineMetadata').getBoundingClientRect().left-r.querySelector('.title').getBoundingClientRect().left));
 assert.ok(left<2,'line starts under the title, off by '+left);
 assert.equal(await line(ids.c).count(),0,'a row with nothing to show stays one line');
 // The date still opens the Calendar.
 await line(ids.a).locator('.outlineWhen').click();await page.waitForFunction(()=>calendarCursorDate==='2026-12-15');
 // Columns view with When, Order and Tags: nothing repeats, so no second lines.
 await page.evaluate(()=>{ocChosen=['when','order','tags'];setView('outline');setOutlineWide(true);render();ocRefresh()});
 await page.waitForFunction(()=>document.getElementById('tree').classList.contains('oc-on'));
 const shown=await page.evaluate(()=>ocShown.slice());assert.ok(['when','order','tags'].every(k=>shown.includes(k)),'columns shown: '+shown);
 for(const id of [ids.a,ids.b,ids.c])assert.equal(await line(id).count(),0,'no second line when the columns say it all');
 // Without the Tags column, the tags come back on the line; the date stays out.
 await page.evaluate(()=>{ocChosen=['when','order'];render();ocRefresh()});
 await page.waitForFunction(()=>!ocShown.includes('tags'));
 assert.deepEqual(await line(ids.a).evaluate(m=>[...m.children].map(c=>c.className.split(' ')[0])),['tags']);
 // Pinned rows sit above the table without cells, so they keep the whole line.
 await page.evaluate(id=>{db.settings.pinnedItems=[id];render()},ids.b);
 assert.equal(await page.locator(`#pinnedOutline .row[data-id="${ids.b}"] .outlineMetadata .outlineNavigation`).count(),1);
 assert.deepEqual(errors,[]);console.log('PASS Outline details line: order, alignment, one-line rows, columns view leaves out what columns show, pins keep it');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
