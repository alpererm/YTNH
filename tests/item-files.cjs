// The Files pane: one card per picture, attached file or linked file, with its date and the library's fields.
const assert=require('node:assert/strict');
const {webkit,chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
  await page.evaluate(()=>{
   window.opened=[];
   window.notesDesktop={openLink:async href=>{opened.push(href)},sqlite:{imageEditing:true,async readImage(){return {extension:'svg',data:btoa('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="red"/></svg>')}},async openImage(lib,hash){opened.push('image:'+hash)},async openAttachment(lib,hash){opened.push('attachment:'+hash)}}};
   initManagedImageImports();installDatabase(createEmptyDatabase());autosaveEnabled=false;
   const hash='c'.repeat(64),att='d'.repeat(64);db.imageAssets={[hash]:{extension:'gif',bytes:10}};db.fileAssets={[att]:{extension:'pdf',bytes:20,name:'Lease.pdf'}};storage.handle={sqlite:true,id:'library'};
   const item=createItem(db,'Note');item.title='Project';item.content='Intro\n'+managedImageMarkdown('Site map',hash,'gif')+'\nSee [Report](file:///Users/me/Report.pdf), [Lease.pdf](attachments/'+att+'.pdf) and https://example.com';
   item.fileInfo={['attachment:'+att]:{added:new Date(2026,10,23,10).toISOString()}};
   const other=createItem(db,'Note');other.title='Other';window.ids={item:item.id,other:other.id,hash,att};
   render();edit(item.id);selectSidebarTab('files');
  });
  const ids=await page.evaluate(()=>ids);
  // The tabs are words, all in the same style (the Boards app's): Files sits third.
  const tabs=await page.evaluate(()=>[...document.querySelectorAll('[data-sidebar-tab]')].map(b=>{const c=getComputedStyle(b);return [b.dataset.sidebarTab,b.textContent.trim(),c.fontSize,c.borderBottomWidth,c.paddingBottom,!!b.querySelector('svg')]}));
  assert.deepEqual(tabs.map(t=>t.slice(0,2)),[['properties','Properties'],['headings','Contents'],['files','Files'],['details','Details']]);
  for(const t of tabs)assert.deepEqual(t.slice(2),tabs[0].slice(2),'same style: '+t[0]);
  assert.equal(tabs[0][5],false,'words, no icons');
  // One card per picture, linked file and attached file (not web links), each with its own icon from the Formatting menu.
  const cards=()=>page.evaluate(()=>[...document.querySelectorAll('#sidebar-files .fileCard')].map(c=>[c.querySelector('.fileLink').textContent,...[...c.querySelectorAll('.fileFieldRow')].map(r=>r.querySelector('.fileFieldLabel').textContent+'='+(r.querySelector('.fileField,.dayFirstText')?.value??''))]));
  assert.deepEqual(await cards(),[['Site map','Date='],['Report','Date='],['Lease.pdf','Date=23/11/2026']],'no fields but Date by default; the date is when it was attached');
  const iconOf=name=>page.evaluate(n=>[...document.querySelectorAll('#sidebar-files .fileCard')].find(c=>c.querySelector('.fileLink').textContent===n).querySelector('.fileKindIcon').innerHTML,name);
  assert.equal(await iconOf('Site map'),await page.evaluate(()=>$('insertImage').querySelector('svg').innerHTML),'picture icon as Insert image');
  assert.equal(await iconOf('Lease.pdf'),await page.evaluate(()=>$('attachFile').querySelector('svg').innerHTML),'attached icon as Attach file');
  assert.equal(await iconOf('Report'),await page.evaluate(()=>$('editURL').querySelector('svg').innerHTML),'linked icon as the link button');
  // The date uses YTNH's date field and small calendar; picking another day stores it; clearing goes back.
  const leaseCard=page.locator('#sidebar-files .fileCard',{hasText:'Lease.pdf'});
  await leaseCard.locator('.dayPickerGlyph').click();
  await page.locator('.toolbarDatePopup').waitFor();
  await page.locator('.toolbarDatePopup [data-pick-date="2026-11-25"]').click();
  assert.equal(await page.evaluate(k=>itemById(db,ids.item).fileInfo[k].date,'attachment:'+ids.att),'2026-11-25');
  assert.equal(await leaseCard.locator('.dayFirstText').inputValue(),'25/11/2026');
  await leaseCard.locator('.dayFirstText').fill('');await leaseCard.locator('.dayFirstText').press('Enter');await leaseCard.locator('.dayFirstText').blur();
  assert.equal(await page.evaluate(k=>itemById(db,ids.item).fileInfo[k].date,'attachment:'+ids.att),undefined);
  assert.equal(await leaseCard.locator('.dayFirstText').inputValue(),'23/11/2026','back to the day it was attached');
  // A click selects a card: its empty fields and "+ Add field" show there; adding a field warns that it's library-wide.
  await page.locator('#sidebar-files .fileLink',{hasText:'Report'}).click();
  await page.waitForFunction(()=>{const c=document.querySelector('#sidebar-files .fileCard.current');return c?.querySelector('.fileLink').textContent==='Report'&&c.querySelector('.addFileField')});
  await page.locator('#sidebar-files .fileCard.current .addFileField').click();
  assert.match(await page.locator('#modalText').textContent(),/every item in this library/);
  await page.locator('#modalExtra input').fill('Owner');await page.keyboard.press('Enter');await page.waitForTimeout(50);
  assert.deepEqual(await cards(),[['Site map','Date='],['Report','Date=','Owner='],['Lease.pdf','Date=23/11/2026']],'empty fields only on the current card');
  await page.locator('#sidebar-files .fileCard.current .fileField').fill('Sam');await page.keyboard.press('Enter');
  const col=await page.evaluate(()=>db.settings.fileColumns[0]);assert.equal(col.name,'Owner');
  assert.deepEqual(await page.evaluate(()=>itemById(db,ids.item).fileInfo['file:file:///Users/me/Report.pdf']),{extra:{[col.id]:'Sam'}});
  await page.locator('#sidebar-files .fileLink',{hasText:'Site map'}).click();
  await page.waitForFunction(()=>{const c=document.querySelector('#sidebar-files .fileCard.current');return c?.querySelector('.fileLink').textContent==='Site map'&&c.querySelector('.addFileField')});
  assert.deepEqual(await cards(),[['Site map','Date=','Owner='],['Report','Date=','Owner=Sam'],['Lease.pdf','Date=23/11/2026']],'filled fields stay visible on every card');
  // A click anywhere on a card selects it (not only its name): its empty fields and "+ Add field" appear.
  await page.locator('#sidebar-files .fileCard',{hasText:'Lease.pdf'}).locator('.fileFieldLabel').first().click();
  await page.waitForFunction(()=>{const c=document.querySelector('#sidebar-files .fileCard.current');return c?.querySelector('.fileLink').textContent==='Lease.pdf'&&c.querySelector('.addFileField')});
  assert.deepEqual((await cards())[2],['Lease.pdf','Date=23/11/2026','Owner=']);
  // Clicking a field on another card selects that card and keeps the cursor in the field.
  await page.locator('#sidebar-files .fileCard',{hasText:'Report'}).locator('.fileField').click();
  await page.waitForFunction(()=>document.querySelector('#sidebar-files .fileCard.current .fileLink').textContent==='Report'&&document.activeElement.classList.contains('fileField'));
  assert.equal(await page.evaluate(()=>document.activeElement.closest('.fileCard').querySelector('.fileLink').textContent),'Report');
  // Long values wrap, so all of the text is visible.
  await page.keyboard.press('End');await page.keyboard.type(' — signed by both parties at the notary on Friday');await page.keyboard.press('Enter');
  const field=page.locator('#sidebar-files .fileCard',{hasText:'Report'}).locator('.fileField');
  assert.equal(await field.inputValue(),'Sam — signed by both parties at the notary on Friday');
  assert.ok(await field.evaluate(e=>e.scrollHeight<=e.clientHeight+1&&e.clientHeight>24),'grown to show every line');
  await page.evaluate(()=>{undo();refreshFilesPanel()});
  // The × shows only when the pointer is over that field; removing a field warns, and Undo brings it back.
  const x=page.locator('#sidebar-files .fileCard',{hasText:'Report'}).locator('.fieldRemove');
  await page.mouse.move(5,5);
  assert.equal(await x.evaluate(e=>getComputedStyle(e).visibility),'hidden');
  await page.locator('#sidebar-files .fileCard',{hasText:'Report'}).locator('.fileFieldRow').nth(1).hover();
  assert.equal(await x.evaluate(e=>getComputedStyle(e).visibility),'visible');
  await x.click();
  assert.match(await page.locator('.libraryDialog[open]').innerText(),/every item in this library[\s\S]*in 1 file/);
  await page.getByRole('button',{name:'Remove Field',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>db.settings.fileColumns),[]);
  assert.equal(await page.evaluate(()=>itemById(db,ids.item).fileInfo['file:file:///Users/me/Report.pdf']),undefined);
  await page.evaluate(()=>{undo();refreshFilesPanel()});
  assert.equal(await page.evaluate(()=>db.settings.fileColumns[0]?.name),'Owner');
  // A card's chevron folds away its fields (Date included); Collapse all / Expand all do every card; folds are remembered.
  await page.locator('#sidebar-files .fileCard',{hasText:'Report'}).locator('.fileChevron').click();
  assert.deepEqual((await cards())[1],['Report']);
  await page.evaluate(()=>{edit(ids.other);edit(ids.item);selectSidebarTab('files')});
  assert.deepEqual((await cards())[1],['Report'],'remembered per item on this computer');
  await page.getByRole('button',{name:'Collapse all'}).click();
  assert.deepEqual(await cards(),[['Site map'],['Report'],['Lease.pdf']]);
  await page.getByRole('button',{name:'Expand all'}).click();
  assert.equal((await cards())[1][0],'Report');assert.ok((await cards())[1].includes('Owner=Sam'));
  // Single click shows it in the note; double-click opens it.
  await page.locator('#sidebar-files .fileLink',{hasText:'Report'}).dblclick();
  await page.locator('#sidebar-files .fileLink',{hasText:'Lease.pdf'}).dblclick();
  await page.locator('#sidebar-files .fileLink',{hasText:'Site map'}).dblclick();
  await page.waitForFunction(()=>opened.length===3);
  assert.deepEqual(await page.evaluate(()=>opened),['file:///Users/me/Report.pdf','attachment:'+ids.att,'image:'+ids.hash]);
  await page.locator('#sidebar-files .fileLink',{hasText:'Lease.pdf'}).click();
  await page.waitForFunction(()=>document.querySelector('#richEditor .attachmentRef.fileRevealFlash'));
  // Old built-in Notes and From values become library fields when a library opens.
  const migrated=await page.evaluate(()=>{const m=JSON.parse(JSON.stringify(db));m.settings.fileColumns=[];m.items[0].fileInfo={'file:file:///Users/me/Report.pdf':{notes:'Final',from:'Anna'}};const out=migrateDatabase(m);return [out.settings.fileColumns,out.items[0].fileInfo]});
  assert.deepEqual(migrated,[[{id:'notes',name:'Notes'},{id:'from',name:'From'}],{'file:file:///Users/me/Report.pdf':{extra:{notes:'Final',from:'Anna'}}}]);
  // An item without files says so.
  await page.evaluate(()=>{const n=createItem(db,'Note');render();edit(n.id);selectSidebarTab('files')});
  assert.equal(await page.locator('#sidebar-files').innerText(),'Pictures and files linked or attached from your computer appear here.');
  assert.deepEqual(errors,[]);
  console.log('PASS Files pane: cards with matching icons, date field and calendar, library fields with warnings, hover ×, folding, open and reveal, migration');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
