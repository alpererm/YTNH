// Headings inside projects: label-only dividers among siblings. They have no marker, collapse their
// section, are skipped while hidden by keyboard navigation, carry their section when dragged, cannot
// be scheduled, and convert to a real parent or a plain Note.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 const p=await browser.newPage({viewport:{width:1300,height:850}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const setup=()=>p.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());db.settings.hideWeekends=false;
  const mk=(type,title,parent,extra={})=>{const i=createItem(db,type,parent?.id);i.title=title;Object.assign(i,extra);return i};
  const proj=mk('Todo','Supplier programme');const h1=mk('Note','Preparation',proj,{heading:true});const a=mk('Todo','Collect requirements',proj);const b=mk('Todo','Shortlist vendors',proj);
  const h2=mk('Note','Negotiation',proj,{heading:true});const c=mk('Todo','Request quotation',proj);mk('Todo','Standalone',null);
  nestHeadingSections(db); // built flat, as an older library: opening it gives each heading its items
  window.ids={proj:proj.id,h1:h1.id,h2:h2.id,a:a.id,b:b.id,c:c.id};render();showCalendar()});
 const visible=()=>p.evaluate(()=>[...document.querySelectorAll('#tree .row:not(.sectionHidden) .title')].map(t=>t.textContent));
 const row=id=>p.locator(`#tree .row[data-id="${id}"]`);

 await setup();let ids=await p.evaluate(()=>ids);
 assert.equal(await row(ids.h1).locator('.itemMarker').count(),0,'headings have no status marker');
 assert.equal(await row(ids.h1).evaluate(r=>r.classList.contains('headingRow')),true);

 await row(ids.h1).locator('.headingToggle').click();
 assert.deepEqual(await visible(),['Supplier programme','Preparation','Negotiation','Request quotation','Standalone'],'clicking the arrow collapses the section up to the next heading');
 await p.evaluate(id=>{selected=id;focusOutlineItem(id)},ids.h1);
 await p.keyboard.press('ArrowDown');
 assert.equal(await p.evaluate(()=>selected),ids.h2,'keyboard navigation skips hidden rows');
 await p.evaluate(id=>{selected=id;focusOutlineItem(id)},ids.h1);
 await p.keyboard.press('ArrowRight');
 assert.equal((await visible()).length,7,'Right expands a collapsed heading');
 await p.keyboard.press('ArrowLeft');
 assert.equal((await visible()).length,5,'Left collapses it again');
 await p.keyboard.press('ArrowRight');

 assert.equal(await p.evaluate(id=>addExplicitScheduledDate(itemById(db,id),'2026-11-23'),ids.h1),false,'headings cannot be scheduled');
 assert.deepEqual(await p.evaluate(id=>itemById(db,id).scheduledDates||[],ids.h1),[]);

 // Dragging a heading carries its section with it.
 await row(ids.h1).locator('.title').dragTo(row(ids.c),{targetPosition:{x:60,y:Math.floor((await row(ids.c).boundingBox()).height-3)}});
 const order=await visible();
 assert.ok(order.indexOf('Preparation')>order.indexOf('Request quotation'),'heading moved below the drop target: '+order.join(' | '));
 assert.deepEqual(order.slice(order.indexOf('Preparation'),order.indexOf('Preparation')+3),['Preparation','Collect requirements','Shortlist vendors'],'its section moved with it');

 // Mod+Alt+Shift+H in the Outline creates a heading and starts renaming it (plain H no longer does).
 await setup();ids=await p.evaluate(()=>ids);
 await p.evaluate(id=>{selected=id;focusOutlineItem(id)},ids.proj);
 await p.keyboard.press('h');
 assert.equal(await p.evaluate(()=>db.items.filter(x=>x.heading).length),2,'plain H creates nothing');
 const M=await p.evaluate(()=>/Mac|iPhone|iPad/.test(navigator.platform))?'Meta':'Control';
 await p.keyboard.press(M+'+Alt+Shift+KeyH');
 const created=await p.evaluate(()=>{const i=db.items.find(x=>x.heading&&!Object.values(ids).includes(x.id));return i&&{id:i.id,type:i.type}});
 assert.ok(created,'Mod+Alt+Shift+H creates a heading');assert.equal(created.type,'Note');

 // Convert to parent: the section becomes its children; convert to Note: just a plain Note.
 await setup();ids=await p.evaluate(()=>ids);
 await p.evaluate(()=>{convertHeadingToParent(itemById(db,ids.h1));render()});
 assert.equal(await p.evaluate(()=>itemById(db,ids.a).parentId),ids.h1);
 assert.equal(await p.evaluate(()=>itemById(db,ids.b).parentId),ids.h1);
 assert.equal(await p.evaluate(()=>itemById(db,ids.c).parentId),ids.h2,'items of the next heading stay with it');
 assert.equal(await p.evaluate(()=>!!itemById(db,ids.h1).heading),false);
 await p.evaluate(()=>{convertHeadingToNote(itemById(db,ids.h2));render()});
 assert.equal(await p.evaluate(()=>!!itemById(db,ids.h2).heading),false);
 assert.equal(await p.evaluate(()=>itemById(db,ids.c).parentId),ids.proj,'converting to a Note leaves its items in place, at its level');
 assert.deepEqual(await p.evaluate(()=>childrenOf(db,ids.proj).map(i=>i.title)),['Preparation','Negotiation','Request quotation']);
 assert.equal(await row(ids.h2).locator('.itemMarker').count(),1,'a converted Note gets its marker back');

 // Filters keep a heading while something under it is visible; search shows "Project › Heading".
 await setup();ids=await p.evaluate(()=>ids);
 await p.evaluate(()=>{const e=createItem(db,'Note',ids.proj);e.title='Empty';e.heading=true;render()});
 assert.ok((await visible()).includes('Empty'),'without filters an empty heading stays');
 await p.evaluate(()=>{for(const o of $('filterType').options)o.selected=o.value==='todos';$('filterType').dispatchEvent(new Event('change'))});
 assert.deepEqual(await visible(),['Supplier programme','Preparation','Collect requirements','Shortlist vendors','Negotiation','Request quotation','Standalone'],'Todos filter keeps headings with Todos under them and hides the empty one');
 await p.evaluate(()=>{for(const o of $('filterType').options)o.selected=false;$('filterType').dispatchEvent(new Event('change'));$('search').value='quotation';$('search').dispatchEvent(new Event('input'));render()});
 assert.equal(await p.locator(`#tree .row[data-id="${ids.c}"] .searchContext`).textContent(),'Supplier programme › Negotiation');
 await p.evaluate(()=>{$('search').value='';$('search').dispatchEvent(new Event('input'));render()});

 // Headings are parents: tags stay on the heading; an older library is converted once when opened.
 await setup();ids=await p.evaluate(()=>ids);
 assert.deepEqual(await p.evaluate(()=>{itemById(db,ids.h1).explicitTags=['phase'];itemById(db,ids.proj).explicitTags=['work'];return inheritedTags(db,itemById(db,ids.a))}),['work'],'a heading does not pass its tags down');
 const converted=await p.evaluate(()=>{
   const flat=JSON.parse(JSON.stringify(db));delete flat.settings.headingParents;
   for(const id of [ids.a,ids.b,ids.h2,ids.c]){const i=flat.items.find(x=>x.id===id);i.parentId=ids.proj;i.rootId=null}
   flat.items.find(x=>x.id===ids.h1).parentId=ids.proj;
   [ids.h1,ids.a,ids.b,ids.h2,ids.c].forEach((id,n)=>flat.items.find(x=>x.id===id).order=n+1);
   const next=migrateDatabase(flat),parent=id=>next.items.find(x=>x.id===id).parentId;
   const again=migrateDatabase(JSON.parse(JSON.stringify(next)));
   return {a:parent(ids.a),b:parent(ids.b),h2:parent(ids.h2),c:parent(ids.c),flag:next.settings.headingParents,stable:JSON.stringify(again.items)===JSON.stringify(next.items)};
 });
 assert.deepEqual(converted,{a:ids.h1,b:ids.h1,h2:ids.proj,c:ids.h2,flag:true,stable:true},'sections become children, once');

 // Deleting a heading can keep its items, in place.
 await p.evaluate(()=>{selected=ids.h1;deleteOutlineSelection()});
 await p.locator('#deleteHeadingOnly').click();
 assert.deepEqual(await p.evaluate(()=>childrenOf(db,ids.proj).map(i=>i.title)),['Collect requirements','Shortlist vendors','Negotiation']);
 assert.equal(await p.evaluate(()=>activeItems(db).some(i=>i.id===ids.h1)),false,'the heading itself is deleted');

 assert.deepEqual(errors,[]);
 await browser.close();console.log('PASS headings: collapse, keyboard, drag with section, no scheduling, H key, conversions, headings as parents');
})().catch(e=>{console.error(e);process.exit(1)});
