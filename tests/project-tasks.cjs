// Project tasks (Alt+6): one table for the Tasks of all Projects. Columns sort, move, resize, add and hide; rows
// show the Tasks inside and what comes before and after; values change in place; several rows at once; filters,
// search, a Task beside the list, and Esc one step at a time.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1300,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>/Content Security|could not be drawn/.test(m.text())&&errors.push(m.text()));page.setDefaultTimeout(6000);
 await page.clock.setFixedTime(new Date('2026-12-30T09:00:00Z')); // a Wednesday
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=()=>page.waitForTimeout(90),mod=await ev(()=>IS_MAC)?'Meta':'Control',key=async k=>{await page.keyboard.press(k);await settle()};
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.name='T.ytnh';
   const mk=(title,parent,x={})=>{const i=createItem(db,'Todo',parent||null);i.title=title;Object.assign(i,x);return i.id};
   const month={startMonth:'2026-12',endMonth:'2027-01'},P=mk('Website',null,{target:month}),Q=mk('Lab',null,{target:month});
   const a=mk('Brief',P,{dueDate:'2026-12-28'}),c=mk('Pages',P,{scheduledDates:['2026-12-31']}),e=mk('Font',c),f=mk('Colours',c,{status:'Done',doneAt:'2026-12-30'}),g=mk('Launch',P,{dueDate:'2027-01-02',status:'Waiting for'}),h=mk('Boxes',Q,{scheduledDates:['2026-12-30']}),k=mk('Movers',Q);
   const old=mk('Old',null,{target:month,status:'Done'});mk('In a finished Project',old);mk('Loose');
   orderLink(a,c);orderLink(c,g);window.I={P,Q,a,c,e,f,g,h,k};render()});
 const open=()=>ev(()=>ProjectTasks.isOpen),names=()=>page.locator('#projectTasks .ptRow .ptName').allTextContents(),cols=()=>page.locator('#projectTasks .ptCol').allTextContents();
 const row=t=>page.locator('#projectTasks .ptRow').filter({has:page.locator('.ptName',{hasText:new RegExp('^'+t+'$')})}).first(),item=(k,f)=>ev(([k,f])=>itemById(db,I[k])[f],[k,f]);
 const head=k=>page.locator(`#projectTasks .ptCol[data-col="${k}"]`),group=async g=>{await page.locator('#projectTasks select[aria-label="Group by"]').selectOption(g);await settle()};

 // The shortcut opens and closes it, from the Outline's heading too; it says so.
 await key('Alt+Digit6');assert.equal(await open(),true);await key('Alt+Digit6');assert.equal(await open(),false);
 assert.equal(await page.locator('#tree [data-projects-overview]').getAttribute('data-shortcut'),'Alt+6');
 await page.locator('#tree [data-projects-overview]').click();await settle();assert.equal(await open(),true);
 // By when; No date starts folded; only open Projects.
 assert.deepEqual(await names(),['Brief','Boxes','Pages','Launch','Colours']);
 assert.deepEqual((await page.locator('.ptGroup').allTextContents()).map(t=>t.slice(1)),['Overdue · 1','Today · 1','This week · 2','No date · 2','Done this week · 1']);
 assert.deepEqual(await cols(),['Task','Project','Status','Date ↑']);
 // What a row says: Tasks inside, what it comes after and before.
 assert.deepEqual(await row('Pages').locator('.ptChip').allTextContents(),['▸ 1/2','⧗ after Brief','→ 1 next']);
 await row('Pages').locator('.ptChip.sub').click();await settle();assert.deepEqual(await names(),['Brief','Boxes','Pages','Font','Colours','Launch','Colours']);
 await row('Pages').locator('.ptChip.sub').click();await key('Alt+Shift+E');assert.equal((await names()).length,7);await key('Alt+Shift+E');assert.equal((await names()).length,5);
 await row('Launch').locator('.ptChip.wait').click();assert.match(await page.locator('.planMenu').innerText(),/Pages/);await key('Escape');assert.equal(await open(),true);

 // Columns: sort (again: the other way), move, Esc keeps the place, resize, automatic width, add, hide, reset.
 await head('title').click();await settle();assert.equal(await head('title').getAttribute('aria-sort'),'ascending');await head('title').click();await settle();assert.equal(await head('title').getAttribute('aria-sort'),'descending');
 const drag=async(from,to,esc)=>{const A=await head(from).boundingBox(),B=await head(to).boundingBox();await page.mouse.move(A.x+A.width/2,A.y+6);await page.mouse.down();await page.mouse.move(A.x+A.width/2-20,A.y+6,{steps:3});await page.mouse.move(B.x+5,B.y+6,{steps:4});if(esc)await page.keyboard.press('Escape');await page.mouse.up();await settle()};
 await drag('when','project',true);assert.deepEqual(await cols(),['Task ↓','Project','Status','Date']);assert.equal(await open(),true);
 await drag('when','project');assert.deepEqual(await cols(),['Task ↓','Date','Project','Status']);
 const width=async()=>Math.round((await head('project').boundingBox()).width),was=await width(),grip=await head('project').locator('.ptGrip').boundingBox();
 await page.mouse.move(grip.x+5,grip.y+6);await page.mouse.down();await page.mouse.move(grip.x+65,grip.y+6,{steps:4});await page.mouse.up();await settle();
 assert.ok(Math.abs(await width()-was-60)<=2,'wider by what it was dragged: '+was+' → '+await width());assert.deepEqual(await cols(),['Task ↓','Date','Project','Status'],'resizing does not sort');
 await key('Alt+Digit6');await key('Alt+Digit6');assert.ok(Math.abs(await width()-was-60)<=2,'kept');
 await head('project').locator('.ptGrip').dblclick();await settle();assert.ok(Math.abs(await width()-was)<=2);
 await page.locator('.ptAddCol').click();for(const c of ['after','due'])await page.locator(`.ptColumnsMenu [data-oc-choice="${c}"]`).click();await key('Escape');
 assert.deepEqual(await cols(),['Task ↓','Date','Project','Status','Comes after','Due']);assert.equal(await row('Launch').locator('[data-col=after]').textContent(),'Pages');
 await head('due').click({button:'right'});await page.locator('.planMenu button',{hasText:/^Hide column$/}).click();await settle();assert.equal((await cols()).includes('Due'),false);
 await head('project').click({button:'right'});await page.locator('.planMenu button',{hasText:'Reset columns'}).click();await settle();assert.deepEqual(await cols(),['Task','Project','Status','Date ↑']);

 // Groups: a column the groups already say steps aside; Structure nests as in the Outline.
 await group('outline');assert.deepEqual(await names(),['Lab','Boxes','Movers','Website','Brief','Pages','Colours','Font','Launch']);assert.equal(await page.locator('.ptContext .ptRoll').first().textContent(),'0/2');
 await row('Pages').locator('button.ptTwisty').click();await settle();assert.equal((await names()).includes('Font'),false);
 await group('project');assert.deepEqual(await cols(),['Task','Status','Date ↑']);await group('status');assert.deepEqual(await cols(),['Task','Project','Date ↑']);await group('when');

 // Changing values in place, each its own Undo step.
 await row('Launch').locator('.ptStatus').click();await page.locator('.ocMenu button',{hasText:'On hold'}).click();await settle();assert.equal(await item('g','status'),'On hold');await key(mod+'+z');assert.equal(await item('g','status'),'Waiting for');
 await row('Launch').locator('.ptWhen').click();await page.locator('.ptPop .ptPopQuick').first().locator('button',{hasText:'Tomorrow'}).click();await page.locator('.ptPop button[type=submit]').click();await settle();assert.equal(await item('g','dueDate'),'2026-12-31');
 await row('Launch').focus();await page.keyboard.press('F2');await page.keyboard.type('Go live');await key('Enter');assert.equal(await item('g','title'),'Go live');assert.equal(await ev(()=>document.activeElement.dataset.ptRow===I.g),true,'the row keeps the keys');
 await key(mod+'+z');assert.equal(await item('g','title'),'Launch');await key(mod+'+z');assert.equal(await item('g','dueDate'),'2027-01-02');
 // The order picker comes in front of the window.
 await row('Launch').focus();await key(mod+'+Alt+a');assert.equal(await ev(()=>{const r=$('refSearch').getBoundingClientRect();return document.elementFromPoint(r.left+20,r.top+r.height/2)===$('refSearch')}),true);await key('Escape');assert.equal(await open(),true);

 // Several rows; Esc drops them.
 await row('Launch').click({modifiers:[mod]});await row('Boxes').click({modifiers:[mod]});assert.equal(await page.locator('.ptSum').textContent(),'2 selected');
 await row('Boxes').locator('.ptName').click({button:'right'});assert.match(await page.locator('.planMenu').innerText(),/Move 2 items to/);await key('Escape');await key('Escape');assert.equal(await page.locator('.ptRow.picked').count(),0);
 // One Task beside the list: ↓ goes on, a change there shows in the list, Esc closes it first, then the window.
 await row('Boxes').locator('.ptName').click();await settle();assert.equal(await page.locator('#ptSide .bpTitle').inputValue(),'Boxes');
 await key('ArrowDown');assert.equal(await page.locator('#ptSide .bpTitle').inputValue(),'Pages');
 await page.locator('#ptSide .bpTitle').fill('All pages');await key('Tab');assert.equal((await names()).includes('All pages'),true);
 await row('Boxes').focus();await key('Escape');assert.deepEqual([await page.locator('#ptSide').isVisible(),await open()],[false,true]);

 // Filters, a saved one, search.
 await key('Alt+Shift+f');await page.locator('.ptFilterChip',{hasText:'Ready to start'}).click();await settle();assert.deepEqual(await names(),['Brief','Boxes']);
 await page.locator('.ptLink',{hasText:'Save this filter'}).click();await page.locator('dialog[open] input').fill('Ready');await key('Enter');await page.locator('.ptLink',{hasText:'Clear all'}).click();await settle();assert.equal((await names()).length,5);
 await page.locator('.ptSaved .ptFilterChip').click();await settle();assert.equal((await names()).length,2);await page.locator('.ptLink',{hasText:'Clear all'}).click();
 await row('Boxes').focus();await page.keyboard.press('/');await page.keyboard.type('lab');await settle();assert.deepEqual(await names(),['Boxes','Movers']);await key('Escape');assert.equal((await names()).length,5);assert.equal(await open(),true);

 // Keys of the Outline behind it do nothing here; Tab stays inside; Space marks done.
 const n=await ev(()=>db.items.length);await row('Boxes').focus();for(const k of ['Delete','Backspace','n'])await key(k);assert.deepEqual(await ev(()=>[db.items.length,!!document.querySelector('dialog[open],#modalbg.open')]),[n,false]);
 for(let i=0;i<40;i++){await page.keyboard.press('Tab');assert.equal(await ev(()=>document.getElementById('projectTasks').contains(document.activeElement)),true)}
 await row('Boxes').focus();await key(' ');assert.equal(await item('h','status'),'Done');
 // Own fields are columns too.
 await ev(()=>{db.boardFields=[{id:'cost',name:'Cost',type:'number'}];ProjectTasks.render()});
 await page.locator('.ptAddCol').click();await page.locator('.ptColumnsMenu [data-oc-choice="f:cost"]').click();await key('Escape');await row('Brief').locator('[data-col="f:cost"]').click();await page.keyboard.type('12');await key('Enter');assert.equal(await row('Brief').locator('[data-col="f:cost"]').textContent(),'12');
 // Double-click opens the editor; the views' keys leave the window.
 await row('Brief').locator('.ptName').dblclick();await settle();assert.deepEqual(await ev(()=>[ProjectTasks.isOpen,editorIsOpen()&&editorDisplayedId===I.a]),[false,true]);
 await key('Alt+Digit6');await key('Alt+Digit3');assert.equal(await open(),false);
 // Full screen unless you made it smaller; the panel beside the list has the look of YTNH's own right panel.
 await page.evaluate(()=>{ProjectTasks.close();localStorage.removeItem('ytnh-project-tasks')});
 const p2=await browser.newPage({viewport:{width:1400,height:900}});p2.on('pageerror',e=>errors.push(e.message));await p2.goto(page.url());
 await p2.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const t=today().slice(0,7),P=createItem(db,'Todo',null);P.title='House';P.target={startMonth:t,endMonth:t};const a=createItem(db,'Todo',P.id);a.title='Brief';a.dueDate=today();a.content='Text\n\n[report.pdf](file:///C:/report.pdf)';window.A=a.id;selected=a.id;render();setItemPanel(true)});
 const look=(root,tab)=>p2.evaluate(async([root,tab])=>{setItemPanelTab(tab);await new Promise(r=>setTimeout(r,150));const pick=(q,ks)=>{const e=document.querySelector(root+' '+q);if(!e)return null;const c=getComputedStyle(e);return ks.map(k=>c[k]).join('|')};return [pick('.itemPanelTabs button[aria-selected=true]',['fontSize','lineHeight','padding','borderRadius','color','borderBottomColor']),pick('.itemPanelTabs',['height']),pick('.bpNotesText',['padding','fontSize','lineHeight']),pick('.fileKindIcon',['width','height']),pick('.fileLink',['border','padding','backgroundColor','fontSize']),pick('.filesBarButton',['border','backgroundColor'])]},[root,tab]);
 const own=[await look('#itemPanel','properties'),await look('#itemPanel','files')];assert.equal(own[1][3],'15px|15px');
 await p2.evaluate(()=>ProjectTasks.show());const size=()=>p2.evaluate(()=>{const r=document.querySelector('.ptBox').getBoundingClientRect();return r.width===innerWidth&&r.height===innerHeight});assert.equal(await size(),true,'full screen at first');
 await p2.locator('.ptRow',{hasText:'Brief'}).locator('.ptName').click();
 assert.deepEqual([await look('#ptSide','properties'),await look('#ptSide','files')],own);
 await p2.locator('[data-pt=full]').click();assert.equal(await size(),false);await p2.reload();await p2.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());ProjectTasks.show()});assert.equal(await size(),false,'the smaller window is remembered');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
