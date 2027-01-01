// Faults found in the January 2027 check: moving unfinished Tasks, one item's dates, On hold, progress after archiving,
// a deleted line that held a Task, dates typed in {…}, characters typed with Option, Help's pages, Tab through the
// Calendar and Projects, and buttons in narrow windows.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 await page.addInitScript(()=>{Object.defineProperty(Navigator.prototype,'platform',{get:()=>'MacIntel'});try{localStorage.setItem('ytnh-outline-sections','off')}catch{}});
 await page.clock.setFixedTime(new Date(2027,0,1,9)); // a Friday
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=(ms=90)=>page.waitForTimeout(ms),key=async k=>{await page.keyboard.press(k);await settle(50)},toastText=()=>page.locator('#toast').textContent();
 const fresh=list=>ev(list=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.name='T.ytnh';window.I={};for(const {k,type='Todo',parent,...x} of list){const i=createItem(db,type,parent?I[parent]:null);Object.assign(i,x);I[k]=i.id}selected=null;closeRightEditor?.();calendarMode='weeks';showCalendar();render()},list);
 const item=(k,p)=>ev(([k,p])=>itemById(db,I[k])[p],[k,p]);

 // Move unfinished: from Friday with weekends hidden to Monday; the message and the question name both days.
 await fresh([{k:'a',title:'A',scheduledDates:['2027-01-01']},{k:'b',title:'B',scheduledDates:['2027-01-01'],status:'Done'},{k:'old',title:'Old',scheduledDates:['2026-12-30']}]);
 assert.equal(await ev(()=>{appearance.hideWeekends=true;return weekendsHidden()}).catch(()=>null)??true,true);
 const hidden=await ev(()=>weekendsHidden()),next=await ev(()=>nextPlanningDay('2027-01-01'));assert.equal(next,hidden?'2027-01-04':'2027-01-02');
 assert.equal(await ev(()=>nextPlanningDay('2026-12-30')),'2027-01-01','a passed day goes to today, not to the day after it');
 await ev(()=>offerPostponement('2027-01-01'));const question=await page.locator('#modalText').textContent();assert.match(question,/Move 1 unfinished Task from today \(.*1 Jan.*\) to /);
 await page.locator('#modalOK').click();await settle();assert.deepEqual(await item('a','scheduledDates'),[next]);assert.deepEqual(await item('b','scheduledDates'),['2027-01-01']);

 // One item's dates: a late Task with a passed Scheduled date leaves Late as a whole.
 await fresh([{k:'a',title:'A',dueDate:'2026-12-28',scheduledDates:['2026-12-20','2026-12-27']},{k:'hold',title:'Hold',dueDate:'2026-12-20',status:'On hold'},{k:'n',title:'None'}]);
 assert.equal(await ev(()=>whenGroupOf(itemById(db,I.a))),'1-overdue');
 assert.deepEqual(await ev(()=>itemMoveChoices(itemById(db,I.a),0,0).map(c=>c[0])),['Move to today','Move to tomorrow','Move to next Monday','Move to…']);assert.deepEqual(await ev(()=>itemMoveChoices(itemById(db,I.n),0,0)),[]);
 await ev(()=>itemMoveChoices(itemById(db,I.a),0,0)[1][1]());await settle();assert.equal(await item('a','dueDate'),'2027-01-02');assert.deepEqual(await item('a','scheduledDates'),['2026-12-20','2027-01-02']);assert.notEqual(await ev(()=>whenGroupOf(itemById(db,I.a))),'1-overdue');assert.doesNotMatch(await toastText(),/still late/);
 // On hold is late nowhere.
 assert.notEqual(await ev(()=>whenGroupOf(itemById(db,I.hold))),'1-overdue');
 console.log('PASS moving unfinished Tasks and one item; On hold is never late');

 // A heading turned back into a Note: what it held is where it will be after reopening.
 await fresh([{k:'h1',type:'Note',title:'H1',heading:true},{k:'h2',type:'Note',title:'H2',heading:true},{k:'x',title:'X',parent:'h2'}]);await ev(()=>convertHeadingToNote(itemById(db,I.h2)));await settle();
 const same=()=>ev(()=>JSON.stringify(migrateDatabase(JSON.parse(JSON.stringify(db))).items.map(i=>[i.title,i.parentId,i.order]))===JSON.stringify(db.items.map(i=>[i.title,i.parentId,i.order])));
 assert.equal(await ev(()=>JSON.stringify(migrateDatabase(JSON.parse(JSON.stringify(db))).items.map(i=>[i.title,i.parentId,i.order]))===JSON.stringify(db.items.map(i=>[i.title,i.parentId,i.order]))),true,'reopening moves nothing');
 await fresh([{k:'h1',type:'Note',title:'H1',heading:true},{k:'h2',type:'Note',title:'H2',heading:true},{k:'x',title:'X',parent:'h2'}]);await ev(()=>convertHeadingToParent(itemById(db,I.h2)));await settle();assert.equal(await same(),true,'a heading turned into a parent item too');

 // Restoring a branch whose inner item was deleted earlier, its place taken since: it opens again, and nothing in it counts as deleted.
 for(const linked of [false,true])for(const how of ['archive','delete']){
  await fresh([{k:'p',type:'Note',title:'P'},{k:'a',title:'A',parent:'p'},{k:'b',title:'B',parent:'p'},{k:'c',title:'C',parent:'p'}]);
  const r=await ev(({linked,how})=>{
   if(linked)new OutlineLocations(db).commit(false);
   const go=id=>how==='delete'?trashSubtree(db,id):archiveSubtree(db,id,true);
   go(I.c);const d=createItem(db,'Note',I.p);d.title='D';go(I.p);if(how==='delete')restoreTrashed(db,I.p);else archiveSubtree(db,I.p,false);
   const again=migrateDatabase(JSON.parse(JSON.stringify(db)));return {orders:new Set(childrenOf(db,I.p).map(i=>i.order)).size,n:childrenOf(db,I.p).length,again:again.items.length,deleted:db.items.filter(i=>i.trashedAt).length};
  },{linked,how});
  assert.deepEqual(r,{orders:4,n:4,again:5,deleted:0},`${linked?'linked':'plain'} ${how}`);
 }

 // Archiving finished Tasks keeps a Project's progress; deleting them doesn't count.
 await fresh([{k:'p',title:'P',target:{startMonth:'2027-01',endMonth:'2027-02'}},{k:'d',title:'D',parent:'p',status:'Done'},{k:'x',title:'X',parent:'p',status:'Done'},{k:'o',title:'O',parent:'p'}]);
 const progress=()=>ev(()=>{const r=projectProgress(itemById(db,I.p));return [r.done,r.total]});assert.deepEqual(await progress(),[2,3]);
 await ev(()=>{archiveSubtree(db,I.d,true);render()});await settle();assert.deepEqual(await progress(),[2,3]);
 await ev(()=>{trashSubtree(db,I.x);render()});await settle();assert.deepEqual(await progress(),[1,2]);

 // ⌘A selects everything only in a browser on a Mac; the CI runs on Linux.
 const selectNote=()=>ev(()=>{$('richEditor').focus();getSelection().selectAllChildren($('richEditor'))});
 // A deleted line that held a Task: the Task stays, and the message offers to delete it.
 await fresh([{k:'n',type:'Note',title:'N'}]);await ev(()=>{edit(I.n);$('richEditor').focus();focusBodyStart()});await page.keyboard.type('See {call Anna !monday} now');await settle();
 const made=await ev(()=>{const i=db.items.find(i=>i.type==='Todo');return {title:i?.title,due:i?.dueDate}});assert.deepEqual(made,{title:'call Anna',due:'2027-01-04'},'a date typed in braces counts without a pick');
 await selectNote();await key('Backspace');await settle(500);assert.match(await toastText(),/“call Anna” stays in the Outline\. · Delete the Task too/);assert.equal(await ev(()=>db.items.find(i=>i.title==='call Anna').archived||false),false);
 await key('Meta+z');await settle(500);assert.doesNotMatch(await page.locator('#toast').isVisible()?await toastText():'',/stays in the Outline/,'Undo takes the message away');
 await selectNote();await key('Backspace');await settle(500);await page.locator('#toast .toastAction').click();await settle();assert.equal(await ev(()=>!!db.items.find(i=>i.title==='call Anna').trashedAt),true);
 // “@home” is text.
 await ev(()=>{edit(I.n);$('richEditor').focus()});await page.keyboard.type('{fix tap @home}');await settle();assert.equal(await ev(()=>db.items.find(i=>/fix tap/.test(i.title))?.title),'fix tap @home');
 console.log('PASS progress after archiving, the message for a lost Task and dates typed in braces');

 // On a Mac, Option with a digit or letter types its character in a text field, and is the shortcut elsewhere.
 const option=(code,ch,shift=false)=>ev(([code,ch,shift])=>{const e=new KeyboardEvent('keydown',{code,key:ch,altKey:true,shiftKey:shift,bubbles:true,cancelable:true});document.activeElement.dispatchEvent(e);return e.defaultPrevented},[code,ch,shift]);
 await ev(()=>{edit(I.n);$('richEditor').focus()});for(const [c,ch,s] of [['Digit2','€'],['Digit3','#'],['Digit5','['],['KeyC','Ç',true],['KeyT','ˇ',true]])assert.equal(await option(c,ch,!!s),false,ch+' is typed in the note');
 await ev(()=>$('editorTitle').focus());assert.equal(await option('Digit3','#'),false);assert.equal(await ev(()=>editorIsOpen()),true);
 await ev(()=>{closeRightEditor();focusOutlineItem(I.n)});assert.equal(await option('Digit4','¢'),true);assert.equal(await ev(()=>calendarMode),'years');

 // Help lists every page of its text.
 await ev(()=>openHelp());await settle();assert.deepEqual(await ev(()=>{const source=openHelp.toString();const names=[...source.matchAll(/<details[^>]*><summary>([^<$]+)<\/summary>/g)].map(m=>m[1].replace(/&amp;/g,'&')),shown=[...document.querySelectorAll('.helpNavItem')].map(b=>b.textContent.trim());return names.filter(n=>!shown.includes(n))}),['The browser version'],'only the page about the browser version is missing here');
 const nav=await page.locator('.helpNavItem:visible').allTextContents();for(const t of ['Project tasks','Board','Attachment folder'])assert(nav.some(n=>n.includes(t)),t+' is listed in Help');
 await key('Escape');

 // Tab walks the Calendar's items and leaves it; in Projects it goes from bar to bar.
 await fresh([{k:'p1',title:'P1',target:{startMonth:'2027-01',endMonth:'2027-02'}},{k:'p2',title:'P2',target:{startMonth:'2027-03',endMonth:'2027-04'}},{k:'a',title:'A',scheduledDates:['2027-01-01']}]);
 await ev(()=>{calendarMode='years';yearsPageStart=2027;showCalendar();focusPane('calendar')});const bars=[];for(let n=0;n<3;n++){await key('Tab');bars.push(await ev(()=>document.activeElement.dataset.targetId&&itemById(db,document.activeElement.dataset.targetId).title||''))}
 assert(bars.includes('P1')&&bars.includes('P2'),'Tab reaches both bars: '+bars);
 await ev(()=>{calendarMode='weeks';showCalendar();focusPane('calendar')});const places=[];for(let n=0;n<5;n++){await key('Tab');places.push(await ev(()=>document.activeElement.closest('#calendarBody')?'calendar':'outside'))}assert(places.includes('outside'),'Tab leaves the Calendar: '+places);
 console.log('PASS Option types characters, Help lists every page, Tab in the Calendar and Projects');

 // Narrow windows: the editor's buttons stay clear of the right panel; the Board keeps the names of its View and Display buttons.
 await fresh([{k:'n',type:'Note',title:'N',content:'text'},{k:'t',title:'T'}]);
 for(const width of [1024,900,800,760]){
   await page.setViewportSize({width,height:760});await ev(()=>{edit(I.n);sidebarState.visible=true;applySidebarState()});await settle(250);
   assert.deepEqual(await ev(()=>[...document.querySelectorAll('#editorHead button')].filter(b=>{const r=b.getBoundingClientRect();if(!r.width||!r.height||getComputedStyle(b).visibility==='hidden')return false;const at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !at||!(b.contains(at)||at.contains(b))}).map(b=>b.title||b.ariaLabel||b.id)),[],'nothing covers the editor’s buttons at '+width);
 }
 await ev(()=>{closeRightEditor();selected=I.t;enterBoardView();calendarMode='board';showCalendar()});await settle(600);
 assert((await page.locator('#bx-viewBtn').boundingBox()).width>80,'the View button shows its name');assert((await page.locator('#bx-displayBtn').boundingBox()).width>55,'the Display button shows its name');
 console.log('PASS narrow windows');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
