// On hold and Cancelled fade out like Done; Delete… for headings; a Task made repeating obeys the filter that hides
// repeating Tasks; the Board opened from an item shows the inside of that item.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 await page.addInitScript(()=>{try{localStorage.setItem('ytnh-outline-sections','off')}catch{}});/* the plain Outline, without its groups */await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a);
 const reset=()=>ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.name='T.ytnh';
   const mk=(type,title,parent)=>{const i=createItem(db,type,parent||null);i.title=title;return i.id};
   const H=mk('Note','Head');itemById(db,H).heading=true;const K=mk('Todo','Kid',H),A=mk('Todo','Alpha'),B=mk('Todo','Beta'),P=mk('Note','Parent'),C=mk('Todo','Child',P);window.I={H,K,A,B,P,C};
   $('filterRecurrence').value='';calendarMode='weeks';selected=null;multiSelected.clear();setView('calendar');render()});
 const rows=()=>ev(()=>[...document.querySelectorAll('#tree .row[data-id]')].map(r=>itemById(db,r.dataset.id).title));
 const has=async t=>(await rows()).includes(t),toast=()=>ev(()=>$('toast').textContent),status=k=>ev(k=>itemById(db,I[k]).status,k);
 const gone=t=>page.waitForFunction(t=>![...document.querySelectorAll('#tree .row[data-id]')].some(r=>itemById(db,r.dataset.id)?.title===t),t);
 const row=t=>page.locator('#tree .row',{hasText:t}).first();

 // A heading's menu deletes it, with its items kept or not.
 await reset();await row('Head').click({button:'right'});await page.getByText('Delete…',{exact:true}).click();
 assert.match(await ev(()=>$('modalTitle').textContent),/Delete heading “Head”/);await page.locator('#deleteHeadingOnly').click();
 assert.deepEqual(await rows(),['Kid','Alpha','Beta','Parent','Child']);
 await reset();await row('Head').click({button:'right'});await page.getByText('Delete…',{exact:true}).click();await page.locator('#deleteTree').click();
 assert.deepEqual(await rows(),['Alpha','Beta','Parent','Child']);
 await reset();await ev(()=>{selected=I.B;render()});await row('Head').click({button:'right'});await page.getByText('Delete…',{exact:true}).click();await page.locator('#modalOK').click();
 assert.equal(await ev(()=>selected===I.B),true,'Cancel keeps the selection');assert.equal(await has('Head'),true);

 for(const [st,word] of [['On hold','on hold'],['Cancelled','cancelled'],['Done','done']]){
   // From a menu or marker on the row: it stays, then leaves; the next item is selected.
   await reset();await ev(st=>{selected=I.A;render();applyTodoStatus(itemById(db,I.A),st,{row:document.querySelector(`#tree .row[data-id="${I.A}"]`)})},st);
   await page.waitForFunction(w=>$('toast').textContent==='Marked '+w+' · Undo',word);assert.equal(await has('Alpha'),true,st+' stays for a moment');
   await gone('Alpha');assert.equal(await ev(()=>selected===I.B),true);
   await page.getByRole('button',{name:'Undo',exact:true}).last().click();assert.equal(await status('A'),'Todo');assert.equal(await has('Alpha'),true);
   // Undo within the two seconds: it doesn't leave afterwards.
   await reset();await ev(st=>{applyTodoStatus(itemById(db,I.A),st)},st);await page.waitForFunction(w=>$('toast').textContent==='Marked '+w+' · Undo',word);
   await page.getByRole('button',{name:'Undo',exact:true}).last().click();await page.waitForTimeout(2400);assert.equal(await has('Alpha'),true);
   // Chosen in the editor: the row leaves, the editor and the selection stay.
   await reset();await ev(st=>{selected=I.A;edit(I.A);setView('editor');$('status').value=st;$('status').onchange()},st);assert.equal(await has('Alpha'),true);
   await gone('Alpha');assert.deepEqual(await ev(()=>[editorIsOpen(),editorDisplayedId===I.A,selected===I.A]),[true,true,true]);
   // Several items at once.
   await reset();await ev(()=>{const old=DailyPlanner.popup;DailyPlanner.popup=(x,y,list)=>{window.acts=list};try{outlineGroupMenu({clientX:9,clientY:9},[I.K,I.A])}finally{DailyPlanner.popup=old}});
   await ev(st=>acts.find(a=>/^Status of/.test(a?.label||'')).row.find(b=>b.label===st).act(),st);
   assert.deepEqual([await status('K'),await status('A'),await has('Kid'),await has('Alpha')],[st,st,true,true]);await page.waitForFunction(w=>$('toast').textContent==='2 Tasks marked '+w+' · Undo',word);
   await gone('Kid');await gone('Alpha');await ev(()=>undo());assert.deepEqual([await status('K'),await status('A')],['Todo','Todo']);
 }
 // With inactive items shown, nothing leaves.
 await reset();await ev(()=>{$('showDone').checked=true;$('showDone').onchange?.();applyTodoStatus(itemById(db,I.A),'On hold')});await page.waitForTimeout(2400);assert.equal(await has('Alpha'),true);await ev(()=>{$('showDone').checked=false;$('showDone').onchange?.()});
 // Waiting for has no such effect.
 await reset();await ev(()=>applyTodoStatus(itemById(db,I.A),'Waiting for'));assert.equal(await ev(()=>completionGrace.size),0);

 // A new Task made repeating while repeating Tasks are hidden.
 for(const how of ['setting','filter']){
   await reset();await ev(how=>{if(how==='setting')db.settings.hideRecurring=true;else $('filterRecurrence').value='non-recurring';const n=createItem(db,'Todo',null);n.title='New';revealOutlineItem(n.id);edit(n.id);setView('editor')},how);assert.equal(await has('New'),true);
   await ev(()=>{$('repeatFrequency').value='daily';$('repeatFrequency').onchange()});assert.equal(await has('New'),false);assert.equal(await ev(()=>editorIsOpen()&&$('editorTitle').value),'New');assert.match(await toast(),/Recurrence filter/);
 }
 await reset();await ev(()=>{selected=I.A;edit(I.A);setView('editor');$('repeatFrequency').value='daily';$('repeatFrequency').onchange()});assert.equal(await has('Alpha'),true,'shown without the filter');

 // The Board, from the editor's button and its key.
 const M=await ev(()=>IS_MAC?'Meta':'Control');
 for(const k of ['A','P','C','H'])for(const how of ['button','key']){
   await reset();await ev(k=>{selected=I[k];edit(I[k]);setView('editor')},k);
   how==='button'?await page.locator('#editorHeadBoard').click():await page.keyboard.press('Alt+Digit5');
   await page.waitForFunction(()=>calendarMode==='board'&&!editorIsOpen());assert.equal(await ev(k=>boardViewItem()?.id===I[k]&&selected===I[k],k),true,k+' '+how);
 }
 // Another item selected in the Outline while the editor shows the first one: its board opens.
 await reset();await ev(()=>{selected=I.A;edit(I.A);setView('editor');selected=I.P;render()});await page.keyboard.press('Alt+Digit5');assert.equal(await ev(()=>boardViewItem()?.id===I.P),true);
 // Not from the editor: an item without items is shown as a card on the board it sits on.
 await reset();await ev(()=>{selected=I.C;render()});await page.locator('#boardMode').click();assert.equal(await ev(()=>boardViewItem()?.id===I.P),true);

 assert.deepEqual(errors,[]);console.log('PASS heading delete, On hold and Cancelled fade, repeating filter, board inside the open item');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
