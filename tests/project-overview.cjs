// A Project's overview in the editor: the line under the title, its open Tasks by when, the notes inside it, and one
// count of its Tasks (at any depth) everywhere.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>/could not be drawn/.test(m.text())&&errors.push(m.text()));page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2026-12-28T09:00:00Z'));
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=()=>page.waitForTimeout(80);
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.name='T.ytnh';
   const mk=window.mk=(type,title,parent,x={})=>{const i=createItem(db,type,parent||null);i.title=title;Object.assign(i,x);return i.id};
   const P=mk('Todo','Boiler',null,{target:{startMonth:'2026-12',endMonth:'2027-02'},content:'Own text'});
   const Q=mk('Note','Quotes',P,{content:'# Plan\n\nThree **installers** visited.\n\n- [ ] flue\n- [x] measure\n\nSee [[x]]'}),V=mk('Todo','Valves',P,{scheduledDates:['2026-12-31'],content:'```\ncode\n```\nTwo DN20.'}),H=mk('Note','Section',P);itemById(db,H).heading=true;
   const L=mk('Todo','Bosch',Q,{dueDate:'2026-12-22'}),C=mk('Todo','Compare',Q,{scheduledDates:['2026-12-29']});mk('Todo','Subsidy',Q,{status:'Done'});mk('Todo','Dropped',Q,{status:'Cancelled'});
   mk('Todo','Book',H,{scheduledDates:['2027-01-04']});mk('Todo','Confirm',H,{status:'Waiting for'});mk('Todo','Radiators',H);mk('Todo','Paint',H,{status:'On hold'});mk('Todo','Sub',V);
   mk('Todo','Weekly',P,{recurrence:{frequency:'weekly',interval:1,startDate:'2026-12-28',weekDays:[1]}});const A=mk('Note','Old',P,{content:'hidden'});itemById(db,A).archived=true;
   const N=mk('Note','Plain',null,{content:'x'}),E=mk('Todo','Empty',null,{target:{startMonth:'2026-12',endMonth:'2026-12'}});
   window.I={P,Q,V,H,L,C,N,E};selected=P;render();edit(P);setView('editor')});await settle();
 const line=()=>ev(()=>[...projectSummary.children].map(e=>e.textContent)),groups=()=>ev(()=>{const out={};let g;for(const e of projectOverview.querySelectorAll('.poGroup,.poTask')){if(e.matches('.poGroup'))out[g=e.textContent]=[];else out[g].push([e.querySelector('.poTitle').textContent,e.querySelector('.poFrom')?.textContent||'',e.querySelector('.poDay').textContent].join('|'))}return out});
 const tree=()=>ev(()=>document.querySelector(`#tree .row[data-id="${I.P}"] .outlineTargetProgress`).textContent);

 // The line, the first seven Tasks, then all of them.
 assert.deepEqual(await line(),['1 of 9 done','1 late','next: Weekly, today']);
 assert.deepEqual(await groups(),{Late:['Bosch|Quotes|due 22 Dec'],'This week':['Weekly||Today','Compare|Quotes|Tomorrow','Valves||Thu'],Later:['Book|Section|4 Jan'],'No date':['Sub|Valves|','Confirm|Section|']});
 // Waiting for Tasks are listed by when, like the others, but never named as what is next.
 assert.deepEqual(await ev(()=>{const c=itemById(db,I.C),l=itemById(db,I.L);return [projectTaskGroup({...c,status:'Waiting for'}),projectTaskGroup({...l,status:'Waiting for'})]}),['week','late']);
 assert.equal(await ev(()=>{const w=db.items.filter(i=>['Weekly','Compare'].includes(i.title)),was=w.map(i=>i.status);w.forEach(i=>i.status='Waiting for');const next=projectOverviewData(itemById(db,I.P)).next.title;w.forEach((i,n)=>i.status=was[n]);return next}),'Valves');
 await page.getByRole('button',{name:'Show all 9'}).click();
 const all=await groups();assert.deepEqual(all['On hold'],['Paint|Section|']);assert.deepEqual([...all['No date']].sort(),['Confirm|Section|','Radiators|Section|','Sub|Valves|']);
 await page.getByRole('button',{name:'Show fewer'}).click();
 // One count everywhere.
 assert.equal(await tree(),'1/9');assert.deepEqual(await ev(()=>{const {done,total}=projectProgress(itemById(db,I.P));return [done,total]}),[1,9]);assert.match(await ev(()=>$('editorSidebar').textContent),/1 of 9 Tasks done/);

 // Ticking one here: it stays for a moment, then leaves; the counts follow, the Project stays open. Undo brings it back.
 await page.locator('#projectOverview .poTask',{hasText:'Compare'}).locator('.itemMarker').click();await settle();
 assert.equal((await line())[0],'2 of 9 done');assert.equal(await tree(),'2/9');assert.ok((await groups())['This week'].includes('Compare|Quotes|Tomorrow'));
 await page.waitForFunction(()=>!projectOverview.textContent.includes('Compare'));assert.deepEqual(await ev(()=>[selected===I.P,editorDisplayedId===I.P]),[true,true]);
 await ev(()=>undo());await settle();assert.equal((await line())[0],'1 of 9 done');assert.ok((await groups())['This week'].includes('Compare|Quotes|Tomorrow'));

 // Notes: the first line of text, unfolded in place, read-only but for checkboxes and links.
 assert.deepEqual(await ev(()=>[...projectOverview.querySelectorAll('.poNote')].map(e=>[e.querySelector('.poNoteTitle').textContent,e.querySelector('.poNoteLine').textContent])),[['Quotes','Three installers visited.'],['Valves','Two DN20.']]);
 await page.locator('[data-po-note]').first().click();assert.equal(await page.locator('.poNoteText').count(),1);assert.equal(await page.locator('.poNoteText [contenteditable=true]').count(),0);
 assert.ok(await page.locator('.poNoteText input.md-check').first().evaluate(e=>e.getBoundingClientRect().width>=10));
 await page.locator('.poNoteText input.md-check').first().click();await settle();assert.match(await ev(()=>itemById(db,I.Q).content),/- \[x\] flue/);assert.equal(await page.locator('.poNoteText').count(),1);
 await page.locator('.poNoteText p,.poNoteText [data-mdblock=p]').filter({hasText:'installers'}).click();assert.equal(await ev(()=>editorDisplayedId===I.P),true,'a click in the text opens nothing');
 await page.getByRole('button',{name:'Read all notes'}).click();assert.equal(await page.locator('.poNoteText').count(),2);
 // A short note takes only the height of its text, also with blank lines at its end.
 await ev(()=>{itemById(db,I.V).content='One line\n\n\n\n';touch(db,itemById(db,I.V));render()});await settle();
 assert.ok(await ev(()=>{const t=document.querySelector(`[data-po-text="${I.V}"]`),a=t.querySelector('[data-mdblock]').getBoundingClientRect(),b=t.querySelector('.poMore').getBoundingClientRect();return b.top-a.bottom<=16}),'no gap above Open');
 await page.getByRole('button',{name:'Fold all notes'}).click();assert.equal(await page.locator('.poNoteText').count(),0);

 // Typing in the Project's own text saves only that text.
 await page.locator('#richEditor').click({position:{x:80,y:28}});await page.keyboard.press((await ev(()=>IS_MAC))?'Meta+ArrowRight':'End');await page.keyboard.type(' more');
 assert.equal(await ev(()=>{syncModelFromRich();return itemById(db,I.P).content}),'Own text more');

 // Folds are kept; "late" opens the list again.
 await page.locator('[data-po-fold=tasks]').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('.poTask').count(),0);assert.equal(await ev(()=>JSON.parse(localStorage.getItem(PROJECT_OVERVIEW_KEY)).tasks),true);assert.equal(await ev(()=>document.activeElement.dataset.poFold),'tasks','the keyboard stays on the control');
 await page.locator('[data-po-late]').click();assert.equal(await page.locator('.poTask').count(),7);await page.locator('[data-po-fold=tasks]').click();await page.locator('[data-po-fold=tasks]').click();

 // Hidden in Source and Focus Mode.
 await ev(()=>$('sourceToggle').click());assert.equal(await page.locator('#projectOverview').isVisible(),false);await ev(()=>$('sourceToggle').click());assert.equal(await page.locator('#projectOverview').isVisible(),true);
 await page.locator('#editorFocusToggle').click();assert.deepEqual([await page.locator('#projectOverview').isVisible(),await page.locator('#projectSummary').isVisible()],[false,false]);await page.locator('#editorFocusToggle').click();

 // Titles open their items; other items, and a Project with nothing in it, have no overview.
 await page.locator('#projectOverview .poFrom').first().click();await settle();assert.equal(await ev(()=>editorDisplayedId===I.Q),true);assert.equal(await page.locator('#projectOverview').isVisible(),false);
 for(const k of ['N','E']){await ev(k=>edit(I[k]),k);await settle();assert.deepEqual([await page.locator('#projectOverview').isVisible(),await page.locator('#projectSummary').isVisible()],[false,false],k)}
 // A title is text, never markup.
 await ev(()=>{mk('Todo','<img src=x onerror="window.bad=1">',I.E);render();edit(I.E)});await settle();assert.equal(await page.locator('#projectOverview img').count(),0);assert.equal(await page.locator('#projectOverview').isVisible(),true);
 // No longer a Project.
 await ev(()=>{delete itemById(db,I.E).target;touch(db,itemById(db,I.E));render();edit(I.E)});await settle();assert.equal(await page.locator('#projectOverview').isVisible(),false);

 assert.deepEqual(errors,[]);console.log('PASS project overview: line, Tasks by when, notes, one count at any depth');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
