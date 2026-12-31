// The browser version with .ytnh library files. Chromium: files picked through the File System Access API (stood
// in for by the browser's private file system, since tests can't drive the system picker); WebKit, which has no
// such API: a file is copied into the browser and Save As… downloads one. The page is served from a local test
// server here; opened from disk it works the same (see web-version.cjs).
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),http=require('node:http'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),Core=require(path.join(root,'ytnh-core.js')),engine=process.env.BROWSER_ENGINE||'chromium';
(async()=>{
 await Core.init({initSqlJs:require(path.join(root,'vendor/sqljs/sql-wasm.js')),wasmBinary:fs.readFileSync(path.join(root,'vendor/sqljs/sql-wasm.wasm'))});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ytnh-web-files-')),file=path.join(dir,'ytnh-web.html');
 execFileSync(process.execPath,[path.join(root,'scripts/build-web.cjs'),file],{stdio:'pipe'});
 const html=fs.readFileSync(file);
 const server=http.createServer((req,res)=>{if(req.url==='/ytnh.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(html)}else{res.writeHead(404);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/ytnh.html`;
 // A library file as the desktop writes it, with a cold archive.
 const model=JSON.parse(fs.readFileSync(path.join(root,'crates/library/tests/fixtures/library.json'))),archive=fs.readFileSync(path.join(root,'crates/library/tests/fixtures/cold-archive.json'));
 const hash=await Core.digest(archive),repo=Core.Repository.create();
 await repo.save(model,null,'desktop',{'archive-id-1':[hash,archive.length]});
 const desktopFile=(await Core.writePackage(repo,new Map([[hash,new Uint8Array(archive)]]))).bytes;repo.close();
 const desktopPath=path.join(dir,'Desktop library.ytnh');fs.writeFileSync(desktopPath,desktopFile);
 // A library file with attached files: a spreadsheet (goes to the files folder) and a text file (opens in a tab).
 const xlsx=new TextEncoder().encode('spreadsheet v1'),txt=new TextEncoder().encode('Plain notes'),hx=await Core.digest(xlsx),ht=await Core.digest(txt);
 const withFiles=structuredClone(model),host=withFiles.items.find(i=>!i.archived&&i.type==='Note')||withFiles.items[0];
 host.title='Budget notes';host.content=(host.content||'')+'\n\n[Budget](attachments/'+hx+'.xlsx) and [Plain](attachments/'+ht+'.txt)';
 withFiles.fileAssets={[hx]:{extension:'xlsx',bytes:xlsx.length,name:'Budget'},[ht]:{extension:'txt',bytes:txt.length,name:'Plain'}};
 const repo2=Core.Repository.create();await repo2.save(withFiles,null,'desktop',{'archive-id-1':[hash,archive.length]});
 const filesFile=(await Core.writePackage(repo2,new Map([[hash,new Uint8Array(archive)],[hx,xlsx],[ht,txt]]))).bytes;repo2.close();
 const filesPath=path.join(dir,'Files library.ytnh');fs.writeFileSync(filesPath,filesFile);

 const browser=await ({chromium,webkit}[engine]).launch({headless:true,...(process.env.BROWSER_PATH&&engine==='chromium'?{executablePath:process.env.BROWSER_PATH}:{})});
 const context=await browser.newContext({viewport:{width:1400,height:1000},acceptDownloads:true}),errors=[];
 if(engine==='chromium')await context.grantPermissions(['clipboard-read','clipboard-write']);
 if(engine==='chromium')await context.addInitScript(()=>{
  const folder=()=>navigator.storage.getDirectory();
  window.showOpenFilePicker=async()=>{if(!window.__pick)throw new DOMException('Cancelled','AbortError');return [await (await folder()).getFileHandle(window.__pick)]};
  window.showSaveFilePicker=async({suggestedName})=>(await folder()).getFileHandle(window.__saveAs||suggestedName,{create:true});
  window.showDirectoryPicker=async()=>(await folder()).getDirectoryHandle('YTNH files',{create:true});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));let count=0;
 async function test(name,fn){await fn();assert.deepEqual(errors,[]);console.log('PASS '+name);count++}
 const dialog=()=>page.locator('dialog.libraryDialog[open]');
 const answer=async(button,name)=>{await dialog().waitFor();const open=await dialog().elementHandle();if(name!==undefined)await dialog().locator('input').fill(name);await dialog().getByRole('button',{name:button,exact:true}).click();await open.waitForElementState('hidden');await page.waitForFunction(()=>!window.notesDesktop.sqlite.busy)};
 const opened=name=>page.waitForFunction(name=>storage.name===name&&!!db,name);
 const status=()=>page.evaluate(()=>$('storageStatus').textContent);
 const titles=()=>page.evaluate(()=>activeItems(db).map(i=>i.title).sort());
 const addNote=title=>page.evaluate(async title=>{const i=createItem(db,'Note');i.title=title;markDirty();render();return requestDatabaseSave({manual:true})},title);
 const save=async()=>{await page.evaluate(()=>$('saveFile').click());await page.waitForFunction(()=>!window.notesDesktop.sqlite.busy&&!/pending/.test(storage.handle?.syncLabel||''))};
 // Reads a file from the test's private file system and opens it as a library package.
 const readBack=async name=>{const b64=await page.evaluate(async name=>{const f=await (await (await navigator.storage.getDirectory()).getFileHandle(name)).getFile();const b=new Uint8Array(await f.arrayBuffer());let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)},name);const pkg=await Core.openPackage(new Uint8Array(Buffer.from(b64,'base64')));const m=pkg.repo.load();pkg.repo.close();return m};
 const toastText=()=>page.locator('#toast').textContent();
 const openFileCard=async label=>{await page.evaluate(()=>{const host=db.items.find(i=>i.title==='Budget notes');edit(host.id);setView('editor');selectSidebarTab('files')});const card=page.locator('#sidebar-files .fileCard').filter({has:page.locator('.fileLink',{hasText:label})});await card.locator('.fileLink').click({button:'right'});await page.locator('.planMenu').getByRole('menuitem',{name:'Open',exact:true}).click()};
 const copiesFolder=()=>page.evaluate(async()=>{const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('YTNH files',{create:true});const out={};for await(const [n,h] of d.entries())out[n]=await (await h.getFile()).text();return out});
 await page.goto(url);await page.locator('.welcomeEmpty').waitFor();

 if(engine==='chromium'){
  await test('New Library can be saved as a library file',async()=>{
   await page.locator('.welcomeEmpty [data-welcome="new"]').click();
   await answer('Save as File…','Work');
   await opened('Work.ytnh');
   assert.match(await status(),/^Saved · Work\.ytnh/);
   assert.equal((await readBack('Work.ytnh')).items.length,0);
  });
  await test('edits autosave in the browser and Save writes them to the file',async()=>{
   assert.equal(await addNote('Written in the browser'),true);
   assert.match(await status(),/library file pending/);
   await save();
   assert.match(await status(),/^Saved · /);
   assert.deepEqual((await readBack('Work.ytnh')).items.map(i=>i.title),['Written in the browser']);
  });
  await test('the file library reopens after a reload',async()=>{
   await page.reload();await opened('Work.ytnh');
   assert.deepEqual(await titles(),['Written in the browser']);
  });
  await test('a library file written by the desktop opens with its cold archive',async()=>{
   await page.evaluate(async b64=>{const b=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const h=await (await navigator.storage.getDirectory()).getFileHandle('Desktop library.ytnh',{create:true});const w=await h.createWritable();await w.write(b);await w.close();window.__pick='Desktop library.ytnh'},Buffer.from(desktopFile).toString('base64'));
   await page.evaluate(()=>$('openFile').click());
   await answer('Open File…');
   await opened('Desktop library.ytnh');
   assert.deepEqual(await titles(),model.items.filter(i=>!i.archived).map(i=>i.title).sort());
   await page.evaluate(()=>$('restoreColdArchive').click());
   await answer('Restore');
   await page.waitForFunction(()=>!db.archiveIndex.length);
   await save();
   const saved=await readBack('Desktop library.ytnh');
   assert.equal(saved.archiveIndex.length,0);assert(saved.items.length>model.items.length);
  });
  await test('a file changed elsewhere stops Save, and Keep Both keeps both sides',async()=>{
   // Another computer saves a change to the file.
   await page.evaluate(async()=>{
    const dir=await navigator.storage.getDirectory(),h=await dir.getFileHandle('Desktop library.ytnh'),pkg=await YTNHCore.openPackage(new Uint8Array(await (await h.getFile()).arrayBuffer()));
    const m=pkg.repo.load();m.items.find(i=>!i.archived&&!i.parentId).title='Changed on the other computer';
    await pkg.repo.save(m,pkg.repo.identity().head,'other-computer',pkg.repo.inventory());
    const out=await YTNHCore.writePackage(pkg.repo,pkg.objects);const w=await h.createWritable();await w.write(out.bytes);await w.close();pkg.repo.close();
   });
   await addNote('Written here meanwhile');
   await page.evaluate(()=>$('saveFile').click());
   await dialog().getByText('Library changed on another computer').waitFor();
   await answer('Keep Both');
   await page.waitForFunction(()=>/^Saved/.test(storage.handle.syncLabel));
   const titlesNow=await titles();
   assert(titlesNow.includes('Conflicting changes from another computer'));assert(titlesNow.includes('Changed on the other computer (other computer)'));assert(titlesNow.includes('Written here meanwhile'));
   const saved=await readBack('Desktop library.ytnh');
   assert(saved.items.some(i=>i.title==='Written here meanwhile'));assert(saved.items.some(i=>i.title==='Changed on the other computer (other computer)'));
  });
  await test('Save As writes a new library file and continues there',async()=>{
   await page.evaluate(()=>{window.__saveAs='Copy.ytnh'});
   await page.evaluate(()=>$('saveAsFile').click());
   await opened('Copy.ytnh');
   assert((await readBack('Copy.ytnh')).items.some(i=>i.title==='Written here meanwhile'));
  });
  await test('Back Up Library downloads a complete library file',async()=>{
   const [download]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>$('exportFile').click())]);
   assert.match(download.suggestedFilename(),/^Copy backup \d{4}-\d{2}-\d{2}\.ytnh$/);
   const p=path.join(dir,'backup.ytnh');await download.saveAs(p);
   const pkg=await Core.openPackage(new Uint8Array(fs.readFileSync(p)));assert(pkg.repo.load().items.some(i=>i.title==='Written here meanwhile'));pkg.repo.close();
  });
  await test('attached files open: text in a tab, others as one copy in the chosen folder, an edited copy goes back into the library',async()=>{
   await page.evaluate(async b64=>{const b=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const h=await (await navigator.storage.getDirectory()).getFileHandle('Files library.ytnh',{create:true});const w=await h.createWritable();await w.write(b);await w.close();window.__pick='Files library.ytnh'},Buffer.from(filesFile).toString('base64'));
   await page.evaluate(()=>$('openFile').click());await answer('Open File…');await opened('Files library.ytnh');
   // A text file opens in a new tab.
   const [tab]=await Promise.all([context.waitForEvent('page'),openFileCard('Plain')]);
   await tab.waitForFunction(()=>document.body?.innerText.includes('Plain notes'));await tab.close();
   // A spreadsheet: choose the folder once, give its path; the file is written there and its name copied.
   await openFileCard('Budget');
   await answer('Choose Folder…');await answer('Save','C:\\Users\\me\\Documents\\YTNH files');
   await page.waitForFunction(()=>/File name “Budget\.xlsx” copied/.test($('toast').textContent));
   assert.deepEqual(await copiesFolder(),{'Budget.xlsx':'spreadsheet v1'});
   assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'Budget.xlsx');
   // Opening it again reuses that copy: no second file.
   await page.evaluate(()=>$('toast').textContent='');await openFileCard('Budget');await page.waitForFunction(()=>/Budget\.xlsx” copied/.test($('toast').textContent));
   assert.deepEqual(Object.keys(await copiesFolder()),['Budget.xlsx']);
   // The copy is edited; opening it again offers to take the changes into the library.
   await page.evaluate(async()=>{const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('YTNH files');const w=await (await d.getFileHandle('Budget.xlsx')).createWritable();await w.write('spreadsheet v2, edited');await w.close()});
   await openFileCard('Budget');
   await dialog().getByText('“Budget.xlsx” was changed').waitFor();
   await answer('Update Library');
   await page.waitForFunction(()=>/Updated the attached file/.test($('toast').textContent));
   const edited=await page.evaluate(()=>Object.entries(db.fileAssets).find(([h,m])=>m.bytes===22)?.[0]);
   assert(edited&&await page.evaluate(h=>db.items.find(i=>i.title==='Budget notes').content.includes('attachments/'+h+'.xlsx'),edited));
   await save();
   const pkg=await page.evaluate(async()=>{const f=await (await (await navigator.storage.getDirectory()).getFileHandle('Files library.ytnh')).getFile();const p=await YTNHCore.openPackage(new Uint8Array(await f.arrayBuffer()));const r=[...p.objects.values()].map(b=>new TextDecoder().decode(b)).filter(t=>t.startsWith('spreadsheet'));p.repo.close();return r});
   assert.deepEqual(pkg,['spreadsheet v2, edited']);
   assert.deepEqual(Object.keys(await copiesFolder()),['Budget.xlsx']);
   // Undo brings back the earlier version.
   await page.evaluate(()=>undo());assert.equal(await page.evaluate(h=>db.items.find(i=>i.title==='Budget notes').content.includes(h),edited),false);await page.evaluate(()=>redo());
  });
  await test('Save As keeps attached files',async()=>{
   await page.evaluate(()=>{window.__saveAs='Files copy.ytnh'});
   await page.evaluate(()=>$('saveAsFile').click());await opened('Files copy.ytnh');
   const texts=await page.evaluate(async()=>{const f=await (await (await navigator.storage.getDirectory()).getFileHandle('Files copy.ytnh')).getFile();const p=await YTNHCore.openPackage(new Uint8Array(await f.arrayBuffer()));const r=[...p.objects.values()].map(b=>new TextDecoder().decode(b)).filter(t=>/^(spreadsheet|Plain)/.test(t)).sort();p.repo.close();return r});
   assert.deepEqual(texts,['Plain notes','spreadsheet v2, edited']);
  });
  await test('a linked file copies its name (Copy path is in its right-click menu)',async()=>{
   await page.evaluate(()=>openEditorLink('file:///C:/Users/me/Report.docx'));
   await page.waitForFunction(()=>/File name “Report\.docx” copied/.test($('toast').textContent));
   assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'Report.docx');
   assert.equal(await page.locator('#modalbg.open').count(),0);
  });
  await test('Forget removes a file library from the browser but not the file',async()=>{
   await page.evaluate(()=>$('forgetLibrary').click());
   await Promise.all([page.waitForEvent('load'),dialog().getByRole('button',{name:'Forget',exact:true}).click()]);
   await page.waitForFunction(()=>!window.notesDesktop.sqlite.busy);
   const names=await page.evaluate(async()=>(await recentFileRecords()).map(r=>r.name).sort());
   assert.deepEqual(names,['Copy.ytnh','Desktop library.ytnh','Files library.ytnh','Work.ytnh']);
   assert((await readBack('Files copy.ytnh')).items.length>0);
  });
 }else{
  await test('without file access, a library file is copied into the browser',async()=>{
   await page.locator('.welcomeEmpty [data-welcome="open"]').click();
   const [chooser]=await Promise.all([page.waitForEvent('filechooser'),dialog().getByRole('button',{name:'Open .ytnh File…'}).click()]);
   await chooser.setFiles(desktopPath);
   await answer('Copy Into Browser');
   await opened('Desktop library');
   assert.deepEqual(await titles(),model.items.filter(i=>!i.archived).map(i=>i.title).sort());
   await page.evaluate(()=>$('restoreColdArchive').click());
   await answer('Restore');
   await page.waitForFunction(()=>!db.archiveIndex.length);
  });
  await test('a library file copied into the browser keeps its attached files, which download when opened',async()=>{
   await page.evaluate(()=>$('openFile').click());
   const [chooser]=await Promise.all([page.waitForEvent('filechooser'),dialog().getByRole('button',{name:'Open .ytnh File…'}).click()]);
   await chooser.setFiles(filesPath);await answer('Copy Into Browser');await opened('Files library');
   const [download]=await Promise.all([page.waitForEvent('download'),openFileCard('Budget')]);
   assert.equal(download.suggestedFilename(),'Budget.xlsx');
   const p=path.join(dir,'Budget.xlsx');await download.saveAs(p);assert.equal(fs.readFileSync(p,'utf8'),'spreadsheet v1');
   const [download2]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>$('saveAsFile').click())]);
   const q=path.join(dir,'files-copy.ytnh');await download2.saveAs(q);
   const pkg=await Core.openPackage(new Uint8Array(fs.readFileSync(q)));assert.deepEqual([...pkg.objects.values()].map(b=>Buffer.from(b).toString()).filter(t=>/^(spreadsheet|Plain)/.test(t)).sort(),['Plain notes','spreadsheet v1']);pkg.repo.close();
  });
  await test('Save As downloads a library file there',async()=>{
   await addNote('Added in Safari');
   const [download]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>$('saveAsFile').click())]);
   const p=path.join(dir,'download.ytnh');await download.saveAs(p);
   const pkg=await Core.openPackage(new Uint8Array(fs.readFileSync(p)));assert(pkg.repo.load().items.some(i=>i.title==='Added in Safari'));pkg.repo.close();
  });
 }
 console.log(count+' web library file checks passed');await browser.close();server.close();fs.rmSync(dir,{recursive:true,force:true});
})().catch(e=>{console.error(e);process.exit(1)});
