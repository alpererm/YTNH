// Files pane right-click: Show in note, Open, Rename… (always asks: in the note too, or for a linked file, before changing its link), Remove from
// Files list (the note is unchanged; "Show n hidden" brings it back) and Delete… / Remove link….
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1400,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const evalp=(fn,arg)=>page.evaluate(fn,arg),A='d'.repeat(64);
 await evalp(A=>{window.notesDesktop={sqlite:{imageEditing:true,async readImage(){return null},async openAttachment(){}}};initManagedImageImports();installDatabase(createEmptyDatabase());autosaveEnabled=false;storage.handle={sqlite:true,id:'library'};
  db.fileAssets={[A]:{extension:'pdf',bytes:3,name:'Lease.pdf'}};
  const n=createItem(db,'Note');n.title='Contract';n.content='See [Lease.pdf](attachments/'+A+'.pdf) and [Plan](file:///Users/me/Plan.pdf) here.';window.nid=n.id;render();edit(n.id);setView('editor');selectSidebarTab('files')},A);
 const content=()=>evalp(()=>{syncModelFromRich();return itemById(db,nid).content});
 const card=label=>page.locator('#sidebar-files .fileCard').filter({has:page.locator('.fileLink',{hasText:label})});
 const menu=()=>page.locator('.planMenu');
 const choose=async label=>{await page.locator('dialog[open] button',{hasText:label}).click()};
 await card('Lease.pdf').locator('.fileLink').click({button:'right'});
 assert.deepEqual(await menu().locator(':scope > button').evaluateAll(bs=>bs.map(b=>b.querySelector('span')?.textContent)),['Show in note','Open',await evalp(()=>revealFileLabel()),'Rename…','Remove from Files list','Delete…']);
 // Rename in the note too.
 await menu().getByRole('menuitem',{name:'Rename…'}).click();
 await page.locator('#modalExtra input').fill('Agreement');await page.keyboard.press('Enter');
 await choose('In Both');
 // The name is kept as typed, without the extension; the file stays a PDF.
 assert.equal(await content(),'See [Agreement](attachments/'+A+'.pdf) and [Plan](file:///Users/me/Plan.pdf) here.');
 assert.equal(await evalp(A=>db.fileAssets[A].name,A),'Agreement');
 assert.equal(await evalp(A=>attachmentFileName(db.fileAssets[A].name,db.fileAssets[A]),A),'Agreement.pdf');
 // Rename only the file: the note keeps its text, the Files list shows the file's name.
 await card('Agreement').locator('.fileLink').click({button:'right'});await menu().getByRole('menuitem',{name:'Rename…'}).click();
 // Enter in the name field doesn't also answer the next question; its default is the Files list only.
 await page.locator('#modalExtra input').fill('Deal.pdf');await page.keyboard.press('Enter');
 assert.equal(await page.locator('dialog[open] button.primary').textContent(),'Only in the Files List');await page.keyboard.press('Enter');
 assert.match(await content(),/\[Agreement\]/);assert.equal(await card('Deal.pdf').count(),1);
 // Remove from Files list: the note is unchanged, and "Show 1 hidden" brings it back.
 await card('Deal.pdf').locator('.fileLink').click({button:'right'});await menu().getByRole('menuitem',{name:'Remove from Files list'}).click();
 assert.equal(await card('Deal.pdf').count(),0);assert.match(await content(),/attachments\//);
 await page.locator('.filesShowHidden',{hasText:'Show 1 hidden'}).click();assert.equal(await card('Deal.pdf').count(),1);
 // Delete… offers "Only Remove from Files List" too; Delete from Note takes it out of the note.
 await card('Deal.pdf').locator('.fileLink').click({button:'right'});await menu().getByRole('menuitem',{name:'Delete…'}).click();
 assert.equal(await page.locator('dialog[open] button',{hasText:'Only Remove from Files List'}).count(),1);
 await choose('Delete from Note');
 assert.equal(await content(),'See and [Plan](file:///Users/me/Plan.pdf) here.');
 // A link to a computer file: the same choice. Its name in the list and the link's text are separate.
 const rename=async(from,to,how)=>{await card(from).locator('.fileLink').click({button:'right'});await menu().getByRole('menuitem',{name:'Rename…'}).click();await page.locator('#modalExtra input').fill(to);await page.keyboard.press('Enter');await choose(how);await page.waitForTimeout(50)};
 await card('Plan').locator('.fileLink').click({button:'right'});
 assert.equal(await menu().getByRole('menuitem',{name:'Remove link…'}).count(),1);await page.keyboard.press('Escape');
 await rename('Plan','Listed','Cancel');assert.equal(await content(),'See and [Plan](file:///Users/me/Plan.pdf) here.');assert.equal(await card('Plan').count(),1);
 await rename('Plan','Listed','Only in the Files List');assert.equal(await content(),'See and [Plan](file:///Users/me/Plan.pdf) here.');assert.equal(await card('Listed').count(),1);
 await rename('Listed','In note','Only in the Note');assert.equal(await content(),'See and [In note](file:///Users/me/Plan.pdf) here.');assert.equal(await card('Listed').count(),1);
 // From the link in the note the default is the note only, and the name offered is the link's text.
 await page.locator('#richEditor a[href]').click({button:'right'});await menu().getByRole('menuitem',{name:'Rename…'}).click();
 assert.equal(await page.locator('#modalExtra input').inputValue(),'In note');await page.locator('#modalExtra input').fill('Words');await page.keyboard.press('Enter');
 assert.equal(await page.locator('dialog[open] button.primary').textContent(),'Only in the Note');await page.keyboard.press('Enter');await page.waitForTimeout(50);
 assert.equal(await content(),'See and [Words](file:///Users/me/Plan.pdf) here.');assert.equal(await card('Listed').count(),1);
 await rename('Listed','Floor plan','In Both');
 assert.equal(await content(),'See and [Floor plan](file:///Users/me/Plan.pdf) here.');
 await card('Floor plan').locator('.fileLink').click({button:'right'});await menu().getByRole('menuitem',{name:'Remove link…'}).click();await choose('Remove Link');
 assert.equal(await content(),'See and here.');
 // Undo brings the link back.
 await evalp(()=>undo());assert.equal(await content(),'See and [Floor plan](file:///Users/me/Plan.pdf) here.');
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS Files pane menu: rename, hide, delete and undo');
})().catch(e=>{console.error(e);process.exit(1)});
