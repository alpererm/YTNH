// Board view, steps 5 and 6: importing a Boards app file (.board.json) once, as a new Note with its cards
// inside (fields, arrows, views, Milestone and Target kept); Mod+5 and the Quick Open commands for the Board.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const shot=name=>process.env.SHOT_DIR?process.env.SHOT_DIR+'/'+name:os.tmpdir()+'/'+name;
const M=require('../board/board-model.js');

// A small board file as the Boards app writes it: Todo built-ins, its own fields, a card inside a card,
// notes, an arrow and two views (one by a field YTNH keeps, one by Assigned, which YTNH leaves out).
function boardFile(){
 const doc=M.blank();
 doc.properties=doc.properties.filter(p=>p.id==='title');
 const add=(n,t,e,b)=>{const p=M.createProperty(n,t,e);if(b)p.builtin=b;doc.properties.push(p);return p};
 add('Status','text',{id:'todo-status',values:['Todo','Waiting for','On hold','Done','Cancelled']},'status');
 add('Scheduled','date',{id:'todo-scheduled',multi:true},'scheduled');
 add('Due','date',{id:'todo-due'},'due');
 add('Assigned','text',{id:'todo-assigned',multi:true},'assigned');
 add('Milestone','date',{id:'todo-milestone',bin:'week'},'milestone');
 add('Target','date',{id:'todo-target',bin:'month'},'target');
 const tags=add('Tags','tags',{values:['site','office']});
 const phase=add('Phase','text',{values:['Design','Build']});
 const crew=add('Crew','text',{values:['Plumber'],multi:true});
 const cost=add('Cost','number',{});
 const when=add('When','date',{bin:'week'});
 const ok=add('Approved','checkbox',{});
 const card=(title,extra={},kind)=>{const c=M.addCard(doc,{title,...extra});if(kind)c.kind=kind;return c};
 const a=card('Install valves',{'todo-status':'Waiting for','todo-scheduled':['2026-12-17','2026-12-24'],'todo-due':'2026-12-31',[tags.id]:['site','Heat pump'],[phase.id]:'Build',[crew.id]:['Plumber','Welder'],[cost.id]:1200,[when.id]:{from:'2026-12-14',to:'2026-12-27'},[ok.id]:true,'todo-assigned':['Ali']},'todo');
 a.notes='Check the **valve** sizes.';
 const b=card('Pressure test',{'todo-status':'Done','todo-milestone':'2026-12-23','todo-target':{from:'2026-12-01',to:'2027-02-28'}},'todo');
 const n=card('Supplier quotes',{[phase.id]:'Design'});
 const inner=card('Quote from Acme',{},'todo');inner.parent=n.id;
 M.addConnection(doc,a.id,b.id);
 doc.views=[];
 const v1=M.createView(doc,'By phase');v1.x=phase.id;v1.y='todo-scheduled';v1.labels=[cost.id];doc.views.push(v1);
 const v2=M.createView(doc,'By person');v2.x='todo-assigned';v2.y=null;doc.views.push(v2);
 doc.activeView=v1.id;
 return JSON.stringify({...M.validate(doc),lock:{by:'x',at:1},editors:{x:{name:'Someone',at:1}}},null,1);
}

(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'board-import-')),file=path.join(dir,'Boiler replacement.board.json');
 fs.writeFileSync(file,boardFile());
 try{
 const page=await browser.newPage({viewport:{width:1800,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const x=createItem(db,'Note');x.title='Existing';db.boardFields=[{id:'old',name:'Phase',type:'list',values:['Plan']}];
   selected=x.id;render();
 });
 const ev=(f,arg)=>page.evaluate(f,arg);

 // ☰ → Import → Import Board File…
 const chooser=page.waitForEvent('filechooser');
 await ev(()=>{$('importBoardFile').click()});
 await (await chooser).setFiles(file);
 await page.waitForFunction(()=>db.items.some(i=>i.title==='Boiler replacement'));
 assert.match(await page.locator('#toast').innerText(),/Imported 4 cards, 1 arrow and 1 view into “Boiler replacement”/);
 const r=await ev(()=>{
   const home=db.items.find(i=>i.title==='Boiler replacement'),by=t=>db.items.find(i=>i.title===t),f=n=>db.boardFields.find(x=>x.name===n);
   const a=by('Install valves'),b=by('Pressure test'),n=by('Supplier quotes'),q=by('Quote from Acme');
   return {home:[home.type,home.parentId],kids:childrenOf(db,home.id).map(i=>[i.title,i.type]),inner:[q.parentId===n.id,q.type],
     a:{status:a.status,dates:a.scheduledDates,due:a.dueDate,tags:a.explicitTags,content:a.content,values:Object.fromEntries(Object.entries(a.boardValues).map(([k,v])=>[db.boardFields.find(x=>x.id===k).name,v])),precedes:a.precedes?.map(id=>itemById(db,id).title)},
     b:{status:b.status,milestone:b.milestone,target:b.target},
     fields:db.boardFields.map(x=>[x.name,x.type,x.values||null]),phaseReused:f('Phase').id==='old',
     views:home.boardViews.list.map(v=>[v.name,v.x.replace(/:[^:]+(:|$)/,':*$1'),v.y,v.show.map(id=>db.boardFields.find(x=>x.id===id).name)]),
     selected:selected===home.id,mode:calendarMode};
 });
 assert.deepEqual(r.home,['Note',null]);
 assert.deepEqual(r.kids,[['Install valves','Todo'],['Pressure test','Todo'],['Supplier quotes','Note']]);
 assert.deepEqual(r.inner,[true,'Todo'],'a card inside a card becomes an item inside the item');
 assert.deepEqual(r.a,{status:'Waiting for',dates:['2026-12-17','2026-12-24'],due:'2026-12-31',tags:['site','heat-pump'],content:'Check the **valve** sizes.',
   values:{Phase:'Build',Crew:['Plumber','Welder'],Cost:1200,When:{from:'2026-12-14',to:'2026-12-27'},Approved:true},precedes:['Pressure test']});
 assert.deepEqual(r.b,{status:'Done',milestone:{targetWeek:'2026-W52'},target:{startMonth:'2026-12',endMonth:'2027-02'}});
 assert.deepEqual(r.fields,[['Phase','list',['Plan','Design','Build']],['Crew','several',['Plumber','Welder']],['Cost','number',null],['When','date',null],['Approved','checkbox',null]]);
 assert.ok(r.phaseReused,'a field with the same name and type is reused');
 assert.deepEqual(r.views,[['By phase','f:*','scheduled-week',['Cost']]],'the view by Assigned is left out');
 assert.ok(r.selected&&r.mode==='board','the new board opens');
 // The done card (and its arrow) shows with Show inactive, as in the Calendar.
 await ev(()=>{$('showDone').checked=true;$('showDone').dispatchEvent(new Event('change'))});
 await page.waitForSelector('.bx-root .card');
 assert.deepEqual(await page.locator('.bx-root .colhead').allInnerTexts().then(t=>t.map(x=>x.split('\n')[0].split('·')[0].trim())),['Design','Build','(empty)']);
 assert.equal(await page.locator('.bx-root .foldcol').textContent(),'Plan','a column without cards is folded');
 assert.equal(await page.locator('.bx-root g.arrow[data-arrow]').count(),1);
 await page.waitForTimeout(500);await page.screenshot({path:shot('board-import.png')});
 // One Undo step takes the whole import back.
 await ev(()=>undo());
 assert.deepEqual(await ev(()=>[db.items.map(i=>i.title),db.boardFields.length]),[['Existing'],1]);
 await ev(()=>redo());

 // Not a board file: it says so and changes nothing.
 fs.writeFileSync(path.join(dir,'notes.json'),'{"hello":1}');
 const chooser2=page.waitForEvent('filechooser');
 await ev(()=>{$('importBoardFile').click()});
 await (await chooser2).setFiles(path.join(dir,'notes.json'));
 await page.waitForFunction(()=>/isn’t a board file/.test(document.querySelector('#toast')?.innerText||''));
 assert.equal(await ev(()=>db.items.length),6,'nothing added');

 // The ☰ Import submenu lists it after Markdown.
 assert.deepEqual(await ev(()=>{organizeAppMenu();return [...document.querySelectorAll('#appSubmenuImport button, #appSubmenuImport [id]')].map(b=>b.id||b.textContent).filter(Boolean).slice(0,2)}),['importMarkdownFolder','importBoardFile']);

 // Mod+5 shows the Board (like Mod+4 Targets); the button's tooltip says so.
 const mod=process.platform==='darwin'?'Meta':'Control';
 await ev(()=>{setView('outline');calendarMode='weeks';showCalendar()});
 await page.keyboard.press(mod+'+5');
 await page.waitForFunction(()=>calendarMode==='board'&&!!document.querySelector('.bx-root'));
 assert.equal(await page.locator('#boardMode').getAttribute('aria-keyshortcuts'),process.platform==='darwin'?'Meta+5':'Control+5');

 // Quick Open commands.
 const titles=await ev(()=>{selected=db.items.find(i=>i.title==='Supplier quotes').id;return quickOpenCommands().map(c=>c.title)});
 for(const t of ['Show Board','Import Board File…','Board: Fields…','Item: Open as Board','Item: Board Fields…'])assert.ok(titles.includes(t),t);
 await ev(()=>{quickOpenCommands().find(c=>c.title==='Item: Open as Board').run()});
 await page.waitForFunction(()=>document.querySelector('#calendarPeriodTitle')?.textContent==='Supplier quotes');
 await page.waitForFunction(()=>[...document.querySelectorAll('.bx-root .card')].some(c=>/Quote from Acme/.test(c.innerText)));
 assert.deepEqual(await page.locator('.bx-root .card').allInnerTexts().then(t=>t.map(x=>x.split('\n')[0].trim())),['Quote from Acme']);

 // Help has a Board section.
 await ev(()=>openHelp());
 await page.locator('.helpNavItem',{hasText:/^Board$/}).click();
 assert.match(await ev(()=>document.querySelector('#modalExtra').textContent),/Drag a card's edge to stretch it/);
 await ev(()=>closeModalShell());
 assert.deepEqual(errors,[]);
 console.log('board import checks passed');
 }finally{await browser.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exit(1)});
