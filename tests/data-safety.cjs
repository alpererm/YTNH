// Bugs found in the 12/2026 review: a library that wouldn't open after restoring from Trash, one item's text saved
// into another, text damaged by the Markdown converter, order loops, local days, conflict copies and smaller ones.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:950},timezoneId:'Europe/Istanbul'}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2026-12-23T22:30:00Z')); // 24 December, 01:30 local time
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=()=>page.waitForTimeout(150),M=await ev(()=>IS_MAC?'Meta':'Control');
 const fresh=()=>ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.name='T.ytnh';window.mk=(type,title,parent,p={})=>{const i=createItem(db,type,parent?.id||null);i.title=title;Object.assign(i,p);return i}});

 // Restoring from Trash (or the Archive) below an archived parent keeps the library valid.
 await fresh();
 assert.deepEqual(await ev(()=>{const top=mk('Note','Top'),pa=mk('Note','Parent',top),ch=mk('Todo','Child',pa),grand=mk('Todo','Grandchild',ch);
   trashSubtree(db,ch.id);archiveSubtree(db,pa.id);const ok=restoreTrashed(db,ch.id);validateDatabase(db);
   return [ok,itemById(db,ch.parentId).title,ch.archived,grand.archived,grand.parentId===ch.id,restoredPlace(ch,pa)]}),[true,'Top',false,false,true,'Restored under “Top”; its parent is still archived']);
 assert.deepEqual(await ev(()=>{const pa=mk('Note','P2'),ch=mk('Todo','C2',pa);trashSubtree(db,ch.id);archiveSubtree(db,pa.id);restoreTrashed(db,ch.id);validateDatabase(db);migrateDatabase(JSON.parse(JSON.stringify(db)));return [ch.parentId,!!ch.rootId]}),[null,true]);
 // A library already saved that way opens again, with the item in the nearest active place.
 assert.deepEqual(await ev(()=>{const pa=mk('Note','P3'),ch=mk('Todo','C3',pa),deep=mk('Todo','C4',ch),broken=JSON.parse(JSON.stringify(db));
   broken.items.find(i=>i.id===pa.id).archived=true;let refused='';try{validateDatabase(JSON.parse(JSON.stringify(broken)))}catch(e){refused=e.message}
   const fixed=migrateDatabase(broken),c=fixed.items.find(i=>i.id===ch.id);return [refused,c.parentId,c.archived,fixed.items.find(i=>i.id===deep.id).parentId===ch.id]}),['Active item has an archived parent.',null,false,true]);

 // Cancelling Archive… or Delete… for another item leaves the editor and the selection on the same item.
 for(const act of ['Archive…','Delete…']){
   await fresh();await ev(()=>{const a=mk('Todo','AAA',null,{content:'body of A'});mk('Todo','BBB',null,{content:'body of B'});render();edit(a.id)});await settle();
   await page.locator('.row',{hasText:'BBB'}).first().click({button:'right'});await page.locator('[role=menuitem]',{hasText:act}).filter({visible:true}).click();
   await page.locator('#modalCancel').click();await settle();
   assert.deepEqual(await ev(()=>[$('editorTitle').value,itemById(db,selected).title]),['AAA','AAA'],act);
   await page.locator('#richEditor').click();await page.keyboard.type('!');await settle();
   assert.deepEqual(await ev(()=>{syncModelFromRich();return db.items.map(i=>i.title+(i.content.includes('!')?'!':''))}),['AAA!','BBB'],act);
 }
 // Confirming still archives the item that was asked about.
 await page.locator('.row',{hasText:'BBB'}).first().click({button:'right'});await page.locator('[role=menuitem]',{hasText:'Archive…'}).filter({visible:true}).click();await page.locator('#modalOK').click();await settle();
 assert.deepEqual(await ev(()=>db.items.map(i=>i.archived)),[false,true]);
 // Whatever changes the selection while the editor is open, its text is saved to the item it shows.
 await fresh();
 assert.deepEqual(await ev(()=>{const a=mk('Todo','AAA',null,{content:'body of A'}),b=mk('Todo','BBB',null,{content:'body of B'});render();edit(a.id);selected=b.id;syncModelFromRich();return [a.title,a.content,b.title,b.content]}),['AAA','body of A','BBB','body of B']);
 await page.locator('#richEditor').click();assert.equal(await ev(()=>itemById(db,selected).title),'AAA','clicking in the editor selects its item');

 // Markdown: what is read is written back, and reads as it should.
 const conv=m=>ev(m=>{const d=document.createElement('div');d.innerHTML=markdownToEditorHTML(m);const once=editorHTMLToMarkdown(d),html=d.firstElementChild.innerHTML;d.innerHTML=markdownToEditorHTML(once);return {text:d.textContent,once,twice:editorHTMLToMarkdown(d),html}},m);
 for(const m of ['**a *b* c**','**a *b***','***a* b**','***a** b*','***x***','*a **b** c*','**a**b','a**b**c','**a:**b','*a***b**','**a** b **c**','**a `b` *c***','[size 2\\*3\\*4](https://a.b/c)','[`npm i` docs](https://a.b)','[**x** y](https://a.b)','**[x](https://a.b)**','`$$`','`a $& b`',"`it$'s`",'`$1` and `$2`','\\*a\\*']){
   const r=await conv(m);assert.equal(r.once,m);assert.equal(r.twice,m);assert.ok(!r.text.includes('%%'),m);
 }
 assert.equal((await conv('**a *b* c**')).html,'<strong>a <em>b</em> c</strong>');
 assert.equal((await conv('**bold **text')).html,'<strong>bold </strong>text','bold saved with a space inside still reads');
 for(const t of ['5 * 3 * 2','2 ** 3 ** 4','* * x','a * b'])assert.equal((await conv('= '+t)).text,'= '+t);
 for(const [m,text,href] of [['see "https://a.b/c" now','see "https://a.b/c" now','https://a.b/c'],['<https://a.b/c> ok','<https://a.b/c> ok','https://a.b/c'],['(https://a.b/c)','(https://a.b/c)','https://a.b/c'],['https://a.b/c_(d).','https://a.b/c_(d).','https://a.b/c_(d)'],['https://a.b?x=1&copy=2!','https://a.b?x=1&copy=2!','https://a.b?x=1&copy=2'],['https://a.b/\\*x\\*','https://a.b/*x*','https://a.b/*x*']]){
   const r=await conv(m);assert.equal(r.text,text);assert.equal(await ev(h=>{const d=document.createElement('div');d.innerHTML=h;return d.querySelector('a').getAttribute('href')},r.html),href);
 }
 // Lists with * or +; a rule of stars and escaped stars are not lists.
 const kinds=m=>ev(m=>{const d=document.createElement('div');d.innerHTML=markdownToEditorHTML(m);return [...d.children].map(b=>b.dataset.mdblock)},m);
 assert.deepEqual(await kinds('* a\n  * b\n+ c\n* [x] d\n***\n* * *\n\\* e\n5 * 3'),['ul','ul','ul','check','hr','hr','p','p']);
 assert.equal(await ev(async()=>{await MarkdownImport.build(db,{name:'F',files:[{path:'a.md',text:'* one\n  + two\n\n```\n* code\n```\n\n* * *\n',created:new Date().toISOString()}]});return db.items.find(i=>i.title==='a').content.trim()}),'- one\n  - two\n\n```\n* code\n```\n\n* * *');
 // Typed: a multiplication stays, a real mark still formats, bold with italics inside survives reopening.
 const typed=async t=>{await ev(()=>{const i=mk('Note','N');render();edit(i.id);window.cur=i.id;focusBodyStart()});await page.keyboard.type(t);await page.waitForTimeout(40);return ev(()=>{syncModelFromRich();return itemById(db,cur).content.trim()})};
 assert.equal(await typed('5 * 3 * 2 = 30 '),'5 \\* 3 \\* 2 = 30');assert.equal(await typed('very *good* '),'very *good*');
 assert.equal(await typed('"https://a.b/c" '),'"[https://a.b/c](https://a.b/c)"');

 // Order: replacing a link the other way round is refused when a longer way round would make a loop.
 await fresh();
 assert.deepEqual(await ev(()=>{const [a,b,c]=['A','B','C'].map(t=>mk('Todo',t)),L=()=>[a,b,c].map(i=>(i.precedes||[]).map(x=>itemById(db,x).title).join());
   orderLink(a.id,b.id);orderLink(a.id,c.id);orderLink(c.id,b.id);
   return [orderLink(b.id,a.id),orderReverse(a.id,b.id),orderLinkRaw(b.id,a.id),L(),(orderUnlink(c.id,b.id),orderLink(b.id,a.id)),L()]}),[false,false,false,['B,C','','B'],true,['C','A','']]);

 // The day something was made is the local one.
 assert.deepEqual(await ev(()=>{const i=mk('Todo','Late');return [today(),stampDay(i.createdAt),i.createdAt.slice(0,10),filterItems(db,{createdFrom:today(),createdTo:today()}).length===db.items.length]}),['2026-12-24','2026-12-24','2026-12-23',true]);

 // "Keep both": the copy has everything the other computer's item had, and order links between the copies.
 await fresh();
 assert.deepEqual(await ev(()=>{const a=mk('Todo','Pay',null,{status:'Done',doneAt:'2026-12-20',dueDate:'2026-12-30'}),b=mk('Todo','Rep',null,{recurrence:{frequency:'daily',interval:2,startDate:'2026-12-01'}}),m=mk('Todo','Mile',null,{milestone:{targetWeek:'2027-W02'}}),p=mk('Todo','Proj',null,{target:{startMonth:'2027-01',endMonth:'2027-02'}});a.precedes=[m.id];
   const other=JSON.parse(JSON.stringify(db));for(const i of other.items)i.content='there';mergeConflictingCopy(db,other,null,'v1');validateDatabase(db);
   const c=t=>db.items.find(i=>i.title===t+' (other computer)');return [c('Pay').dueDate,c('Pay').doneAt,c('Rep').recurrence.interval,c('Mile').milestone.targetWeek,c('Proj').target.endMonth,c('Pay').precedes[0]===c('Mile').id,new Set(db.items.map(i=>i.id)).size===db.items.length]}),['2026-12-30','2026-12-20',2,'2027-W02','2027-02',true,true]);

 // Choosing the status an item already has is no change; Done on a repeating Task still marks its next day.
 await fresh();
 assert.deepEqual(await ev(()=>{const a=mk('Todo','A',null,{status:'On hold'}),r=mk('Todo','R',null,{recurrence:{frequency:'daily',interval:1,startDate:'2026-12-01'}}),n=undoStack.length;applyTodoStatus(a,'On hold');const same=undoStack.length-n;applyTodoStatus(r,'Done');return [same,undoStack.length-n,r.occurrenceStates]}),[0,1,{'2026-12-24':'Done'}]);

 // Quick Open: a date before tags counts; one that belongs to the words before it stays in the title.
 const end=t=>ev(t=>titleEndDate(t)?.title??null,t);
 for(const t of ['Report for next week','Finish by Friday','Gym every Friday','Notes from today'])assert.equal(await end(t),null,t);
 assert.equal(await end('Call Sam this Friday'),'Call Sam');
 await ev(()=>{render();focusAppArea(1)});await page.keyboard.press(M+'+KeyK');await page.waitForFunction(()=>document.activeElement.id==='refSearch');await page.keyboard.type('Lunch today #food');
 assert.match(await page.locator('#qoDate').innerText(),/^Scheduled: today/);await page.keyboard.press('Enter');await settle();
 assert.deepEqual(await ev(()=>{const i=db.items.at(-1);return [i.title,i.scheduledDates,i.explicitTags]}),['Lunch',['2026-12-24'],['food']]);

 // Readable text: the "Late" label in the dark theme and the names of the views.
 await ev(()=>{const o=mk('Todo','P',null,{target:{startMonth:'2026-12',endMonth:'2027-01'}});mk('Todo','L',o,{dueDate:'2026-12-01'});selected=o.id;render();appearance.theme='dark';applyTheme()});await ev(()=>focusAppArea(5));
 await page.locator('.bx-root .late-badge').first().waitFor();
 assert.equal(await page.locator('.bx-root .late-badge').first().evaluate(e=>getComputedStyle(e).color),'rgb(32, 33, 35)');
 await page.mouse.move(5,900);await page.waitForTimeout(250);
 assert.deepEqual(await ev(()=>[...document.querySelectorAll('#calendarControls .viewSeg>button')].map(b=>getComputedStyle(b).opacity)),['1','1','1']);

 assert.deepEqual(errors,[]);console.log('PASS Trash restore, editor owner, Markdown round trips, order loops, local days, conflict copies, Quick Open dates, contrast');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
