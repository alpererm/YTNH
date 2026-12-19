// The Outline's When grouping (Overdue, Today, This week, Later, No date, Done this week, Done earlier,
// Cancelled, Notes), the When column, fold or unfold everything (Alt+Shift+E, the empty-area menu), the count
// of Todos Ready to start hides, and the late count on parents' progress.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const info=await page.evaluate(()=>{
  autosaveEnabled=false;installDatabase(createEmptyDatabase());localStorage.removeItem('ytnh-outline-columns');
  const T=today(),sunday=new Date(T+'T12:00:00').getDay()===0,plus=n=>whenShift(T,n);
  const p=createItem(db,'Note');p.title='Project';
  const mk=(t,f)=>{const x=createItem(db,'Todo',p.id);x.title=t;Object.assign(x,f);return x};
  mk('Late',{scheduledDates:[plus(-1)]});mk('Due passed',{scheduledDates:[plus(40)],dueDate:plus(-2)});
  mk('Now',{scheduledDates:[plus(-3),T]});if(!sunday)mk('Soon',{scheduledDates:[plus(1)]});
  mk('Far',{scheduledDates:[plus(30)]});mk('Undated',{});
  const ms=mk('Milestone',{milestone:{targetWeek:isoWeekKey(plus(35))}});
  const d=new Date(T+'T12:00:00');d.setMonth(d.getMonth()+3,1);const month=iso(d).slice(0,7);mk('Target',{target:{startMonth:month,endMonth:month}});
  const done=mk('Finished',{});setItemCompletionStatus(done,'Done');
  mk('Old done',{status:'Done',doneAt:plus(-30)});mk('Dropped',{status:'Cancelled'});
  const n=createItem(db,'Note',p.id);n.title='Minutes';
  const a=mk('Blocker',{}),b=mk('Waits',{});a.precedes=[b.id];
  selected=p.id;db.settings.groupBy='when';db.settings.hideWeekends=false;$('showDone').checked=true;render();
  return {sunday,doneAt:done.doneAt===T};
 });
 assert.equal(info.doneAt,true,'Done records the day');
 const groups=await page.evaluate(()=>[...document.querySelectorAll('#tree .outlineGroup')].map(s=>[s.dataset.groupKey,[...s.querySelectorAll('.row[data-id]')].map(r=>itemById(db,r.dataset.id).title)]).map(([k,l])=>[k,k==='5-none'||k==='9-notes'?l.sort():l]));
 const want=[['1-overdue',['Due passed','Late']],['2-today',['Now']],...(info.sunday?[]:[['3-week',['Soon']]]),['4-later',['Far','Milestone','Target']],
  ['5-none',['Blocker','Undated','Waits']],['6-done',['Finished']],['7-done',['Old done']],['8-cancelled',['Dropped']],['9-notes',['Minutes','Project']]];
 assert.deepEqual(groups,want);
 assert.deepEqual(await page.locator('#tree .outlineGroup .groupHeadTitle').allTextContents(),['Overdue','Today',...(info.sunday?[]:['This week']),'Later','No date','Done this week','Done earlier','Cancelled','Notes']);
 const colours=await page.locator('#tree .outlineGroup .groupHeadTitle').evaluateAll(els=>els.slice(0,2).map(e=>getComputedStyle(e).color));
 assert.notEqual(colours[0],colours[1],'Overdue is red');
 // Fold everything folds the groups; again unfolds them.
 await page.locator('#tree .row').first().click();
 await page.keyboard.press('Alt+Shift+E');
 assert.equal(await page.locator('#tree .row[data-id]').count(),0,'every group folded');
 await page.keyboard.press('Alt+Shift+E');
 assert.ok(await page.locator('#tree .row[data-id]').count()>10,'unfolded');
 // Without grouping: every parent folds, and the selection moves to the shown parent.
 await page.evaluate(()=>{db.settings.groupBy='';const p=db.items.find(i=>i.title==='Project'),x=createItem(db,'Todo',db.items.find(i=>i.title==='Far').id);x.title='Inner';selected=x.id;render()});
 await page.evaluate(()=>outlineFoldAll());
 assert.deepEqual(await page.evaluate(()=>[db.items.filter(i=>childrenOf(db,i.id).length).every(i=>i.collapsed),itemById(db,selected).title]),[true,'Project']);
 await page.evaluate(()=>outlineFoldAll());
 assert.equal(await page.evaluate(()=>db.items.filter(i=>childrenOf(db,i.id).length).some(i=>i.collapsed)),false);
 // The empty part of the Outline offers both.
 {const box=await page.locator('#tree').boundingBox();await page.mouse.click(box.x+150,box.y+box.height-15,{button:'right'})}
 assert.deepEqual(await page.locator('.planMenu [role=menuitem]').allTextContents().then(l=>l.filter(t=>/fold/i.test(t)).map(t=>t.replace(/⌥.*|Alt.*/,'').trim())),['Fold everything','Unfold everything']);
 await page.keyboard.press('Escape');
 // The When column: one date per row, from where it comes; red when overdue; parents show the first one.
 await page.evaluate(()=>{ocChosen=['status','when'];setOutlineWide(true)});
 const when=t=>page.evaluate(t=>{const it=db.items.find(i=>i.title===t);const c=document.querySelector(`#tree .row[data-id="${it.id}"] .ocCell[data-oc=when]`);return [c.textContent,c.classList.contains('ocWarn')]},t);
 assert.deepEqual(await when('Due passed'),[await page.evaluate(()=>'⚑ '+ocDay(whenShift(today(),-2))),true],'a passed Due date is what makes it late');assert.equal((await when('Late'))[1],true);
 assert.match((await when('Milestone'))[0],/^◆ Week of /);assert.match((await when('Target'))[0],/^◎ /);
 assert.match((await when('Finished'))[0],/^done /);assert.equal((await when('Undated'))[0],'—');
 const parent=await when('Project');assert.notEqual(parent[0],'—');
 // The parent's progress says how many are late.
 assert.match(await page.evaluate(()=>document.querySelector(`#tree .row[data-id="${db.items.find(i=>i.title==='Project').id}"] .ocCell[data-oc=status]`).textContent),/· 2 late/);
 // Ready to start says how many it hides.
 await page.evaluate(()=>{setOutlineWide(false);$('filterReady').checked=true;$('filterReady').dispatchEvent(new Event('change'))});
 assert.ok((await page.locator('#activeFilterChips').textContent()).includes('Ready to start · 1 waiting hidden'));
 assert.deepEqual(errors,[]);
 console.log('PASS Outline When grouping and column, fold or unfold everything, waiting hidden count, late count');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
