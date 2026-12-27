// The browser version (scripts/build-web.cjs): one file opened from disk that keeps libraries in the browser.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),{pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ytnh-web-')),file=path.join(dir,'ytnh-web.html');
 execFileSync(process.execPath,[path.resolve(__dirname,'../scripts/build-web.cjs'),file],{stdio:'pipe'});
 const html=fs.readFileSync(file,'utf8');
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch({headless:true,...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
 const context=await browser.newContext({viewport:{width:1400,height:1000},acceptDownloads:true}),errors=[],requests=[];
 const watch=p=>{p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(!/^(file|data|blob|about):/.test(r.url()))requests.push(r.url())});return p};
 const page=watch(await context.newPage());let count=0;
 async function test(name,fn){await fn();assert.deepEqual(errors,[]);console.log('PASS '+name);count++}
 const status=()=>page.evaluate(()=>$('storageStatus').textContent);
 const dialog=()=>page.locator('dialog.libraryDialog[open]');
 const answer=async(button,name)=>{await dialog().waitFor();const open=await dialog().elementHandle();if(name!==undefined)await dialog().locator('input').fill(name);await dialog().getByRole('button',{name:button,exact:true}).click();await open.waitForElementState('hidden');await page.waitForFunction(()=>!window.notesDesktop.sqlite.busy)};
 const addNote=title=>page.evaluate(async title=>{const i=createItem(db,'Note');i.title=title;markDirty();render();return requestDatabaseSave({manual:true})},title);
 const opened=name=>page.waitForFunction(name=>storage.name===name&&!!db,name);
 const titles=()=>page.evaluate(()=>activeItems(db).map(i=>i.title).sort());

 await test('the file is self-contained and loads nothing else',async()=>{
  assert(!/<script src=|<link rel="stylesheet"/.test(html));assert(html.includes('data-build="web"'));assert(html.includes("connect-src 'none'"));
  await page.goto(pathToFileURL(file).href);
  await page.locator('.welcomeEmpty').waitFor();
  assert.equal(await page.evaluate(()=>!!window.notesDesktop?.web&&!window.__TAURI__),true);
 });
 await test('New Library keeps a library in the browser',async()=>{
  await page.locator('.welcomeEmpty [data-welcome="new"]').click();
  await answer('Keep in Browser','Work');
  await opened('Work');
  assert.equal(await addNote('First note'),true);
  assert.match(await status(),/Saved in this browser · Work/);
 });
 await test('the library reopens after a reload',async()=>{
  await page.reload();await page.waitForFunction(()=>!!db);
  assert.equal(await page.evaluate(()=>storage.name),'Work');
  assert.deepEqual(await titles(),['First note']);
 });
 let exported;
 await test('Export as JSON downloads the whole library',async()=>{
  const [download]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>$('exportJson').click())]);
  assert.match(download.suggestedFilename(),/^Work \d{4}-\d{2}-\d{2}\.json$/);
  exported=path.join(dir,'library.json');await download.saveAs(exported);
  const model=JSON.parse(fs.readFileSync(exported,'utf8'));assert(model.items.some(i=>i.title==='First note'));
 });
 await test('Import JSON copies an exported library in as a new one',async()=>{
  const model=JSON.parse(fs.readFileSync(exported,'utf8'));model.items.find(i=>i.title==='First note').title='From the desktop';
  fs.writeFileSync(exported,JSON.stringify(model));
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.evaluate(()=>$('importJson').click())]);
  await chooser.setFiles(exported);
  await dialog().waitFor();
  assert.equal(await dialog().locator('input').inputValue(),'Imported library');
  await answer('Import','Mac library');
  await opened('Mac library');
  assert.deepEqual(await titles(),['From the desktop']);
 });
 await test('Open Library lists the other libraries in this browser',async()=>{
  await page.evaluate(()=>$('openFile').click());await dialog().waitFor();
  const options=await dialog().locator('option').allTextContents();
  assert.equal(options.length,1);assert.match(options[0],/^Work · in this browser, saved /);
  await answer('Open');
  await opened('Work');assert.deepEqual(await titles(),['First note']);
  const recent=await page.evaluate(async()=>(await recentFileRecords()).map(r=>r.name));
  assert.deepEqual(recent,['Work','Mac library']);
 });
 await test('Restore Earlier Version goes back and keeps the current state',async()=>{
  await page.evaluate(()=>$('restoreBackup').click());
  await answer('Restore');
  await page.waitForFunction(()=>activeItems(db).length===0);
  await page.evaluate(()=>$('restoreBackup').click());
  await dialog().locator('select').selectOption({index:0});
  await answer('Restore');
  await page.waitForFunction(()=>activeItems(db).length===1);
  assert.deepEqual(await titles(),['First note']);
 });
 await test('item history reads earlier versions from the kept copies',async()=>{
  const versions=await page.evaluate(async()=>{const i=activeItems(db)[0];i.title='Renamed';markDirty();await requestDatabaseSave({manual:true});return window.notesDesktop.sqlite.itemHistory(i.id)});
  assert(versions.some(v=>v.title==='First note'));
 });
 await test('saving after another tab saved stops with a conflict',async()=>{
  const other=watch(await context.newPage());await other.goto(pathToFileURL(file).href);await other.waitForFunction(()=>storage.name==='Work');
  assert.equal(await other.evaluate(async()=>{const i=createItem(db,'Note');i.title='Other tab';markDirty();return requestDatabaseSave({manual:true})}),true);
  assert.equal(await addNote('This tab'),false);
  assert.match(await status(),/Conflict detected/);
  await other.close();
  await page.evaluate(()=>{saveBlocked=false;markClean()});
 });
 await test('cold archives are kept with the library and restore from the Archive window',async()=>{
  await page.reload();await page.waitForFunction(()=>!!db);
  const id=await page.evaluate(async()=>{const i=createItem(db,'Note');i.title='Old project';i.archived=true;markDirty();await requestDatabaseSave({manual:true});return i.id});
  assert.equal(await page.evaluate(id=>coldArchiveRoots([id]),id),true);
  assert(!(await page.evaluate(id=>!!itemById(db,id),id)));
  await page.evaluate(()=>$('restoreColdArchive').click());
  await answer('Restore');
  await page.waitForFunction(id=>!!itemById(db,id),id);
 });
 await test('Alt+N and Alt+T create a Note and a Task, and Help says so',async()=>{
  await page.evaluate(()=>{$('tree').focus();document.activeElement.blur()});
  const before=await page.evaluate(()=>db.items.length);
  await page.keyboard.press('Alt+KeyN');await page.keyboard.type('Key note');await page.keyboard.press('Enter');await page.evaluate(()=>document.activeElement.blur());
  await page.keyboard.press('Alt+KeyT');await page.keyboard.type('Key task');await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>db.items.length),before+2);
  assert.deepEqual(await page.evaluate(()=>['Key note','Key task'].map(t=>db.items.find(i=>i.title===t)?.type)),['Note','Todo']);
  await page.evaluate(()=>openHelp());
  await page.locator('.helpNavItem',{hasText:'The browser version'}).click();
  const help=await page.locator('.helpPage').textContent();
  assert(help.includes('Open File…'));assert(/create a new Note or Task/.test(help));
  assert.equal(await page.evaluate(()=>NEW_ITEM_KEYS.Note),'Alt+N');
  await page.evaluate(()=>closeModalShell());
 });
 await test('Settings has no desktop-only options',async()=>{
  await page.evaluate(()=>$('settingsBtn').click());
  assert.equal(await page.locator('#settingsGlobalQuickOpen').count(),0);
  await page.evaluate(()=>closeModalShell());
 });
 await test('Delete Library removes it from this browser',async()=>{
  await page.evaluate(()=>$('forgetLibrary').click());
  await Promise.all([page.waitForEvent('load'),dialog().getByRole('button',{name:'Delete Library'}).click()]);
  await page.locator('.welcomeEmpty').waitFor();
  assert.deepEqual(await page.evaluate(async()=>(await recentFileRecords()).map(r=>r.name)),['Mac library']);
 });
 await test('nothing was requested from the network',async()=>{assert.deepEqual(requests,[])});
 console.log(count+' web version checks passed');await browser.close();fs.rmSync(dir,{recursive:true,force:true});
})().catch(e=>{console.error(e);process.exit(1)});
