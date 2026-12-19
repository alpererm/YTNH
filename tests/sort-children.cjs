// Sort children ▸ in a parent's menu and Sort top level ▸ on an empty part of the Outline: one-time reorders that
// keep headings in place, sort each heading's section on its own, and undo in one step.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1300,height:800},timezoneId:'Europe/Amsterdam'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-09T12:00:00+01:00')});
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const evalp=(fn,arg)=>page.evaluate(fn,arg);
 await evalp(()=>{installDatabase(createEmptyDatabase());autosaveEnabled=false;$('showDone').checked=true;
  const p=createItem(db,'Note');p.title='Project';
  const kid=(title,extra={},parent=p)=>{const i=createItem(db,'Todo',parent.id);i.title=title;Object.assign(i,extra);return i};
  kid('banana',{dueDate:'2026-12-20',status:'Done'});kid('Apple 10',{dueDate:'2026-12-11'});kid('apple 2',{status:'Waiting for'});
  const h=createItem(db,'Note',p.id);h.title='Later';h.heading=true;kid('Zeta',{},h);kid('Alpha',{dueDate:'2026-12-10'},h); // headings are parents
  for(const t of ['Root C','Root A','Root B']){const r=createItem(db,'Note');r.title=t}
  window.pid=p.id;render();showCalendar()});
 // The children, with a heading's items after it (as the Outline shows them).
 const kids=()=>evalp(()=>childrenOf(db,pid).flatMap(i=>i.heading?[i.title,...childrenOf(db,i.id).map(c=>c.title)]:[i.title]));
 const menu=()=>page.locator('.planMenu:not(.planSubmenu)'),sub=()=>page.locator('.planSubmenu');
 const sortBy=async label=>{await page.locator('#tree .row',{hasText:'Project'}).first().locator('.title').click({button:'right'});await menu().getByRole('menuitem',{name:'Sort children'}).click();await sub().getByRole('menuitem',{name:label,exact:true}).click()};
 // Title A–Z: natural order (2 before 10), case ignored; the heading stays, and its items (inside it) wait for Sort section.
 await sortBy('Title A–Z');
 assert.deepEqual(await kids(),['apple 2','Apple 10','banana','Later','Zeta','Alpha']);
 await sortBy('Due date');
 assert.deepEqual(await kids(),['Apple 10','banana','apple 2','Later','Zeta','Alpha'],'dated first, then by title');
 await sortBy('Status');
 assert.deepEqual(await kids(),['Apple 10','apple 2','banana','Later','Zeta','Alpha'],'Todo, Waiting for, Done');
 // One Undo puts the previous order back.
 await evalp(()=>undo());assert.deepEqual(await kids(),['Apple 10','banana','apple 2','Later','Zeta','Alpha']);
 // Top level: right-click an empty part of the Outline.
 const tree=await page.locator('#tree').boundingBox();await page.mouse.click(tree.x+tree.width/2,tree.y+tree.height-20,{button:'right'});
 await menu().getByRole('menuitem',{name:'Sort top level'}).click();await sub().getByRole('menuitem',{name:'Title Z–A'}).click();
 assert.deepEqual(await evalp(()=>childrenOf(db,null).map(i=>i.title)),['Root C','Root B','Root A','Project']);
 // A childless item has no Sort children.
 await page.locator('#tree .row',{hasText:'Root A'}).first().locator('.title').click({button:'right'});
 assert.equal(await menu().getByRole('menuitem',{name:'Sort children'}).count(),0);
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS Sort children and Sort top level');
})().catch(e=>{console.error(e);process.exit(1)});
