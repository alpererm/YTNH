// Outline keys: plain letters create nothing; Mod+Alt+Shift+H puts a heading above the selected item;
// Mod+Alt+Shift+N / T put the selection under a new parent (Esc cancels, one Undo); Mod+Shift+Right/Left zoom;
// Mod+Right / Mod+Left show the item in the Calendar / Outline; Mod+Enter marks the selected Todo done.
// Pasting lines into the Outline makes items, with indented lines as children.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1400,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const evalp=(fn,arg)=>page.evaluate(fn,arg);
 const M=await evalp(()=>/Mac|iPhone|iPad/.test(navigator.platform))?'Meta':'Control';
 const setup=()=>evalp(()=>{
  installDatabase(createEmptyDatabase());autosaveEnabled=false;db.settings.hideWeekends=false;
  const make=(title,type='Note',parent=null)=>{const i=createItem(db,type,parent);i.title=title;return i};
  const p=make('Project'),a=make('Alpha','Note',p.id),b=make('Beta','Todo',p.id),c=make('Gamma','Note',p.id),d=make('Delta','Note',p.id);
  const s=make('Standalone','Todo');s.scheduledDates=[today()];
  window.ids={p:p.id,a:a.id,b:b.id,c:c.id,d:d.id,s:s.id};render();showCalendar();
 });
 const ids=()=>evalp(()=>window.ids);
 const select=id=>evalp(id=>{selected=id;selectedLocation=null;multiSelected.clear();multiLocations.clear();activePane='outline';renderTree();paintOutlineSelection();focusOutlineItem(id)},id);
 const kids=id=>evalp(id=>childrenOf(db,id).map(i=>i.title),id);
 const count=()=>evalp(()=>db.items.filter(i=>!i.archived).length);

 // Plain letters create nothing and are swallowed (no system beep).
 await setup();let I=await ids();await select(I.a);
 const before=await count();
 for(const k of ['n','t','h','q'])await page.keyboard.press(k);
 assert.equal(await count(),before,'N, T and H create nothing');
 assert.equal(await evalp(()=>{const e=new KeyboardEvent('keydown',{key:'q',code:'KeyQ',bubbles:true,cancelable:true});document.activeElement.dispatchEvent(e);return e.defaultPrevented}),true);

 // Mod+Alt+Shift+H: a heading above the selected item, which goes under it with the items below.
 await select(I.c);await page.keyboard.press(M+'+Alt+Shift+KeyH');
 await page.locator('#tree .inlineEdit').fill('Later');await page.keyboard.press('Enter');
 const h=await evalp(()=>db.items.find(i=>i.heading&&i.title==='Later')?.id);
 assert.ok(h,'heading created');
 assert.deepEqual(await kids(I.p),['Alpha','Beta','Later']);
 assert.deepEqual(await kids(h),['Gamma','Delta']);
 // Under a heading, a new heading splits it at the selected item.
 await select(I.d);await page.keyboard.press(M+'+Alt+Shift+KeyH');
 await page.locator('#tree .inlineEdit').fill('Last');await page.keyboard.press('Enter');
 const h2=await evalp(()=>db.items.find(i=>i.heading&&i.title==='Last')?.id);
 assert.deepEqual(await kids(I.p),['Alpha','Beta','Later','Last']);
 assert.deepEqual(await kids(h),['Gamma']);assert.deepEqual(await kids(h2),['Delta']);

 // Mod+Alt+Shift+N: the selection goes under a new parent Note; Esc puts everything back.
 await setup();I=await ids();await select(I.a);
 await evalp(({a,b})=>{multiSelected=new Set([a,b]);paintOutlineSelection()},I);
 await page.keyboard.press(M+'+Alt+Shift+KeyN');
 assert.equal(await page.locator('#tree .inlineEdit').count(),1,'title ready to type');
 await page.keyboard.press('Escape');
 assert.deepEqual(await kids(I.p),['Alpha','Beta','Gamma','Delta'],'Esc cancels');
 assert.equal(await count(),6);
 // Confirmed, one Undo step takes it all back.
 await select(I.a);await evalp(({a,b})=>{multiSelected=new Set([a,b]);paintOutlineSelection()},I);
 const undoBefore=await evalp(()=>undoStack.length);
 await page.keyboard.press(M+'+Alt+Shift+KeyN');
 await page.locator('#tree .inlineEdit').fill('First two');await page.keyboard.press('Enter');
 const g=await evalp(()=>db.items.find(i=>i.title==='First two'));
 assert.equal(g.type,'Note');assert.deepEqual(await kids(I.p),['First two','Gamma','Delta']);assert.deepEqual(await kids(g.id),['Alpha','Beta']);
 assert.equal(await evalp(()=>undoStack.length),undoBefore+1,'one Undo step');
 await evalp(()=>undo());
 assert.deepEqual(await kids(I.p),['Alpha','Beta','Gamma','Delta'],'Undo restores');
 // Mod+Alt+Shift+T makes the new parent a Todo.
 await select(I.c);await page.keyboard.press(M+'+Alt+Shift+KeyT');
 await page.locator('#tree .inlineEdit').fill('Do it');await page.keyboard.press('Enter');
 assert.equal(await evalp(()=>db.items.find(i=>i.title==='Do it')?.type),'Todo');
 assert.deepEqual(await kids(await evalp(()=>db.items.find(i=>i.title==='Do it').id)),['Gamma']);

 // Mod+Shift+Right zooms into the selected item; Mod+Shift+Left zooms back out.
 await setup();I=await ids();await select(I.p);
 await page.keyboard.press(M+'+Shift+ArrowRight');
 assert.equal(await evalp(()=>branchZoomRoot),I.p,'zoomed in');
 assert.equal(await evalp(()=>itemById(db,ids.a).parentId),I.p,'not demoted');
 await page.keyboard.press(M+'+Shift+ArrowLeft');
 assert.equal(await evalp(()=>branchZoomRoot),null,'zoomed out');

 // Mod+Right shows the item in the Calendar; Mod+Left on a calendar item shows it in the Outline.
 await select(I.s);await page.keyboard.press(M+'+ArrowRight');
 assert.equal(await evalp(()=>calendarSelectionDate),await evalp(()=>today()));
 assert.equal(await evalp(()=>activePane),'calendar');
 await select(I.a);
 await page.locator(`#calendarBody [data-cal-item="${I.s}"]`).first().focus();
 await page.keyboard.press(M+'+ArrowLeft');
 assert.equal(await evalp(()=>selected),I.s,'Mod+Left on a calendar item shows it in the Outline');
 assert.equal(await page.locator(`#tree .row.sel[data-id="${I.s}"]`).count(),1);

 // Mod+Enter marks the selected Todo done, and back.
 await select(I.b);await page.keyboard.press(M+'+Enter');
 assert.equal(await evalp(id=>itemById(db,id).status,I.b),'Done');
 await select(I.b);await page.keyboard.press(M+'+Enter');
 assert.equal(await evalp(id=>itemById(db,id).status,I.b),'Todo');

 // Pasting lines below the selected item: indented lines become children; bullets go; [ ] and [x] are Todos.
 await setup();I=await ids();await select(I.a);
 const pasted=await evalp(()=>{const dt=new DataTransfer();dt.setData('text/plain','- Kitchen\n  - [ ] Get quotes\n  - Tiles\n\t\t1. Visit showroom\n  - [x] Measure\n# Garden\n');
   const e=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});document.activeElement.dispatchEvent(e);return e.defaultPrevented});
 assert.equal(pasted,true);
 const kitchen=await evalp(()=>db.items.find(i=>i.title==='Kitchen'));
 assert.equal(kitchen.parentId,I.p);
 assert.deepEqual((await kids(I.p)).slice(0,3),['Alpha','Kitchen','Garden'],'below the selected item');
 assert.deepEqual(await kids(kitchen.id),['Get quotes','Tiles','Measure']);
 const tiles=await evalp(()=>db.items.find(i=>i.title==='Tiles').id);
 assert.deepEqual(await kids(tiles),['Visit showroom']);
 assert.deepEqual(await evalp(()=>['Get quotes','Measure'].map(t=>{const i=db.items.find(x=>x.title===t);return i.type+':'+i.status})),['Todo:Todo','Todo:Done']);
 assert.equal(await evalp(()=>!!db.items.find(i=>i.title==='Garden').heading),true);
 assert.equal(await evalp(()=>selected),kitchen.id);
 await evalp(()=>undo());
 assert.equal(await evalp(()=>db.items.some(i=>i.title==='Kitchen')),false,'one Undo removes the pasted items');

 assert.deepEqual(errors,[]);await browser.close();
 console.log('PASS outline shortcuts: no plain letters, heading above, new parent, zoom, show in Calendar/Outline, Mod+Enter, paste lines');
})().catch(e=>{console.error(e);process.exit(1)});
