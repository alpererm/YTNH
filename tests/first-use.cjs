// First use: the New line and the empty library, today's weekend day with weekends hidden, the month title, the view
// names, the Board at 100% with folded empty columns, Plan as below the title, and one count for a Project.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await (await browser.newContext({viewport:{width:1600,height:900}})).newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.clock.setFixedTime(new Date(2026,11,26,12)); // a Saturday
 await page.addInitScript(()=>{try{localStorage.setItem('ytnh-outline-sections','off')}catch{}});/* the plain Outline, without its groups */await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=()=>page.waitForTimeout(120);
 const titles=()=>ev(()=>childrenOf(db,null).map(i=>i.title||'?'));

 // An empty library: two buttons and the keys that work.
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());render()});
 const start=page.locator('#tree .outlineStart');assert.match(await start.innerText(),/Nothing here yet/);
 assert.equal(await ev(()=>[...document.querySelectorAll('.outlineStart kbd')].map(k=>k.textContent).join()===[shortcutText(NEW_ITEM_KEYS.Todo),shortcutText(NEW_ITEM_KEYS.Note)].join()),true);
 assert.equal(await page.locator('.outlineNewLine').count(),1,'the + New… line is there from the start');
 await start.getByRole('button',{name:'New Task'}).click();await page.keyboard.type('First');await page.keyboard.press('Enter');await settle();
 assert.deepEqual(await titles(),['First']);

 // The New line: at the end of the list whatever is selected, also after a heading's items; not while searching.
 await ev(()=>{installDatabase(createEmptyDatabase());
  const mk=(t,par,f={},type='Todo')=>{const x=createItem(db,type,par);x.title=t;Object.assign(x,f);return x};
  const o=mk('Office move',null,{target:{startMonth:'2026-12',endMonth:'2027-03'}}),a=mk('Lease',o.id,{status:'Done'}),b=mk('Desks',o.id,{scheduledDates:['2026-12-26']});mk('Dropped',o.id,{status:'Cancelled'});
  const k=mk('Keys',o.id,{milestone:{targetWeek:'2027-W03'}}),n=mk('Ideas',o.id,{},'Note');mk('Sunday call',null,{scheduledDates:['2026-12-27']});
  const h=mk('Later',null,{heading:true},'Note');mk('Paint',h.id);window.ids={o:o.id,a:a.id,b:b.id,k:k.id,n:n.id,h:h.id};selected=o.id;render();focusAppArea(3)});
 const add=async name=>{await page.click('.outlineNewLine button');await page.getByRole('menuitem',{name,exact:false}).first().click();await page.keyboard.type('New '+name);await page.keyboard.press('Enter');await settle()};
 await add('Task');assert.deepEqual(await ev(()=>childrenOf(db,ids.h).map(i=>i.title)),['Paint','New Task'],'at the end of the last section');
 await ev(()=>undo());await add('Heading');assert.equal((await titles()).at(-1),'New Heading');
 await add('Milestone');assert.equal(await ev(()=>isMilestone(db.items.find(i=>i.title==='New Milestone'))),true);
 // With an item open in the editor, that item keeps its title and text.
 await ev(()=>edit(ids.b));await add('Note');assert.deepEqual(await ev(()=>[itemById(db,ids.b).title,itemById(db,ids.h).title,childrenOf(db,ids.h).map(i=>i.title),db.items.find(i=>i.heading&&i.title==='New Heading')?.title]),['Desks','Later',['Paint'],'New Heading']);
 await ev(()=>closeRightEditor());await ev(()=>{selected=ids.o;render()});
 await ev(()=>{$('search').value='desks';renderTree()});assert.equal(await page.locator('.outlineNewLine').count(),0);
 await ev(()=>{$('search').value='';renderTree()});assert.equal(await page.locator('.outlineNewLine').count(),1);

 // Weekends hidden on a Saturday: the Saturdays show, the Sundays don't, and the head says what they hold.
 const shown=()=>ev(()=>[...document.querySelectorAll('#calendarBody .weekheader>div')].filter(d=>d.getClientRects().length).map(d=>d.textContent));
 assert.deepEqual(await shown(),['Week','Mon','Tue','Wed','Thu','Fri','Sat']);
 assert.equal(await page.locator('.day.today').isVisible(),true);
 assert.equal(await page.locator('.day[data-date="2026-12-27"]').isVisible(),false);
 const cells=await ev(()=>{const r=document.querySelector('.weekrow.current-week'),t=r.querySelector('.today').getBoundingClientRect(),m=r.querySelector('.day').getBoundingClientRect();return Math.abs(t.top-m.top)<1&&Math.abs(t.width-m.width)<1.5});assert.equal(cells,true,'one row of equal days');
 assert.match(await page.locator('#weekendHint').textContent(),/Sundays hidden · 1 item/);
 assert.equal(await page.locator('#calendarPeriodTitle').textContent(),'December 2026');
 await page.click('#weekendHint');assert.equal((await shown()).length,8);assert.equal(await page.locator('#weekendHint').isVisible(),false);
 await ev(()=>undo());
 // On a weekday both weekend days are hidden again.
 await page.clock.setFixedTime(new Date(2026,11,23,12));await ev(()=>{db.settings.hideWeekends=true;render()});assert.deepEqual(await shown(),['Week','Mon','Tue','Wed','Thu','Fri']);
 assert.match(await page.locator('#weekendHint').textContent(),/Weekends hidden · 2 items/);
 await page.clock.setFixedTime(new Date(2026,11,27,12));await ev(()=>render());assert.deepEqual(await shown(),['Week','Mon','Tue','Wed','Thu','Fri','Sun']);
 await page.clock.setFixedTime(new Date(2026,11,26,12));await ev(()=>render());

 // Names on the view buttons where there is room; icons in a narrow window; never a second row.
 const head=()=>ev(()=>({names:[...document.querySelectorAll('#calendarControls .viewName')].map(n=>n.getClientRects().length>0),h:document.getElementById('mainPaneHead').offsetHeight}));
 let x=await head();assert.deepEqual(x.names,[true,true,true]);const one=x.h;
 await page.setViewportSize({width:1150,height:800});await settle();x=await head();assert.deepEqual(x.names,[false,false,false]);assert.equal(x.h,one,'still one row');
 await page.setViewportSize({width:1600,height:900});await settle();

 // One count: the bar, the Outline and Properties count Todos done; milestones are diamonds.
 await ev(()=>{selected=ids.o;render();focusAppArea(4);setItemPanel(true)});await settle();
 const bar=page.locator(`.targetYear[data-year="2027"] [data-target-id="${await ev(()=>ids.o)}"]`);
 assert.equal(await bar.locator('.projectCount').textContent(),'1/3');
 assert.equal(await ev(()=>locationRow(ids.o).querySelector('.outlineTargetProgress').textContent),'1/3');
 assert.equal(await bar.locator('.barMilestone').count(),1);
 const at=await bar.evaluate(b=>{const m=b.querySelector('.barMilestone').getBoundingClientRect(),r=b.getBoundingClientRect();return (m.x+m.width/2-r.x)/r.width});assert.ok(at>.17&&at<.24,'week 3 of January to March, was '+at);
 const plan=page.locator('#itemPanel .bpPlan');
 assert.match(await plan.innerText(),/1 of 3 Tasks done[\s\S]*0 of 1 milestones · next: Keys, W3/);
 assert.equal(await ev(()=>{const s=[...document.querySelectorAll('#itemPanel .bpSection')];return s[0].classList.contains('bpHead')&&s[1].classList.contains('bpPlan')}),true);

 // Plan as in the panel: each choice is one Undo step; a wrong month is explained and not saved.
 const kind=()=>ev(()=>planKindOf(itemById(db,ids.b)));
 await ev(()=>{selected=ids.b;render()});await settle();
 const steps=await ev(()=>undoStack.length);
 await plan.getByRole('button',{name:'Milestone'}).click();await settle();assert.equal(await kind(),'milestone');
 assert.equal(await page.locator('#itemPanel [data-bp=planWeek]').inputValue(),'W52 2026');
 assert.equal(await ev(()=>document.activeElement.dataset.plan),'milestone');
 await plan.getByRole('button',{name:'Project'}).click();await settle();assert.equal(await kind(),'target');assert.equal(await ev(()=>undoStack.length),steps+2);
 await page.locator('#itemPanel [data-bp=planEnd]').fill('01/2020');await page.locator('#itemPanel [data-bp=planEnd]').press('Tab');
 assert.match(await plan.locator('.targetError').textContent(),/Start no later than End/);assert.equal(await ev(()=>itemById(db,ids.b).target.endMonth),'2026-12');
 await plan.getByRole('button',{name:'Task',exact:true}).click();await settle();assert.equal(await kind(),'');
 // In the editor: the same choices at the top of Properties, also when nothing is planned; not for a Note.
 await ev(()=>{edit(ids.b);selectSidebarTab('properties')});await settle();
 assert.equal(await page.locator('#planSeg button[aria-pressed=true]').textContent(),'Task');
 assert.equal(await ev(()=>$('planBox').getBoundingClientRect().top<$('status').getBoundingClientRect().top),true);
 await page.locator('#planSeg').getByRole('button',{name:'Milestone'}).click();assert.equal(await kind(),'milestone');assert.equal(await page.locator('#milestoneWeek').isVisible(),true);
 await page.locator('#planSeg').getByRole('button',{name:'Task',exact:true}).click();
 await ev(()=>edit(ids.o));await settle();assert.match(await page.locator('#planInfo').innerText(),/1 of 3 Tasks done/);
 await ev(()=>edit(ids.n));await settle();assert.equal(await page.locator('#planBox').isVisible(),false);

 // The Board: full size from the top left; empty columns fold, open with a click and take a dropped card.
 await ev(()=>{closeRightEditor()});await ev(()=>{selected=ids.o;render();focusAppArea(5);setItemPanel(false)});
 const card=t=>page.locator('.bx-root .card',{hasText:t});await card('Desks').waitFor();await page.waitForTimeout(300);
 assert.equal(await page.locator('#bx-zoomLabel').textContent(),'100%');
 const heads=()=>ev(()=>[...document.querySelectorAll('.bx-root .colhead')].map(h=>h.textContent.replace('›‹','')));
 assert.deepEqual(await heads(),['Todo· 2','Notes· 1']);
 assert.deepEqual(await ev(()=>[...document.querySelectorAll('.bx-root .foldcol')].map(c=>[c.textContent,Math.round(c.getBoundingClientRect().width)])),['Waiting for','On hold','Done','Cancelled'].map(t=>[t,34]));
 assert.deepEqual(await ev(()=>[...document.querySelectorAll('.bx-root .rowhead')].map(h=>h.textContent)),['This week','No date']);
 await page.locator('.bx-root .foldcol',{hasText:'On hold'}).click();assert.deepEqual(await heads(),['Todo· 2','On hold','Notes· 1']);
 await page.locator('.bx-root .foldbtn').click();assert.equal((await heads()).length,2);
 const from=await card('Desks').boundingBox(),to=await page.locator('.bx-root .foldcol',{hasText:'Waiting for'}).boundingBox();
 await page.mouse.move(from.x+40,from.y+42);await page.mouse.down();await page.mouse.move(from.x+60,from.y+44,{steps:3});await page.mouse.move(to.x+17,from.y+20,{steps:8});await page.mouse.up();await settle();
 assert.equal(await ev(()=>itemById(db,ids.b).status),'Waiting for');assert.ok((await heads()).some(h=>h.startsWith('Waiting for')),'the column opens with its card');
 // Fit still shows all of a board larger than the window.
 await page.setViewportSize({width:900,height:500});await settle();await page.click('#bx-zoomFit');await settle();
 assert.ok(parseInt(await page.locator('#bx-zoomLabel').textContent())<100);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
