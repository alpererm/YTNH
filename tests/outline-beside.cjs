// The wide Outline keeps its list beside an open item; a plain Todo status and dates a column shows are not repeated; Show in note.
const assert=require("node:assert/strict");
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==="webkit"?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900},timezoneId:"Europe/Amsterdam"}),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.clock.install({time:new Date("2027-01-13T12:00:00+01:00")});
 await page.goto(require("node:url").pathToFileURL(require("node:path").resolve(__dirname,"../app.html")).href);
 const ev=(fn,arg)=>page.evaluate(fn,arg),mac=await ev(()=>IS_MAC);
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());window.mk=(t,x={},ty="Todo")=>{const i=createItem(db,ty);i.title=t;Object.assign(i,x);return i.id};window.at=id=>itemById(db,id);window.ids={};render()});
 const row=id=>page.locator(`#tree .row[data-id="${id}"]`);
 await ev(()=>{localStorage.removeItem('ytnh-outline-columns');
  const a=mk('Alpha',{scheduledDates:['2027-01-18'],content:'First text'}),b=mk('Beta',{dueDate:'2027-01-20'}),c=mk('Gamma',{status:'Waiting for'}),host=mk('Host',{},'Note');
  at(a).precedes=[b];at(host).content='See <span data-inline-todo="'+b+'" data-occurrence="x1">Beta</span> here';ids={a,b,c,host};render();setOutlineWide(true);ocRefresh()});
 const cls=()=>ev(()=>[$('layout').classList.contains('outline-wide'),$('layout').classList.contains('outline-beside')]);
 const shown=()=>ev(()=>editorIsOpen()&&$('editor').getClientRects().length?editorDisplayedId:null),I=await ev(()=>ids);
 // Plain Todo: nothing until you point at the cell or go to it; other statuses stay.
 const status=id=>row(id).locator('.ocCell[data-oc="status"] .ocStatus');
 await page.mouse.move(700,850);
 assert.equal(await status(I.a).evaluate(e=>getComputedStyle(e).opacity),'0');assert.equal(await status(I.c).evaluate(e=>getComputedStyle(e).opacity),'1');
 await row(I.a).locator('.ocCell[data-oc="status"]').focus();assert.equal(await status(I.a).evaluate(e=>getComputedStyle(e).opacity),'1');
 // Scheduled and Due columns: those dates are not repeated under the title.
 assert.equal(await page.locator('#tree .outlineWhen').count(),0);
 await ev(()=>{ocChosen=['status','due'];ocRefresh();renderTree()});
 assert.equal(await row(I.a).locator('.outlineWhen').count(),1,'no Scheduled column: the date stays');assert.equal(await row(I.b).locator('.outlineWhen').count(),0);
 await ev(()=>{ocChosen=['status','scheduled','due','order','tags'];ocRefresh();renderTree()});
 // Double-click opens it beside the list; the keys stay in the list.
 await row(I.a).locator('.title').dblclick();
 assert.deepEqual(await cls(),[true,true]);assert.equal(await shown(),I.a);
 assert.ok(await ev(()=>$('tree').contains(document.activeElement)));
 const [list,pane]=await ev(()=>['.treepanel','.mainpanel'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.left,r.right]}));
 assert.ok(list[1]<=pane[0]+1&&list[1]>800&&pane[1]<=1441,'side by side');
 assert.equal(await ev(()=>$('editorSidebar').getClientRects().length),0,'side panel closed');
 assert.ok((await ev(()=>ocShown)).length<5,'fewer columns');
 assert.deepEqual(await page.locator('#besideProps .besideLabel').allTextContents(),['Status','Scheduled','Due','Order']);
 assert.equal(await page.locator('#besideProps [data-beside="scheduled:2027-01-18"]').textContent(),'Mon 18 Jan');
 assert.equal(await page.locator('#besideProps .besideOrder').textContent(),'→ Beta');
 assert.equal(await page.locator('#editorBack .editorBackName').textContent(),'Close');
 // Its full title shows as a tooltip on an order chip, here and in the side panel's Order.
 await page.hover('#besideProps .besideOrder');await page.waitForFunction(()=>[...document.querySelectorAll('[role=tooltip]')].some(t=>t.textContent.includes('Beta')));
 await page.mouse.move(700,850);
 assert.equal(await ev(()=>orderPropertiesEditor(at(ids.a)).querySelector('.bvArrowItem').dataset.tip),'Beta');
 // The Order column's chip opens its list for one item too.
 await ev(()=>{ocChosen=['order'];ocRefresh();renderTree()});
 await row(I.a).locator('.ocCell .orderChip').click();assert.deepEqual(await page.locator('.orderMenu [data-order-pick]').allInnerTexts(),['Beta']);await page.keyboard.press('Escape');
 await ev(()=>{ocChosen=['status','scheduled','due','order','tags'];ocRefresh();renderTree();focusOutlineItem(ids.a)});
 // ↓ and ↑ go through the items; a click follows too.
 await page.keyboard.press('ArrowDown');assert.equal(await shown(),I.b);assert.ok(await ev(()=>$('tree').contains(document.activeElement)));
 await page.keyboard.press('ArrowUp');assert.equal(await shown(),I.a);
 await row(I.c).locator('.title').click();await page.waitForTimeout(300);assert.equal(await shown(),I.c);
 // Status from the pane, one Undo.
 await page.click('#besideProps [data-beside="status"]');await page.locator('.ocMenu button',{hasText:'On hold'}).click();
 assert.equal(await ev(()=>at(ids.c).status),'On hold');assert.equal(await page.locator('#besideProps [data-beside="status"]').textContent(),'On hold');
 await ev(()=>undo());assert.equal(await page.locator('#besideProps [data-beside="status"]').textContent(),'Waiting for');assert.deepEqual(await cls(),[true,true],'Undo keeps the view');
 // Removing a date from the pane.
 await row(I.a).locator('.title').click();await page.waitForTimeout(300);
 await page.click('#besideProps [data-beside="scheduled:2027-01-18"]');await page.locator('.planMenu button',{hasText:'Remove'}).click();
 assert.deepEqual(await ev(()=>at(ids.a).scheduledDates),[]);assert.equal(await page.locator('#besideProps [data-beside="schedule"]').textContent(),'Add date');
 await ev(()=>undo());
 // The panel button opens the side panel there without changing how the editor normally opens.
 const saved=await ev(()=>localStorage.getItem('ytnh-editor-panel-open'));
 await page.click('#sidebarToggle');assert.ok(await ev(()=>$('editorSidebar').getClientRects().length>0));
 await page.keyboard.press((mac?'Meta':'Control')+'+\\');assert.equal(await ev(()=>$('editorSidebar').getClientRects().length),0);assert.equal(await ev(()=>localStorage.getItem('ytnh-editor-panel-open')),saved);
 // Shift+Enter on the open item goes to its text; typing there is kept; Esc gives the list the whole window, Esc again leaves it.
 await ev(()=>focusOutlineItem(ids.a));await page.keyboard.press('Shift+Enter');
 assert.ok(await ev(()=>$('richEditor').contains(document.activeElement)||document.activeElement===$('richEditor')));
 await page.keyboard.type('New ');await page.keyboard.press('Escape');
 assert.deepEqual(await cls(),[true,false]);assert.match(await ev(()=>at(ids.a).content),/^New First text/);
 assert.equal(await ev(()=>document.querySelector('.mainpanel').getClientRects().length),0);assert.equal(await ev(()=>ocShown.length),5);
 await page.waitForFunction(()=>$('tree').contains(document.activeElement));await page.keyboard.press('Escape');
 assert.deepEqual(await cls(),[false,false]);assert.equal(await ev(()=>editorIsOpen()),false,'the Calendar is back');
 // Close button; the calendar shortcut from beside leaves both.
 await ev(()=>{setOutlineWide(true);focusOutlineItem(ids.b)});await page.keyboard.press('Shift+Enter');assert.deepEqual(await cls(),[true,true]);
 await page.click('#editorBack');assert.deepEqual(await cls(),[true,false]);
 await ev(()=>focusOutlineItem(ids.b));await page.keyboard.press('Shift+Enter');await page.keyboard.press((mac?'Meta':'Control')+'+3');
 await page.waitForFunction(()=>!$('calendarBody').classList.contains('hidden'));assert.deepEqual(await cls(),[false,false]);
 // ↔ with an item open: the normal layout, the item still open.
 await ev(()=>{setOutlineWide(true);openSelectedInFullEditor(ids.a)});await page.click('#outlineWideToggle');
 assert.deepEqual(await cls(),[false,false]);assert.equal(await shown(),I.a);assert.equal(await ev(()=>$('besideProps').getClientRects().length),0);
 // Show in note: only for a Todo written inside a note, in the Outline's menu; it works from the wide Outline too.
 const names=()=>page.locator('.planMenu button').evaluateAll(l=>l.map(b=>b.textContent));
 await ev(()=>showCalendar());
 await row(I.c).click({button:'right'});assert.ok(!(await names()).some(n=>/Show in note/.test(n)));await page.keyboard.press('Escape');
 for(const wide of [false,true]){
  await ev(w=>{showCalendar();setOutlineWide(w)},wide);
  await row(I.b).click({button:'right'});await page.locator('.planMenu button',{hasText:'Show in note'}).click();
  assert.equal(await shown(),I.host);assert.deepEqual(await cls(),[wide,wide]);
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
