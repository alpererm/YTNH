// The right pane's top row is the same in the editor as in Calendar, Targets and Board (no path in the editor):
// Find, Formatting and Focus Mode; the overviews Calendar · Targets · Board as one segmented control (the raised
// one is the open view; none in the editor); the side panel button, each at the same spot as in the other views.
// The editor's row starts with a link back to the overview it was opened over. The board's Focus Mode button
// sits where the editor's is, styled the same (no ring).
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const r=createItem(db,'Note');r.title='Projects';const p=createItem(db,'Note',r.id);p.title='Boiler';
   const t=createItem(db,'Todo',p.id);t.title='Install valves';
   window.ids={r:r.id,p:p.id,t:t.id};selected=p.id;render();focusAppArea(2);
 });
 await page.waitForSelector('#editorHead');
 const ev=f=>page.evaluate(f);
 const box=id=>page.locator('#'+id).evaluate(e=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top)]});
 if(await ev(()=>$('sidebarToggle').getAttribute('aria-expanded')==='true'))await page.click('#sidebarToggle');

 // Editor: no path; the tools, the divider, the four views (Editor shaded) and the side panel button.
 assert.equal(await page.locator('#editorHead nav, #editorPath').count(),0,'no breadcrumbs');
 const order=await ev(()=>[...$('editorHead').querySelectorAll('button,details>summary')].filter(b=>!b.closest('.formatCommands')).map(b=>b.id||b.parentElement.id));
 assert.deepEqual(order.filter(Boolean),['editorBack','documentFindButton','formatMenu','editorFocusToggle','editorHeadCalendar','editorHeadTargets','editorHeadBoard','editorPlannerToggle','sidebarToggle']);
 assert.equal(await page.locator('#editorHead .viewSeg>button').count(),3,'the overviews in one control');
 assert.equal(await page.locator('#editorHead .viewSeg>button.primary').count(),0,'none raised in the editor');
 assert.equal(await page.locator('#editorBack').innerText().then(t=>t.replace(/\s+/g,' ').trim()),'‹ Calendar Esc','back to the Calendar');
 const ed={focus:await box('editorFocusToggle'),calendar:await box('editorHeadCalendar'),board:await box('editorHeadBoard'),side:await box('sidebarToggle'),clock:await box('editorPlannerToggle')};
 // The active-view line is in the top row, not on the title.
 assert.equal(await ev(()=>getComputedStyle($('editor').querySelector('.editmeta'),'::after').display),'none');
 // Calendar from the editor's row; the same spots as in the editor.
 await page.click('#editorHeadCalendar');
 assert.equal(await ev(()=>editorIsOpen()),false);
 assert.equal(await ev(()=>calendarMode),'weeks');
 assert.equal(await page.locator('#editorMode').count(),0,'no Editor button among the views');
 assert.deepEqual(await page.locator('#calendarControls .viewSeg>button').evaluateAll(b=>b.map(x=>x.id+(x.classList.contains('primary')?'*':''))),['weekMode*','yearsMode','boardMode']);
 assert.deepEqual(await box('weekMode'),ed.calendar,'Calendar button');
 assert.deepEqual(await box('boardMode'),ed.board,'Board button');
 assert.deepEqual(await box('itemPanelToggle'),ed.side,'panel button');
 assert.deepEqual(await box('plannerToggle'),ed.clock,'Daily Planner button');
 assert.equal(await page.locator('#boardFocusToggle').isVisible(),false,'no board Focus Mode in the Calendar');

 // Board: its Focus Mode button is where the editor's is, with the editor's look (no ring), and it works.
 await page.click('#boardMode');
 await page.waitForSelector('#calendarBody .bx-root');
 assert.equal(await page.locator('.bvBar button.bvFull,.bvBar [data-board-full]').count(),0,'not on the board bar any more');
 // Measured with the side panels closed (open, the top row ends at the panel, in the editor too).
 if(await ev(()=>boardPanelShown()))await ev(()=>setBoardPanel(false));
 assert.deepEqual(await box('boardFocusToggle'),ed.focus,'board Focus Mode at the editor Focus Mode spot');
 await page.mouse.move(5,5);await page.waitForTimeout(300);
 const look=id=>page.locator('#'+id).evaluate(e=>{const c=getComputedStyle(e);return [c.width,c.height,c.borderTopWidth,c.borderRadius,c.color]});
 assert.deepEqual(await look('boardFocusToggle'),await look('itemPanelToggle'),'looks like the other plain icon buttons');
 assert.equal(await page.locator('#boardFocusToggle').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
 assert.equal(await look('boardFocusToggle').then(l=>l[2]),'0px','no ring');
 assert.equal(await page.locator('#boardFocusToggle svg').innerHTML(),await ev(()=>{const d=document.createElement('div');d.innerHTML=sidebarIcons.focus;return d.querySelector('svg').innerHTML}),'the editor Focus Mode icon');
 await page.click('#boardFocusToggle');
 assert.equal(await ev(()=>boardFocus),true);
 assert.equal(await page.locator('#boardFocusToggle').getAttribute('aria-pressed'),'true');
 await page.click('#boardFocusToggle');
 assert.equal(await ev(()=>boardFocus),false);

 // Alt+2 opens the selected item in the editor; its back link names the Board and goes back to it.
 await page.evaluate(()=>focusAppArea(2));
 assert.equal(await ev(()=>editorIsOpen()),true);
 assert.equal(await page.locator('#editorBack .editorBackName').innerText(),'‹ Board');
 await page.click('#editorBack');
 assert.deepEqual(await ev(()=>[editorIsOpen(),calendarMode]),[false,'board']);
 await page.evaluate(()=>focusAppArea(2));
 // Editor-first: Esc goes to the Outline, so there is no back link.
 await page.evaluate(()=>{appearance.defaultView='editor';edit(selected)});
 assert.equal(await page.locator('#editorBack').isVisible(),false);
 await page.evaluate(()=>{appearance.defaultView='';edit(selected)});

 // The Formatting menu opens under its button, inside the editor's pane.
 await page.click('#formatMenu>summary');
 await page.waitForFunction(()=>document.querySelector('#formatMenu .formatCommands').style.left!=='');
 const fm=await ev(()=>{const p=document.querySelector('#formatMenu .formatCommands').getBoundingClientRect(),e=$('editor').getBoundingClientRect();return [p.left>=e.left,p.right<=e.right]});
 assert.deepEqual(fm,[true,true]);
 await page.keyboard.press('Escape');

 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
