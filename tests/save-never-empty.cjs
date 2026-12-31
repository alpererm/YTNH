// The browser version must be able to save a library whose notes point to pictures or files that are gone, must not
// leave an empty library file behind, and must write again over an empty one. Chromium only (it has file access).
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),http=require('node:http'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),Core=require(path.join(root,'ytnh-core.js'));
(async()=>{
 if(process.env.BROWSER_ENGINE==='webkit'){console.log('skipped: no file access');return}
 await Core.init({initSqlJs:require(path.join(root,'vendor/sqljs/sql-wasm.js')),wasmBinary:fs.readFileSync(path.join(root,'vendor/sqljs/sql-wasm.wasm'))});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ytnh-save-')),file=process.env.PAGE||path.join(dir,'w.html');if(!process.env.PAGE)execFileSync(process.execPath,[path.join(root,'scripts/build-web.cjs'),file],{stdio:'pipe'});const html=fs.readFileSync(file);
 const server=http.createServer((q,r)=>{r.writeHead(q.url==='/y.html'?200:404,{'content-type':'text/html; charset=utf-8'});r.end(q.url==='/y.html'?html:'')});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
  const context=await browser.newContext({acceptDownloads:true});await context.addInitScript(()=>{const top=()=>navigator.storage.getDirectory();window.showOpenFilePicker=async()=>[await (await top()).getFileHandle(window.__name)];window.showSaveFilePicker=async()=>(await top()).getFileHandle(window.__name,{create:true})});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);const ev=(f,a)=>page.evaluate(f,a);
  const answer=async b=>{const d=page.locator('dialog.libraryDialog[open]').last();await d.waitFor();await d.getByRole('button',{name:b,exact:true}).click()};
  const bytes=async n=>{const b=await ev(async n=>{try{const f=await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile();return [...new Uint8Array(await f.arrayBuffer())]}catch(e){return null}},n);return b&&new Uint8Array(b)};
  const idle=()=>page.waitForFunction(()=>!notesDesktop.sqlite.busy&&!dirty),read=async n=>{const p=await Core.openPackage(await bytes(n)),m=p.repo.load();p.repo.close();return m};
  await page.goto(`http://127.0.0.1:${server.address().port}/y.html`);await page.locator('.welcomeEmpty [data-welcome="new"]').click();
  await ev(()=>window.__name='Docs.ytnh');await answer('Save as File…');await page.waitForFunction(()=>storage.name==='Docs.ytnh'&&!!db);await idle();
  const lost='a'.repeat(64),foreign='b'.repeat(64);
  await ev(async([a,b])=>{const n=createItem(db,'Note');n.title='Words';n.content='Before\n![Pic](assets/'+a+'.png)\n[Doc](attachments/'+a+'.docx)\n![Other](assets/'+b+'.png)\nAfter';db.imageAssets={[a]:{extension:'png',bytes:5,name:'Pic.png'}};db.fileAssets={[a]:{extension:'docx',bytes:5,name:'Doc.docx'}};markDirty();await requestDatabaseSave({manual:true})},[lost,foreign]);
  // Save, with pictures and a file that are gone.
  await ev(()=>$('saveFile').click());await idle();await page.waitForFunction(()=>!/pending/.test(storage.handle.syncLabel));
  let m=await read('Docs.ytnh');assert.match(m.items[0].content,/^Before\n[\s\S]*After$/);assert.equal(m.fileAssets[lost].lost,true);assert.equal(m.imageAssets[foreign].lost,true);
  // Save As writes a complete file too.
  await ev(()=>{window.__name='Copy.ytnh';$('saveAsFile').click()});await page.waitForFunction(()=>storage.name==='Copy.ytnh');await idle();assert.equal((await read('Copy.ytnh')).items.length,1);
  // An empty library file is written again, with no conflict question.
  await ev(async()=>{const w=await (await (await navigator.storage.getDirectory()).getFileHandle('Copy.ytnh')).createWritable();await w.close();itemById(db,db.items[0].id).title='Again';markDirty();await requestDatabaseSave({manual:true});$('saveFile').click()});
  await page.waitForFunction(()=>!notesDesktop.sqlite.busy&&!/pending/.test(storage.handle.syncLabel));assert.equal((await read('Copy.ytnh')).items[0].title,'Again');
  // A write the browser refuses is said, leaves no empty file and keeps the library open.
  await ev(()=>{const p=FileSystemFileHandle.prototype;window.__cw=p.createWritable;p.createWritable=async()=>{throw new DOMException('Blocked','AbortError')};window.__name='Refused.ytnh';$('saveAsFile').click()});
  const d=page.locator('dialog.libraryDialog[open]');await d.waitFor();assert.match(await d.textContent(),/was not saved[\s\S]*Blocked[\s\S]*Nothing is lost/);await answer('OK');assert.equal(await bytes('Refused.ytnh'),null);assert.equal(await ev(()=>storage.name),'Copy.ytnh');
  await ev(()=>{FileSystemFileHandle.prototype.createWritable=window.__cw});
  // An item kept in two places whose first place is removed: its save, Save As and backup used to fail (“Missing item”).
  await ev(async()=>{const a=createItem(db,'Note'),b=createItem(db,'Note'),x=createItem(db,'Note',a.id);a.title='A';b.title='B';x.title='Shared';const kid=createItem(db,'Note',x.id);kid.title='Kid';markDirty();
   let g=new OutlineLocations(db);g.clone(g.primary(x),g.primary(b));g.commit();await requestDatabaseSave({manual:true});g=new OutlineLocations(db);g.remove(new Set(g.subtree(g.primary(x)).map(n=>n.id)),null);g.commit();if(!x.locationId)throw Error('the case is not set up');await requestDatabaseSave({manual:true})});
  assert.equal(await ev(()=>dirty),false,'autosaved');
  const shared=m=>{const by=t=>m.items.find(i=>i.title===t);assert.equal(by('Shared').parentId,by('B').id);assert.equal(by('Kid').parentId,by('Shared').id)};
  await ev(()=>$('saveFile').click());await page.waitForFunction(()=>!notesDesktop.sqlite.busy&&!/pending/.test(storage.handle.syncLabel));shared(await read('Copy.ytnh'));
  await ev(()=>{window.__name='Linked.ytnh';$('saveAsFile').click()});await page.waitForFunction(()=>storage.name==='Linked.ytnh');await idle();shared(await read('Linked.ytnh'));
  let dl=page.waitForEvent('download');await ev(()=>{notesDesktop.sqlite.backupCopy()});{const k=await Core.openPackage(new Uint8Array(fs.readFileSync(await (await dl).path())));shared(k.repo.load());k.repo.close()}
  // Export as JSON is the way out when saving fails, so it works without a save.
  await ev(()=>{storage.handle.saveModel=async()=>{throw Error('broken')};itemById(db,db.items[0].id).title='Only here';markDirty()});
  dl=page.waitForEvent('download');await ev(()=>{notesDesktop.sqlite.exportModel(storage.handle,db)});assert.equal(JSON.parse(fs.readFileSync(await (await dl).path(),'utf8')).items[0].title,'Only here');
  assert.deepEqual(errors,[]);console.log('PASS saving never leaves an empty library');
 }finally{await browser.close();server.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exit(1)});
