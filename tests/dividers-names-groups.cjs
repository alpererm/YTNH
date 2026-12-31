// Dividers keep their place when you paste above them or delete the line below; a link's text and the file's listed
// name are separate; the Outline's groups have a menu with Sort; the side panel's tab holds for the session; and
// the view and tab keys work on a Windows keyboard with AltGr.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const errors=[],start=async(win)=>{const page=await browser.newPage({viewport:{width:1300,height:1000}});page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);if(win)await page.addInitScript(()=>Object.defineProperty(navigator,'platform',{get:()=>'Win32'}));await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);return page};
 const page=await start(),ev=(f,a)=>page.evaluate(f,a);
 const open=c=>ev(c=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const i=createItem(db,'Note');i.title='N';i.content=c;window.N=i.id;selected=i.id;render();edit(i.id);setView('editor')},c);
 const text=()=>ev(()=>{syncModelFromRich();return itemById(db,N).content});
 const paste=t=>ev(t=>{const d=new DataTransfer();d.setData('text/plain',t);document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))},t);
 const above=async()=>{const r=await page.locator('#richEditor hr').boundingBox();await page.mouse.click(r.x+100,r.y-3)};
 // Paste above a divider.
 await open('one\n\n---\ntwo');await above();await paste('new');assert.equal(await text(),'one\nnew\n***\ntwo');
 await open('one\n***\ntwo');await above();await paste('\nnew');assert.equal(await text(),'one\nnew\n***\ntwo');
 await open('---\ntwo');await page.locator('#richEditor').click({position:{x:60,y:1}});await paste('new');assert.equal(await text(),'new\n***\ntwo');
 // Below it, as before.
 await open('one\n\n---\ntwo');{const r=await page.locator('#richEditor hr').boundingBox();await page.mouse.click(r.x+100,r.y+14)}await paste('new');assert.equal(await text(),'one\n\n---\nnew\ntwo');
 // Deleting the last line below a divider leaves the divider.
 await open('one\n\n---\nab');await page.locator('#richEditor > div').last().click();await page.keyboard.press('End');for(let i=0;i<3;i++)await page.keyboard.press('Backspace');assert.equal(await text(),'one\n\n---');
 for(const key of ['Backspace','Delete']){await open('one\n\n---\nab');await page.locator('#richEditor > div').last().click({clickCount:3});await page.keyboard.press(key);assert.equal(await text(),'one\n\n---\n');await page.keyboard.type('x');assert.equal(await text(),'one\n\n---\nx')}
 // Words in the link change; the name in the Files list stays.
 await open('See [Plan](file:///C:/Plan.pdf) now');const list=()=>ev(()=>[...document.querySelectorAll('#sidebar-files .fileLink')].map(b=>b.textContent));
 await ev(()=>selectSidebarTab('files'));assert.deepEqual(await list(),['Plan']);
 await ev(()=>{const a=document.querySelector('#richEditor a');a.firstChild.data='Plans';$('richEditor').dispatchEvent(new InputEvent('input',{bubbles:true}))});await page.waitForTimeout(100);
 assert.match(await text(),/\[Plans\]/);assert.deepEqual(await list(),['Plan']);
 // The chosen tab holds for another item and in the Calendar's panel; a new start shows Properties.
 await ev(()=>{const i=createItem(db,'Note');i.title='Other';selected=i.id;render();edit(i.id)});assert.equal(await page.locator('#sidebar-files').isVisible(),true);
 await ev(()=>{focusAppArea(3);setItemPanel(true)});await page.waitForTimeout(100);assert.equal(await page.locator('#itemPanel [data-item-tab=files]').getAttribute('aria-selected'),'true');
 await page.keyboard.press('ControlOrMeta+Alt+Digit2');assert.equal(await ev(()=>sidebarState.tab),'headings');
 await page.reload();assert.equal(await ev(()=>sidebarState.tab+itemPanelTab),'propertiesproperties');
 // Group menus.
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const t=today().slice(0,7);let n=0;const mk=(title,tags=[],x={})=>{const i=createItem(db,x.target?'Todo':'Note');i.title=title;i.explicitTags=tags;i.createdAt='2026-01-0'+(++n)+'T10:00:00.000Z';Object.assign(i,x)};
   mk('Zed',[],{target:{startMonth:t,endMonth:t}});mk('Yak');mk('Alpha',[],{target:{startMonth:t,endMonth:t}});mk('Bee');mk('Old',['meetings']);mk('New',['meetings']);mk('Ann',['people']);mk('Bob',['people']);db.settings.areaRoots=['people'];selected=null;$('richEditor').blur();setView('outline');render()});
 const rows=k=>ev(k=>[...document.querySelectorAll(`#tree .outlineSection[data-section-key=${k}] .row .title`)].map(r=>r.textContent),k);
 const menu=async(section,...names)=>{await page.locator(`#tree .outlineSectionHead[data-section="${section}"]`).click({button:'right'});for(const n of names){const item=page.getByRole('menuitem',{name:n}).last();await item.click()}};
 await menu('sec|projects','Sort','Title A–Z');assert.deepEqual(await rows('projects'),['Alpha','Zed']);assert.deepEqual(await rows('other'),['Yak','Bee'],'the other groups keep their order');
 await menu('sec|other','Sort','Title A–Z');assert.deepEqual(await rows('other'),['Bee','Yak']);
 assert.deepEqual(await rows('meetings'),['New','Old']);await menu('sec|meetings','Sort','Oldest first');assert.deepEqual(await rows('meetings'),['Old','New']);assert.equal(await ev(()=>db.settings.outlineSort.meetings),'oldest');
 await menu('area|people','Sort','Title Z–A');assert.deepEqual(await rows('areas'),['Bob','Ann']);await ev(()=>undo());assert.deepEqual(await rows('areas'),['Ann','Bob']);
 await menu('area|people','New Note here');await page.waitForTimeout(150);await page.keyboard.type('Cem');await page.keyboard.press('Enter');await page.waitForTimeout(150);assert.deepEqual(await rows('areas'),['Ann','Bob','Cem']);
 await menu('sec|projects','Fold all other groups');assert.deepEqual([await rows('projects'),await rows('other'),await rows('meetings')],[['Alpha','Zed'],[],[]]);
 await menu('sec|projects','Unfold all groups');assert.equal((await rows('other')).length,2);
 // Windows keyboards: Alt+digit switches views; AltGr types its character; Ctrl+Alt picks the tab, also where
 // Windows reports it as AltGr.
 const w=await start(true),down=(o)=>w.evaluate(o=>{const e=new KeyboardEvent('keydown',{bubbles:true,cancelable:true,...o});if(o.graph)Object.defineProperty(e,'getModifierState',{value:k=>k==='AltGraph'});(document.activeElement||document.body).dispatchEvent(e);return e.defaultPrevented},o);
 const up=code=>w.evaluate(code=>window.dispatchEvent(new KeyboardEvent('keyup',{code})),code);
 await w.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const i=createItem(db,'Note');i.title='N';selected=i.id;render();edit(i.id);setView('editor');$('richEditor').focus()});
 // A Ctrl release the page never saw must not turn Alt+1–3 into the right panel's tabs.
 await w.evaluate(()=>{sidebarState.tab='properties'});await down({code:'ControlLeft',key:'Control',ctrlKey:true});await down({code:'AltLeft',key:'Alt',altKey:true});for(const [n,pane] of [[1,'outline'],[3,'calendar'],[2,'editor']]){assert.equal(await down({code:'Digit'+n,key:String(n),altKey:true}),true);await w.waitForTimeout(80);assert.equal(await w.evaluate(()=>activePane),pane)}assert.equal(await w.evaluate(()=>sidebarState.tab),'properties');await up('AltLeft');
 await down({code:'AltRight',key:'AltGraph'});assert.equal(await down({code:'Digit3',key:'#',graph:true}),false,'AltGr+3 types #');assert.equal(await down({code:'Digit3',key:'#',ctrlKey:true,altKey:true}),false);await up('AltRight');
 await down({code:'ControlLeft',key:'Control',ctrlKey:true});await down({code:'AltLeft',key:'Alt',ctrlKey:true,altKey:true});assert.equal(await down({code:'Digit3',key:'#',graph:true}),true);assert.equal(await w.evaluate(()=>sidebarState.tab),'files');await up('AltLeft');await up('ControlLeft');
 assert.equal(await down({code:'Digit1',key:'1',ctrlKey:true}),false,'Ctrl+1 is the browser’s again');
 await w.keyboard.type('Head');await w.keyboard.press('Alt+Shift+Digit2');assert.equal(await w.evaluate(()=>{syncModelFromRich();return itemById(db,selected).content}),'## Head');
 assert.equal(await down({code:'Digit3',key:'3',altKey:true}),true);await w.waitForTimeout(80);assert.equal(await w.evaluate(()=>calendarMode+editorIsOpen()),'weeksfalse');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
