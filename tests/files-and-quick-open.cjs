// A link inside a table gets the link menu; Insert image and Attach file sit side by side; opening or closing a
// branch keeps the Outline's scroll; Quick Open's Create reads >>parent, @date, !due and #tags.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1300,height:700},timezoneId:'Europe/Amsterdam'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-09T12:00:00+01:00')});
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const evalp=(fn,arg)=>page.evaluate(fn,arg);
 // 1. Link in a table.
 await evalp(()=>{window.notesDesktop={sqlite:{imageEditing:true,async readImage(){return null}}};initManagedImageImports();installDatabase(createEmptyDatabase());autosaveEnabled=false;storage.handle={sqlite:true,id:'library'};
  const n=createItem(db,'Note');n.title='Table';n.content='| Site | Note |\n| --- | --- |\n| [Example](https://example.com) | x |';window.nid=n.id;render();edit(n.id);setView('editor')});
 await page.locator('#richEditor td a[href]').click({button:'right'});
 assert.equal(await page.locator('.planMenu').last().getByRole('menuitem',{name:'Edit link…'}).count(),1,'link menu opens');
 assert.equal(await evalp(()=>[...document.querySelectorAll('.linkContextMenu,.tableContextMenu,[id*=tableContext]')].filter(m=>!m.classList.contains('hidden')&&m.textContent.includes('Insert row')).length),0,'table menu stays closed');
 await page.keyboard.press('Escape');await page.mouse.click(5,5);
 await page.locator('#richEditor td').last().click({button:'right',force:true});
 assert.ok(await evalp(()=>[...document.querySelectorAll('button')].some(b=>b.offsetParent&&b.textContent==='Insert row above')),'table menu still opens on a cell');
 await page.keyboard.press('Escape');await page.mouse.click(5,5);
 // 2. Insert image and Attach file sit in the same icon grid, side by side.
 assert.equal(await evalp(()=>$('insertImage').parentElement===$('attachFile').parentElement&&$('insertImage').parentElement.classList.contains('formatGrid')),true);
 assert.equal(await evalp(()=>$('insertImage').nextElementSibling.id),'attachFile');
 // 3. Opening a branch with its arrow keeps the scroll position even when the selected item is far away.
 await evalp(()=>{showCalendar();installDatabase(createEmptyDatabase());autosaveEnabled=false;
  for(let n=0;n<60;n++){const p=createItem(db,'Note');p.title='Parent '+n;const c=createItem(db,'Note',p.id);c.title='Child '+n;setOutlineCollapsed(p,true)}
  render();selected=visibleOutlineIds()[0];paintOutlineSelection()});
 await page.waitForTimeout(50);await evalp(()=>{$('tree').scrollTop=$('tree').scrollHeight});await page.waitForTimeout(50);
 const top=await evalp(()=>$('tree').scrollTop);assert.ok(top>300,'scrolled down: '+top);
 const arrow=page.locator('#tree .row').filter({hasText:'Parent 55'}).locator('.treeExpand');
 await arrow.click();await page.waitForTimeout(100);
 assert.equal(await evalp(()=>outlineCollapsed(activeItems(db).find(i=>i.title==='Parent 55'))),false,'opened');
 assert.ok(Math.abs(await evalp(()=>$('tree').scrollTop)-top)<30,'no jump to the selected item');
 // 4. Quick Open: >>parent, @date, !due and #tags.
 await evalp(()=>{installDatabase(createEmptyDatabase());autosaveEnabled=false;const p=createItem(db,'Note');p.title='Groceries';render();showCalendar();openQuickOpen()});
 await page.locator('#refSearch').fill('Buy milk ^groceries @tomorrow !friday #shop');
 const row=page.locator('[data-create-reference="Todo"]');
 assert.match(await row.textContent(),/Create Todo: “Buy milk”under Groceries · on 10\/12\/2026 · due 11\/12\/2026 · #shop/);
 await row.click();
 assert.deepEqual(await evalp(()=>{const i=activeItems(db).find(x=>x.type==='Todo');return [i.title,itemById(db,i.parentId)?.title,i.scheduledDates,i.dueDate,i.explicitTags]}),['Buy milk','Groceries',['2026-12-10'],'2026-12-11',['shop']]);
 // Words that aren't a date stay in the title; a Note gets no due date.
 await evalp(()=>openQuickOpen());await page.locator('#refSearch').fill('Wow! great @someday');
 assert.equal(await page.locator('[data-create-reference="Note"]').textContent(),'Create Note: “Wow! great @someday”');
 await page.locator('#refSearch').fill('Idea !friday');
 assert.equal(await page.locator('[data-create-reference="Note"]').textContent(),'Create Note: “Idea !friday”');
 assert.match(await page.locator('[data-create-reference="Todo"]').textContent(),/“Idea”due 11\/12\/2026/);
 // 5. Attach file with the cursor below the last line (on the editor itself, not in a paragraph) still lands in the note.
 await evalp(()=>closeModalShell());await evalp(()=>{window.notesDesktop.sqlite.importAttachment=async(lib,data,name)=>({hash:'d'.repeat(64),extension:'pdf',bytes:3,name});
  const n=createItem(db,'Note');n.title='Attach';n.content='First line.\n\nLast line.';window.aid=n.id;render();edit(n.id);setView('editor');
  const r=document.createRange();r.setStart($('richEditor'),$('richEditor').childNodes.length);r.collapse(true);$('richEditor').focus();getSelection().removeAllRanges();getSelection().addRange(r);rememberRichSelection()});
 await page.locator('#formatMenu summary').click();
 const chooser=page.waitForEvent('filechooser');await page.locator('#attachFile').click();
 await (await chooser).setFiles({name:'Doc.pdf',mimeType:'application/pdf',buffer:Buffer.from('abc')});
 await page.waitForFunction(()=>document.querySelector('#richEditor .attachmentRef'));
 assert.equal(await evalp(()=>{syncModelFromRich();return itemById(db,aid).content}),'First line.\n\nLast line.\n[Doc.pdf](attachments/'+'d'.repeat(64)+'.pdf)');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS table link menu, image and attach side by side, branch arrows keep scroll, Quick Open marks');
})().catch(e=>{console.error(e);process.exit(1)});
