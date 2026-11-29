// Attach file: any file is copied into the library, shown as a file chip, listed in Files and opened in its app.
const assert=require('node:assert/strict');
const {webkit,chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
  await page.evaluate(()=>{
   window.calls=[];
   window.notesDesktop={sqlite:{imageEditing:true,async readImage(){return null},
     async importAttachment(lib,data,name,confirmed){calls.push(['import',lib,name,atob(data),confirmed]);return {hash:'d'.repeat(64),extension:name.split('.').pop().toLowerCase(),bytes:atob(data).length,name}},
     async openAttachment(lib,hash,meta){calls.push(['open',lib,hash,meta.name,meta.extension,meta.bytes])}}};
   initManagedImageImports();installDatabase(createEmptyDatabase());autosaveEnabled=false;storage.handle={sqlite:true,id:'library'};
   const n=createItem(db,'Note');n.title='Contract';n.content='Signed copy: ';window.nid=n.id;render();edit(n.id);
  });
  // The button sits next to Insert image, each with its own tooltip.
  await page.evaluate(()=>{const p=$('richEditor').firstElementChild.firstChild;const r=document.createRange();r.setStart(p,p.length);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r);rememberRichSelection()});
  await page.locator('#formatMenu summary').click();
  assert.equal(await page.evaluate(()=>$('insertImage').nextElementSibling.id),'attachFile');
  assert.deepEqual(await page.evaluate(()=>[$('insertImage').getAttribute('aria-label'),$('attachFile').getAttribute('aria-label')]),['Insert image','Attach file']);
  await page.locator('#attachFile').hover();await page.waitForTimeout(500);
  assert.match(await page.evaluate(()=>document.querySelector('.formatTooltip,[role=tooltip]:not([hidden])')?.textContent||''),/Attach file/);
  const chooser=page.waitForEvent('filechooser');await page.locator('#attachFile').click();
  await (await chooser).setFiles({name:'Lease [final].PDF',mimeType:'application/pdf',buffer:Buffer.from('PDF bytes')});
  await page.waitForFunction(()=>document.querySelector('#richEditor .attachmentRef'));
  assert.deepEqual(await page.evaluate(()=>calls[0]),['import','library','Lease [final].PDF','PDF bytes',false]);
  const content=()=>page.evaluate(()=>{syncModelFromRich();return itemById(db,nid).content});
  const hash='d'.repeat(64);
  assert.equal(await content(),'Signed copy: [Lease \\[final\\].PDF](attachments/'+hash+'.pdf)');
  assert.deepEqual(await page.evaluate(h=>db.fileAssets[h],hash),{extension:'pdf',bytes:9,name:'Lease [final].PDF'});
  // It reads back as the same chip, and opens with a double-click or Cmd/Ctrl+click.
  await page.evaluate(()=>{const i=itemById(db,nid);syncRichFromModel(i)});
  assert.equal(await page.locator('#richEditor .attachmentRef .refTitle').textContent(),'Lease [final].PDF');
  assert.equal(await content(),'Signed copy: [Lease \\[final\\].PDF](attachments/'+hash+'.pdf)');
  await page.locator('#richEditor .attachmentRef').dblclick();
  assert.deepEqual(await page.evaluate(()=>calls.at(-1)),['open','library',hash,'Lease [final].PDF','pdf',9]);
  // Listed in the Files tab, where a click shows it and a double-click opens it.
  await page.evaluate(()=>selectSidebarTab('files'));
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#sidebar-files .fileLink')].map(l=>l.textContent)),['Lease [final].PDF']);
  await page.locator('#sidebar-files .fileLink').dblclick();
  await page.waitForFunction(()=>calls.filter(c=>c[0]==='open').length===2);
  await page.locator('#sidebar-files .fileLink').click();
  await page.waitForFunction(()=>document.querySelector('#richEditor .attachmentRef.fileRevealFlash'));
  // Backspace after the chip removes it as one piece.
  await page.evaluate(()=>{const chip=document.querySelector('#richEditor .attachmentRef');$('richEditor').focus();const r=document.createRange();r.setStartAfter(chip);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r)});
  await page.keyboard.press('Backspace');
  assert.equal(await content(),'Signed copy: ');
  assert.deepEqual(errors,[]);
  console.log('PASS Attach file: button and tooltip, copied into the library, file chip, Files tab, open, remove');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
