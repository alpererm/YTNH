// The findings of the independent inspection of the browser version (January 2027).
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),http=require('node:http'),{pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),webkitRun=process.env.BROWSER_ENGINE==='webkit';
(async()=>{
 const browser=await (webkitRun?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 const errors=[];let server,dir;
 async function test(name,fn){await fn();assert.deepEqual(errors,[]);console.log('PASS '+name)}
 const watch=p=>{p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(12000);return p};
 try{
 const page=watch(await browser.newPage({viewport:{width:1500,height:900}}));await page.goto(pathToFileURL(path.join(root,'app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a);
 await test('a failed save is tried again by itself, and a bar stays until it works',async()=>{
  await page.clock.install();
  await ev(()=>{installDatabase(createEmptyDatabase());window.i=createItem(db,'Note');window.fail='Disk full';window.writes=0;storage.name='Lib';storage.handle={sqlite:true,saveModel:async()=>{if(fail)throw Error(fail);writes++;return {mode:'direct',name:'Lib'}}};i.title='A';touch(db,i)});
  await page.clock.runFor(2500);await page.waitForFunction(()=>saveState==='Save failed');
  const bar=page.locator('#saveNotice');assert(await bar.isVisible());assert.match(await bar.textContent(),/not saved: Disk full\..*keeps trying/);
  assert.deepEqual(await ev(()=>{const r=$('layout').getBoundingClientRect();return [Math.round(r.top)>20,Math.round(r.bottom)]}),[true,900],'the app stays within the window');
  // A minute later, and after more typing, it is still there.
  await ev(()=>{i.title='B';touch(db,i)});await page.clock.runFor(60000);assert(await bar.isVisible());
  await ev(()=>{fail=null});await page.clock.runFor(31000);await page.waitForFunction(()=>!dirty);assert.equal(await ev(()=>writes),1);assert(await bar.isHidden());
  // Retry, and Save, try at once.
  await ev(async()=>{fail='No';i.title='C';touch(db,i);await requestDatabaseSave()});await ev(()=>{fail=null});await bar.getByRole('button',{name:'Retry'}).click();await page.waitForFunction(()=>!dirty);assert(await bar.isHidden());
  await ev(async()=>{fail='No';i.title='D';touch(db,i);await requestDatabaseSave();fail=null;await requestDatabaseSave({manual:true})});assert.equal(await ev(()=>dirty),false);
  // A conflict is never retried, and the recovery window says what happened.
  await ev(async()=>{fail='This library changed while open in another tab or window.';storage.handle.web=true;i.title='E';touch(db,i);await requestDatabaseSave();fail=null});await page.clock.runFor(60000);
  assert.equal(await ev(()=>dirty),true);assert.match(await bar.textContent(),/changed in another tab.*not saved/);await bar.getByRole('button',{name:'Options…'}).click();assert.match(await page.locator('#modalText').textContent(),/changed in another tab.*saving is stopped/);
  await ev(()=>{closeModalShell();storage.handle=null;resetAutosave();markClean()});
 });
 await page.clock.resume();
 const body=()=>ev(()=>itemById(db,selected).content),openNote=text=>ev(t=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const i=createItem(db,'Note');i.title='T';i.content=t;edit(i.id);setView('editor');markClean()},text);
 await test('opening and closing a note never changes it',async()=>{
  const text='* one\n* two\n\n1. a\n1. b\n1. c\n\n|a|b|\n|:---|---:|\n| 1 | 2 | third |\n| 4 |\n\n***';
  await openNote(text);assert.equal(await page.locator('#richEditor tr').nth(1).locator('td').nth(2).textContent(),'third');
  await ev(()=>{syncModelFromRich();$('richEditor').focus();$('richEditor').blur();setView('calendar')});assert.equal(await body(),text);assert.equal(await ev(()=>dirty),false);
 });
 await test('a table is as wide as its longest row, also after an edit',async()=>{
  await openNote('| a | b |\n|---|---|\n| 1 | 2 | third |\nafter');
  await ev(()=>{const w=document.createTreeWalker($('richEditor'),4);let t;while(t=w.nextNode())if(t.data==='after'){t.data='after!';break}$('richEditor').dispatchEvent(new InputEvent('input',{bubbles:true}));syncModelFromRich()});
  assert.equal(await body(),'| a | b |  |\n|---|---|---|\n| 1 | 2 | third |\nafter!');
  // Typed away and back: the note's own text again.
  await openNote('* x');await ev(()=>{const t=[...$('richEditor').querySelectorAll('*')].flatMap(e=>[...e.childNodes]).find(n=>n.nodeType===3&&n.data.includes('x'));t.data='xy';syncModelFromRich();window.mid=itemById(db,selected).content;t.data='x';syncModelFromRich()});assert.equal(await ev(()=>mid),'- xy');assert.equal(await body(),'* x');
 });
 await test('dates in Dutch, with dashes, and before 2026',async()=>{
  const base=await ev(()=>['31-12-2026','31-12-2024','5 januari','12 mei 2027','3 mrt 2027','morgen','Overmorgen','vandaag','volgende week','volgende vrijdag','vrijdag','over 3 dagen','over een week','over 2 maanden','eind van de maand','15 Dec 2025','29-02-2027','1-1-1999'].map(s=>parseTitleDate(s,new Date(2027,0,6,12)))); // a Wednesday
  assert.deepEqual(base,['2026-12-31','2024-12-31','2028-01-05','2027-05-12','2027-03-03','2027-01-07','2027-01-08','2027-01-06','2027-01-11','2027-01-15','2027-01-08','2027-01-09','2027-01-13','2027-03-06','2027-01-31','2025-12-15',null,null]);
  assert.deepEqual(await ev(()=>['Bel Sam op vrijdag','Rapport voor morgen','Sprint 12-5','Bel Sam 31-12-2027'].map(t=>titleEndDate(t)?.title||null)),['Bel Sam',null,null,'Bel Sam']);
 });
 await test('Replace image puts the new picture in the note',async()=>{
  await ev(()=>{const hash=n=>String(n).repeat(64);window.notesDesktop={sqlite:{imageEditing:true,async importImage(id,data){const b=atob(data);if(!b.startsWith('GIF8')&&!b.startsWith('\x89PNG'))throw new Error('Unsupported image');return {hash:hash(2),extension:'gif',bytes:b.length}},async readImage(){return null}}};
   initManagedImageImports();installDatabase(createEmptyDatabase());storage.handle={sqlite:true,id:'t'};db.imageAssets={[hash(1)]:{extension:'gif',bytes:1,name:'Old'}};const i=createItem(db,'Note');i.content='![Old](assets/'+hash(1)+'.gif)';edit(i.id);setView('editor')});
  await page.locator('#richEditor [data-mdblock=image] figure').click({button:'right'});const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByText('Replace image',{exact:true}).click()]);
  await chooser.setFiles({name:'new.gif',mimeType:'image/gif',buffer:Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')});
  await page.waitForFunction(()=>itemById(db,selected).content==='![Old](assets/'+'2'.repeat(64)+'.gif)');
 });

 await test('the Outline is a clean tree, and the Calendar has no button inside a button',async()=>{
  const bad=await ev(()=>{
   installDatabase(createEmptyDatabase());const p=createItem(db,'Todo');p.title='Project';p.target={startMonth:today().slice(0,7),endMonth:today().slice(0,7)};const n=createItem(db,'Note');n.title='Parent';for(let k=0;k<3;k++){const t=createItem(db,'Todo',k?n.id:p.id);t.title='T'+k;t.scheduledDates=[today()]}
   const due=createItem(db,'Todo');due.title='Due';due.dueDate=today();const m=createItem(db,'Todo');m.title='Mile';m.milestone={targetWeek:isoWeekKey(today())};setOutlineTasksHidden(false);render();showCalendar();setView('calendar');
   const out=[],own=e=>{const r=e.getAttribute('role');if(r==='treeitem')return;if(r||e.matches('button,a,input,[tabindex]'))return out.push('tree: '+e.className);[...e.children].forEach(own)};[...$('tree').children].forEach(own);
   for(const e of document.querySelectorAll('#calendarBody :is(button,[role=button]) :is(button,a[href],[role=button],[tabindex])'))out.push('nested: '+e.className);
   return [out,document.querySelectorAll('#calendarBody .itemMarker').length>0,[...document.querySelectorAll('#tree .outlineSectionHead,#tree .row')].map(e=>e.getAttribute('aria-level')).join('')]});
  assert.deepEqual(bad[0],[]);assert(bad[1]);assert.match(bad[2],/^12/,'rows stand one level below their heading');assert.equal(await ev(()=>$('richEditor').tabIndex),0);
  // The marker in the Calendar still ticks its Task.
  await page.locator('#calendarBody .chip',{hasText:'T1'}).locator('.itemMarker').first().click();assert.equal(await ev(()=>db.items.find(i=>i.title==='T1').status),'Done');
 });
 await test('five thousand rows: a redraw lays them out once, and the Outline stays where it was',async()=>{
  const r=await ev(async()=>{
   installDatabase(createEmptyDatabase());historyLock=true;for(let a=0;a<100;a++){const P=createItem(db,'Note');P.title='A'+a;for(let t=0;t<49;t++)createItem(db,t%3?'Todo':'Note',P.id).title='Row '+a+'.'+t}historyLock=false;for(const i of db.items)i.collapsed=false;render();
   const t=$('tree');t.scrollTop=40000;const top=t.scrollTop,ask=document.querySelector.bind(document);let asked=0;document.querySelector=s=>{if(/plan-filter/.test(s))asked++;return ask(s)};const at=performance.now();renderTree();const ms=performance.now()-at;delete document.querySelector;
   return {rows:t.querySelectorAll('.row').length,ms,asked,kept:Math.abs(t.scrollTop-top)<2}});
  assert(r.rows>4900);assert(r.kept);assert(r.asked<5,'the filter boxes are not searched for every row');assert(r.ms<2500,Math.round(r.ms)+' ms');
 });
 await test('a phone held upright shows one pane at a time',async()=>{
  const phone=watch(await browser.newPage({viewport:{width:390,height:844}}));await phone.goto(pathToFileURL(path.join(root,'app.html')).href);
  assert(await phone.locator('#paneBar').isHidden());
  await phone.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const i=createItem(db,'Note');i.title='On a phone';i.content='text';i.scheduledDates=[today()];render()});
  const tap=t=>phone.locator('#paneBar').getByText(t,{exact:true}).click(),seen=()=>phone.evaluate(()=>[document.documentElement.scrollWidth<=390,...['.treepanel','.mainpanel'].map(s=>Math.round(document.querySelector(s).getBoundingClientRect().width)),editorIsOpen()]);
  await tap('Outline');assert.deepEqual((await seen()).slice(0,3),[true,390,0]);
  await phone.locator('#tree .row .title').first().click();await phone.waitForFunction(()=>editorIsOpen()&&$('layout').dataset.pane==='main');assert.deepEqual(await seen(),[true,0,390,true]);assert(await phone.locator('#editorSidebar').isHidden());
  await tap('Details');const box=await phone.locator('#editorSidebar').boundingBox();assert(box.width>380);await tap('Details');assert(await phone.locator('#editorSidebar').isHidden());
  await tap('Calendar');assert.deepEqual(await seen(),[true,0,390,false]);await tap('Outline');await tap('Calendar');await phone.waitForTimeout(200);assert.match(await phone.locator('#calendarPeriodTitle').textContent(),/20\d\d/);
  await phone.setViewportSize({width:1200,height:800});assert(await phone.locator('#paneBar').isHidden());assert.deepEqual((await seen()).slice(1,3).map(w=>w>300),[true,true],'both panes again on a wide window');await phone.close();
 });

 // ---- The built browser version --------------------------------------------------------------------------------
 dir=fs.mkdtempSync(path.join(os.tmpdir(),'ytnh-independent-'));const file=path.join(dir,'y.html');execFileSync(process.execPath,[path.join(root,'scripts/build-web.cjs'),file],{stdio:'pipe'});const html=fs.readFileSync(file);
 server=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html; charset=utf-8'});r.end(html)});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/y.html';
 const context=await browser.newContext({viewport:{width:1400,height:900}});
 await context.addInitScript(()=>{const folder=()=>navigator.storage.getDirectory();window.showOpenFilePicker=async()=>[await (await folder()).getFileHandle('Work.ytnh')];window.showSaveFilePicker=async({suggestedName})=>(await folder()).getFileHandle(suggestedName,{create:true})});
 const one=watch(await context.newPage());await one.goto(url);await one.locator('.welcomeEmpty').waitFor();
 await test('the same library in a second tab is noticed before typing',async()=>{
  await one.evaluate(async()=>{const d=createEmptyDatabase();createItem(d,'Note').title='First';await window.notesDesktop.sqlite.newLibrary(d,'Two tabs')});await one.waitForFunction(()=>!!db&&storage.name==='Two tabs');
  const two=watch(await context.newPage());await two.goto(url);await two.waitForFunction(()=>!!db);
  await two.locator('#saveNotice').getByText('already open in another tab').waitFor();assert(await one.locator('#saveNotice').count()===0||await one.locator('#saveNotice').isHidden());
  // The first tab saves; the second says so when you come back to it, and loads it again.
  await one.evaluate(async()=>{db.items[0].title='Changed in one';markDirty();await requestDatabaseSave()});
  await two.evaluate(()=>window.dispatchEvent(new Event('focus')));await two.locator('#saveNotice').getByText('was changed in another tab').waitFor();
  await two.getByRole('button',{name:'Load Again'}).click();await two.waitForFunction(()=>db.items[0].title==='Changed in one');assert(await two.locator('#saveNotice').isHidden());
  // Its own saves are not taken for someone else's, and a tab left alone says nothing.
  await two.evaluate(async()=>{db.items[0].title='Two';markDirty();await requestDatabaseSave();window.dispatchEvent(new Event('focus'))});await two.waitForTimeout(300);assert(await two.locator('#saveNotice').isHidden());
  await one.close();await two.reload();await two.waitForFunction(()=>!!db);await two.waitForTimeout(300);assert(await two.locator('#saveNotice').count()===0||await two.locator('#saveNotice').isHidden());
  // Earlier versions: the newest 40, then one a day for a month.
  const kept=await two.evaluate(async()=>{
   const id=storage.handle.id,open=()=>new Promise((y,n)=>{const r=indexedDB.open('ytnh-web');r.onsuccess=()=>y(r.result);r.onerror=n}),d=await open(),day=86400000,noon=new Date();noon.setHours(12,0,0,0);
   await new Promise(y=>{const t=d.transaction('backups','readwrite'),s=t.objectStore('backups');s.delete(IDBKeyRange.bound([id,-Infinity],[id,Infinity]));for(let n=1;n<=40;n++)for(const h of [0,2,4])s.put({library:id,savedAt:+noon-n*day+h*3600000,text:'{}'});t.oncomplete=y});
   db.items[0].title='More';markDirty();await requestDatabaseSave();await new Promise(r=>setTimeout(r,500));
   return new Promise(y=>{const r=d.transaction('backups').objectStore('backups').getAll(IDBKeyRange.bound([id,-Infinity],[id,Infinity]));r.onsuccess=()=>y(r.result.map(b=>({age:Math.round((+noon-b.savedAt)/day*24)/24,hour:new Date(b.savedAt).getHours()})).filter(b=>b.age>0).reverse())})});
  assert(kept.length>=39+16&&kept.length<=39+19,String(kept.length));const late=kept.slice(39).map(k=>Math.ceil(k.age));assert.equal(new Set(late).size,late.length,'one a day');assert(late.at(-1)>=29&&late.at(-1)<=31,'for a month');
  await two.close();
 });
 if(!webkitRun)await test('the library file no longer grows with every autosave, and Keep Both still knows what changed',async()=>{
  const p=watch(await context.newPage());await p.goto(url);await p.waitForFunction(()=>!!db);
  await p.evaluate(async()=>{window.ask=null;$('newFile').click()});await p.locator('dialog.libraryDialog[open] input').fill('Work');await p.getByRole('button',{name:'Save as File…'}).click();await p.waitForFunction(()=>storage.name==='Work.ytnh'&&!window.notesDesktop.sqlite.busy);
  const size=()=>p.evaluate(async()=>{const f=await (await (await navigator.storage.getDirectory()).getFileHandle('Work.ytnh')).getFile(),k=await YTNHCore.openPackage(new Uint8Array(await f.arrayBuffer()));await k.repo.check();const n=[f.size,k.repo.value('SELECT COUNT(*) FROM commits'),k.repo.value('SELECT COUNT(*) FROM changes')];k.repo.close();return n});
  const save=async()=>{await p.evaluate(()=>$('saveFile').click());await p.waitForFunction(()=>!window.notesDesktop.sqlite.busy&&storage.handle.syncLabel==='Saved'&&!dirty)};
  const edits=n=>p.evaluate(async n=>{const i=db.items[0]||createItem(db,'Note');for(let k=0;k<n;k++){i.content='Text '+k%10;touch(db,i);await requestDatabaseSave()}},n);
  await edits(2);await save();const before=await size();await edits(60);await save();const after=await size();
  assert.equal(after[1],before[1]+1,'sixty autosaves are one revision in the file');assert(after[2]<=before[2]+2);assert(after[0]-before[0]<3000,after[0]-before[0]+' bytes more');
  await edits(5);await save();await p.reload();await p.waitForFunction(()=>!!db);assert.equal(await p.evaluate(()=>db.items[0].content),'Text 4');
  await p.close();
 });
 }finally{await browser.close();server?.close();if(dir)fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exit(1)});
