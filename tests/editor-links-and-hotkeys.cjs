// Editor links get the Files pane's commands (and Show in Finder / File Explorer); Alt+1-4 pick the side panel
// tab; Mod+N / Mod+T at the same level and Mod+Alt+N / Mod+Alt+T for a child (no more N / T); Mod+Enter marks
// the open Todo done; "/Clear formatting"; Sort section on headings; Quick Open's Create Todo first in
// Calendar-first, with the date, tag and >> pickers; collapsed headings open to reveal an item; new top-level
// items go to the top.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1400,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const evalp=(fn,arg)=>page.evaluate(fn,arg),A='e'.repeat(64);
 const M=await evalp(()=>/Mac|iPhone|iPad/.test(navigator.platform))?'Meta':'Control';
 const menuLabels=()=>page.locator('.planMenu').last().locator(':scope > button').evaluateAll(bs=>bs.map(b=>b.querySelector('span')?.textContent));
 const closeMenu=()=>page.keyboard.press('Escape');
 await evalp(A=>{window.revealed=[];window.notesDesktop={revealLink:async href=>{revealed.push(href)},openLink:async()=>{},sqlite:{imageEditing:true,async readImage(){return null},async openAttachment(id,hash,meta,reveal){revealed.push([hash,meta.name,reveal])}}};
  initManagedImageImports();installDatabase(createEmptyDatabase());autosaveEnabled=false;storage.handle={sqlite:true,id:'library'};
  db.fileAssets={[A]:{extension:'pdf',bytes:3,name:'Lease'}};
  const n=createItem(db,'Note');n.title='Contract';n.content='See [Lease](attachments/'+A+'.pdf), [Plan](file:///Users/me/Plan.pdf) and [Site](https://example.com).';window.nid=n.id;
  const t=createItem(db,'Todo');t.title='Call bank';window.tid=t.id;render();edit(n.id);setView('editor')},A);

 // Attachment chip: the Files pane's commands, Show in Files pane instead of Show in note.
 const reveal=await evalp(()=>revealFileLabel());
 await page.locator('#richEditor .attachmentRef').click({button:'right'});
 assert.deepEqual(await menuLabels(),['Show in Files pane','Open',reveal,'Rename…','Remove from Files list','Delete…']);
 await page.locator('.planMenu').last().getByRole('menuitem',{name:reveal}).click();
 // Shown in its folder under its name with the type's extension, even when the name leaves it off.
 assert.deepEqual(await evalp(()=>revealed.pop()),[A,'Lease.pdf',true]);
 await page.locator('#richEditor .attachmentRef').click({button:'right'});await page.locator('.planMenu').last().getByRole('menuitem',{name:'Show in Files pane'}).click();
 assert.equal(await evalp(()=>sidebarState.tab),'files');
 assert.equal(await page.locator('#sidebar-files .fileCard.current .fileLink').textContent(),'Lease');
 // A link to a computer file adds Edit link…; Show in Finder / File Explorer reveals the file itself.
 await page.locator('#richEditor a[href^="file:"]').click({button:'right'});
 assert.deepEqual(await menuLabels(),['Show in Files pane','Open',reveal,'Edit link…','Rename…','Remove from Files list','Remove link…']);
 await page.locator('.planMenu').last().getByRole('menuitem',{name:reveal}).click();
 assert.equal(await evalp(()=>revealed.pop()),'file:///Users/me/Plan.pdf');
 // A web link keeps a short menu.
 await page.locator('#richEditor a[href^="https:"]').click({button:'right'});
 assert.deepEqual(await menuLabels(),['Open link','Copy link address','Edit link…']);await closeMenu();

 // Alt+1-4 pick the side panel tab, also while typing.
 await page.locator('#richEditor').click();
 for(const [key,tab] of [['3','files'],['4','details'],['1','properties'],['2','headings']]){await page.keyboard.press('Alt+Digit'+key);assert.equal(await evalp(()=>sidebarState.tab),tab,'Alt+'+key)}
 assert.equal(await evalp(()=>itemById(db,nid).content.includes('¡')),false);

 // Mod+Enter in the editor marks the open Todo done, and back.
 await evalp(()=>{edit(tid)});await page.locator('#richEditor').click();
 await page.keyboard.press(M+'+Enter');assert.equal(await evalp(()=>itemById(db,tid).status),'Done');
 await page.keyboard.press(M+'+Enter');assert.equal(await evalp(()=>itemById(db,tid).status),'Todo');

 // "/Clear formatting" turns the line back into plain text.
 await evalp(()=>{const n=itemById(db,nid);n.content='# Big title';edit(nid)});
 await evalp(()=>{const b=$('richEditor').querySelector('[data-mdblock="h1"],h1');const r=document.createRange();r.selectNodeContents(b);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);$('richEditor').focus()});
 await page.keyboard.type(' /clear');await page.waitForTimeout(100);
 assert.equal(await page.locator('#caretPopover .caretPopoverItem').first().textContent(),'Clear formatting');
 await page.keyboard.press('Enter');
 assert.equal(await evalp(()=>{syncModelFromRich();return itemById(db,nid).content.trim()}),'Big title');

 // Outline: single N / T no longer create; Mod+Alt+N / Mod+Alt+T create a child; Mod+N a sibling.
 await evalp(()=>{closeRightEditor();setView('outline');selected=tid;focusPane('outline');focusOutlineItem(tid)});
 const count=()=>evalp(()=>activeItems(db).length);let before=await count();
 await page.keyboard.press('n');await page.keyboard.press('t');assert.equal(await count(),before);
 await page.keyboard.press(M+'+Alt+KeyT');
 assert.deepEqual(await evalp(()=>{const i=itemById(db,selected);return [i.type,i.parentId===tid]}),['Todo',true]);
 await page.keyboard.press('Escape');await evalp(()=>{selected=tid;focusOutlineItem(tid)});
 await page.keyboard.press(M+'+Alt+KeyN');
 assert.deepEqual(await evalp(()=>{const i=itemById(db,selected);return [i.type,i.parentId===tid]}),['Note',true]);
 await page.keyboard.press('Escape');

 // New top-level items go to the top of the Outline.
 await evalp(()=>{selected=null;quickCreateRoot('Note')});await page.keyboard.type('Top note');await page.keyboard.press('Enter');
 assert.equal(await evalp(()=>itemById(db,visibleOutlineIds()[0]).title),'Top note');

 // Headings: Sort section ▸ sorts only the heading's own items.
 await evalp(()=>{const g=createItem(db,'Note');g.title='Groceries';placeNewItemFirst(db,g);
   const make=(t,parent,h)=>{const i=createItem(db,'Note',parent.id);i.title=t;if(h)i.heading=true;return i};
   const fruit=make('Fruit',g,1),veg=make('Veg',g,1);for(const t of ['pear','apple'])make(t,fruit);for(const t of ['leek','bean'])make(t,veg);
   window.fruit=fruit.id;window.veg=veg.id;render()});
 await page.locator(`#tree .row[data-id="${await evalp(()=>fruit)}"] .title`).click({button:'right'});
 await page.locator('.planMenu').last().getByRole('menuitem',{name:'Sort section'}).hover();
 await page.locator('.planMenu').last().getByRole('menuitem',{name:'Title A–Z'}).click();
 const titles=id=>evalp(id=>childrenOf(db,id).map(i=>i.title),id);
 assert.deepEqual(await titles(await evalp(()=>fruit)),['apple','pear']);
 assert.deepEqual(await titles(await evalp(()=>veg)),['leek','bean'],'the other heading is untouched');
 // Heading items are drawn flush with their heading.
 const pear=await evalp(()=>activeItems(db).find(i=>i.title==='pear').id);
 const pad=id=>page.locator(`#tree .row[data-id="${id}"]`).evaluate(r=>getComputedStyle(r).paddingLeft);
 assert.equal(await pad(pear),await pad(await evalp(()=>fruit)),'flush, not indented');

 // An item under a collapsed heading is revealed: the heading opens.
 await evalp(()=>{setOutlineCollapsed(itemById(db,fruit),true);render()});
 assert.equal(await page.locator(`#tree .row[data-id="${pear}"]`).count(),0);
 await evalp(id=>revealOutlineItem(id),pear);
 assert.equal(await evalp(()=>outlineCollapsed(itemById(db,fruit))),false);
 assert.equal(await page.locator(`#tree .row[data-id="${pear}"]`).count(),1);

 // Quick Open: Calendar first puts Create Todo first; @, # and >> open their pickers and fill in the text.
 await evalp(()=>{const g=createItem(db,'Note');g.title='Groceries';const s=createItem(db,'Note');s.title='Shop list #shopping';window.gid=g.id;render()});
 await page.keyboard.press(M+'+KeyK');await page.locator('#refSearch').focus();
 await page.keyboard.type('Buy milk');
 assert.match(await page.locator('#refResults [data-create-reference]').first().textContent(),/^Create Todo/);
 await page.keyboard.type(' @tom');assert.equal(await page.locator('#dateSuggestions').isVisible(),true);
 await page.keyboard.press('Enter');
 const tomorrow=await evalp(()=>{const d=new Date();d.setDate(d.getDate()+1);return iso(d)});
 assert.equal(await page.locator('#refSearch').inputValue(),'Buy milk @'+tomorrow.split('-').reverse().join('/')+' ');
 await page.keyboard.type('#shop');assert.equal(await page.locator('#tagSuggestions').isVisible(),true);
 await page.keyboard.press('Enter');
 await page.keyboard.type(' ^Groc');assert.equal(await page.locator('#caretPopover').isVisible(),true);
 // No item is named exactly "Groc": items whose title starts with it come first, then the Create rows.
 // Enter takes Groceries and leaves the Todo open for more typing.
 const rows=await page.locator('#caretPopover .caretPopoverItem').evaluateAll(b=>b.map(x=>x.querySelector('span:not(.itemMarker)')?.firstChild?.textContent.trim()||x.textContent.trim()));
 assert.equal(rows[0],'Groceries');assert.ok(rows.indexOf('Create Note: “Groc”')>rows.lastIndexOf('Groceries'),rows.join(' | '));
 await page.keyboard.press('Enter');assert.equal(await page.locator('#modalbg').evaluate(e=>e.classList.contains('open')),true,'Enter on an item keeps Quick Open open');
 assert.match(await page.locator('#refSearch').inputValue(),/\^Groceries $/);
 await page.locator('#refResults button',{hasText:'Create Todo'}).click();
 const made=await evalp(()=>{const i=activeItems(db).find(i=>i.title==='Buy milk');return i&&{type:i.type,parent:i.parentId===gid,dates:i.scheduledDates,tags:i.explicitTags,title:i.title}});
 assert.deepEqual(made,{type:'Todo',parent:true,dates:[tomorrow],tags:['shopping'],title:'Buy milk'});
 // Editor first keeps Create Note first.
 await evalp(()=>{appearance.defaultView='editor'});await page.keyboard.press('Escape');
 await page.keyboard.press(M+'+KeyK');await page.locator('#refSearch').focus();await page.keyboard.type('Something new');
 assert.match(await page.locator('#refResults [data-create-reference]').first().textContent(),/^Create Note/);

 assert.deepEqual(errors,[]);await browser.close();console.log('PASS editor links, side panel keys, Mod+Enter, /Clear formatting, Sort section, Quick Open pickers');
})().catch(e=>{console.error(e);process.exit(1)});
