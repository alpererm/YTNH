// Typed bullets become lists, lines become Tasks, Find searches what you look at, late Tasks move to today,
// and the right panel and Quick Open follow the Interface size.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const engines=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await engines[process.env.BROWSER_ENGINE||'chromium'].launch({headless:true}),errors=[];
 const p=await browser.newPage({viewport:{width:1400,height:850}});p.on('pageerror',e=>errors.push(e.message));
 await p.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 await p.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());render()});
 const MOD=await p.evaluate(()=>IS_MAC)?'Meta':'Control',settle=()=>p.waitForTimeout(120);
 const test=async(name,run)=>{await run();await settle();assert.deepEqual(errors,[],name);console.log('PASS '+name)};
 const note=text=>p.evaluate(text=>{const i=createItem(db,'Note');i.title='Meeting';i.content=text;touch(db,i);render();edit(i.id);setView('editor');$('richEditor').focus();return i.id},text);
 const caret=(from,to=from)=>p.evaluate(([from,to])=>{const r=document.createRange(),b=$('richEditor').children;r.setStart(b[from],0);if(from===to)r.collapse(true);else r.setEnd(b[to],b[to].childNodes.length);$('richEditor').focus();const s=getSelection();s.removeAllRanges();s.addRange(r);rememberRichSelection()},[from,to]);
 const paste=(text,html='')=>p.evaluate(([text,html])=>{const d=new DataTransfer();d.setData('text/plain',text);if(html)d.setData('text/html',html);const e=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(e,'clipboardData',{value:d});$('richEditor').firstElementChild.dispatchEvent(e);syncModelFromRich();return itemById(db,selected).content},[text,html]);
 const content=()=>p.evaluate(()=>{syncModelFromRich();return itemById(db,selected).content});

 await test('typed bullets are pasted as lists; dashes, code and prose are left alone',async()=>{
  const pasted=async(text,html)=>{await note('');await caret(0);return (await paste(text,html)).trim()};
  assert.equal(await pasted('Agenda\n• one\n  ◦ inside\n• two'),'Agenda\n- one\n  - inside\n- two');
  assert.equal(await pasted('– one\n– two'),'- one\n- two');
  assert.equal(await pasted('•\tone\no\ttwo'),'- one\n- two');
  assert.equal(await pasted('He waited.\n– No, he said.\nThen he left.'),'He waited.\n– No, he said.\nThen he left.');
  assert.equal(await pasted('1 • 2 and a – b'),'1 • 2 and a – b');
  assert.equal(await pasted('• one\n• two','<p>•&nbsp;one</p><p>•&nbsp;two</p>'),'- one\n- two');
  await note('```\nx\n```');await p.evaluate(()=>{const b=$('richEditor').querySelector('[data-mdblock=code]'),t=document.createTreeWalker(b,4);let n,last;while(n=t.nextNode())if(n.data.includes('x'))last=n;const r=document.createRange();r.setStart(last,last.data.indexOf('x')+1);r.collapse(true);const s=getSelection();s.removeAllRanges();s.addRange(r)});
  assert.match(await paste('• a\n• b'),/x• a\n• b/);
 });
 await test('a line, or every selected line, becomes a Task that stays in the note',async()=>{
  const tasks=()=>p.evaluate(()=>childrenOf(db,selected).filter(i=>i.type==='Todo').map(i=>i.title));
  await note('First\n- call Anna\n- send offer\nLast');await caret(1);await p.keyboard.press(MOD+'+Alt+Enter');await settle();
  assert.deepEqual(await tasks(),['call Anna']);assert.match(await content(),/- <span data-inline-todo="[^"]+"[^>]*>call Anna<\/span>/);
  await caret(1,3);await p.keyboard.press(MOD+'+Alt+Enter');await settle();
  assert.deepEqual(await tasks(),['call Anna','send offer','Last']);
  assert.equal(await p.evaluate(()=>$('richEditor').querySelectorAll('.inlineTodo').length),3);
  await p.keyboard.press(MOD+'+z');await settle();assert.deepEqual(await tasks(),['call Anna'],'one Undo step');
  // A link stays a link.
  await note('see [site](https://example.com)');await caret(0);await p.keyboard.press(MOD+'+Alt+Enter');await settle();
  assert.deepEqual(await tasks(),[]);assert.match(await content(),/\[site\]\(https:\/\/example\.com\)/);
  assert.match(await p.evaluate(()=>$('toast').textContent),/link or picture stays/);
  // From the / menu, on the line it was typed in.
  await note('');await caret(0);await p.keyboard.type('book room /turn this');await settle();await p.keyboard.press('Enter');await settle();
  assert.deepEqual(await tasks(),['book room']);
 });
 await test('Find searches the Outline beside a note, the note, or Project tasks',async()=>{
  const at=()=>p.evaluate(()=>document.activeElement.id||document.activeElement.className);
  await note('words');await p.evaluate(()=>{setView('outline');focusOutlineItem(selected)});
  assert.equal(await p.evaluate(()=>editorIsOpen()),true);
  await p.keyboard.press(MOD+'+f');await settle();assert.equal(await at(),'search');await p.keyboard.press('Escape');
  await p.evaluate(()=>{setView('editor');$('richEditor').focus()});await p.keyboard.press(MOD+'+f');await settle();
  assert.equal(await p.evaluate(()=>document.activeElement.id!=='search'&&!!document.activeElement.closest('#editor')),true);await p.keyboard.press('Escape');
  await p.evaluate(()=>{closeRightEditor();enterBoardView();calendarMode='board';setView('calendar');showCalendar()});await settle();await p.evaluate(()=>document.activeElement.blur());await p.keyboard.press(MOD+'+f');await settle();assert.equal(await at(),'search','on the Board');await p.keyboard.press('Escape');
  await p.evaluate(()=>ProjectTasks.show());await settle();await p.keyboard.press(MOD+'+f');await settle();assert.match(await at(),/ptSearch/);
  await p.evaluate(()=>ProjectTasks.close());
 });
 await test('late Tasks move to today together, after a question, in one Undo step',async()=>{
  await p.evaluate(()=>{installDatabase(createEmptyDatabase());const t=today(),add=(title,f)=>{const i=createItem(db,'Todo');i.title=title;f(i);touch(db,i)};
   add('due',i=>{i.dueDate=whenShift(t,-3)});add('planned',i=>{i.scheduledDates=[whenShift(t,-2)]});add('hold',i=>{i.scheduledDates=[whenShift(t,-2)];i.status='On hold'});add('later',i=>{i.dueDate=whenShift(t,5)});add('milestone',i=>{i.milestone={targetWeek:isoWeekKey(whenShift(t,-21))}});
   db.settings.groupBy='when';closeRightEditor();setView('calendar');render()});
  await p.evaluate(()=>{$('groupBySelect').value='when';$('groupBySelect').dispatchEvent(new Event('change'))});await settle();
  await p.click('#tree [data-group-key="1-overdue"] [data-group-toggle]',{button:'right'});await settle();
  await p.getByText('Move all 2 to today…').click();await settle();
  assert.match(await p.evaluate(()=>$('modalTitle').textContent+' '+$('modalText').textContent),/^Move 2 late Tasks to today\? 1 of them has a Due date/);
  await p.click('#modalOK');await settle();
  const dates=()=>p.evaluate(()=>{const t=today(),d=x=>x?Math.round((new Date(x+'T12:00')-new Date(t+'T12:00'))/864e5):null;return db.items.map(i=>[i.title,d(i.dueDate),(i.scheduledDates||[]).map(d).join()])});
  assert.deepEqual(await dates(),[['due',0,''],['planned',null,'0'],['hold',null,'-2'],['later',5,''],['milestone',null,'']]);
  await p.evaluate(()=>undo());assert.deepEqual((await dates()).slice(0,2),[['due',-3,''],['planned',null,'-2']]);
  // The same on Project tasks’ Late heading and in Quick Open.
  await p.evaluate(()=>{const t=createItem(db,'Todo');t.title='Project';t.target={startMonth:today().slice(0,7),endMonth:today().slice(0,7)};for(const i of db.items)if(['due','planned'].includes(i.title))moveItem(db,i.id,t.id);render();ProjectTasks.show()});await settle();
  await p.click('#projectTasks .ptGroup[data-group="1-overdue"]',{button:'right'});await settle();await p.getByText('Move all 2 to today…').click();await settle();await p.click('#modalCancel');
  await p.evaluate(()=>ProjectTasks.close());assert.ok(await p.evaluate(()=>quickOpenCommands().some(c=>c.title==='Move Late Tasks to Today…')));
 });
 await test('the right panel and Quick Open follow the Interface size',async()=>{
  await note('text');const sizes=()=>p.evaluate(()=>[...document.querySelectorAll('#editorSidebar .sidebarTabs button,#editorSidebar .label,#editorSidebar .field')].filter(x=>x.checkVisibility()).map(x=>parseFloat(getComputedStyle(x).fontSize)));
  const at=n=>p.evaluate(n=>{appearance.interfaceSize=n;applyAppearance()},n);
  await at(14);const a=await sizes();await at(21);const b=await sizes();assert.ok(a.length>3);a.forEach((x,i)=>assert.ok(Math.abs(b[i]/x-1.5)<.03,`${x} → ${b[i]}`));
  await at(14);await p.evaluate(()=>openQuickOpen());await settle();const q=()=>p.evaluate(()=>parseFloat(getComputedStyle($('refSearch')).fontSize));
  const was=await q();await at(21);assert.ok(Math.abs(await q()/was-1.5)<.03);
 });
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
