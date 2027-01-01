// Faults found in the January 2027 check of the browser version and the library format: numbers and broken characters,
// a library saved by a newer YTNH, a save that fails and is tried again, a file opened again with unsaved edits, and a
// file that is gone.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),http=require('node:http'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),Core=require(path.join(root,'ytnh-core.js'));
(async()=>{
 await Core.init({initSqlJs:require(path.join(root,'vendor/sqljs/sql-wasm.js')),wasmBinary:fs.readFileSync(path.join(root,'vendor/sqljs/sql-wasm.wasm'))});
 // Numbers as the desktop writes them, or the checksum wouldn't match.
 for(const [n,t] of [[1e21,'1e+21'],[1e16,'10000000000000000'],[1.5e16,'15000000000000000'],[0.00001,'0.00001'],[0.000001,'1e-6'],[1.25,'1.25'],[-0.5,'-0.5'],[1.5e-7,'1.5e-7']])assert.equal(Core.canonical(n),t,String(n));
 const model=JSON.parse(fs.readFileSync(path.join(root,'crates/library/tests/fixtures/library.json')));model.archiveIndex=[];
 const repo=Core.Repository.create();await repo.save(model,null,'desktop',{});const bytes=(await Core.writePackage(repo,new Map())).bytes;repo.close();
 await assert.rejects(Core.openPackage(bytes.slice(0,Math.floor(bytes.length/2))),e=>/complete YTNH library/.test(e.message)&&!/Truncated portable/.test(e.message));
 console.log('PASS numbers as the desktop prints them; a cut-off file is named in plain words');
 if(process.env.BROWSER_ENGINE==='webkit')return; // the rest needs files picked through the File System Access API

 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ytnh-web-safety-')),file=path.join(dir,'ytnh-web.html');execFileSync(process.execPath,[path.join(root,'scripts/build-web.cjs'),file],{stdio:'pipe'});const html=fs.readFileSync(file);
 const server=http.createServer((req,res)=>{if(req.url==='/ytnh.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(html)}else{res.writeHead(404);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/ytnh.html`;
 const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
  const context=await browser.newContext({viewport:{width:1400,height:900},acceptDownloads:true}),errors=[];
  await context.addInitScript(()=>{const folder=()=>navigator.storage.getDirectory();window.showOpenFilePicker=async()=>[await (await folder()).getFileHandle(window.__pick)];window.showSaveFilePicker=async({suggestedName})=>(await folder()).getFileHandle(window.__saveAs||suggestedName,{create:true})});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(9000);
  const ev=(f,a)=>page.evaluate(f,a),dialog=()=>page.locator('dialog.libraryDialog[open]');
  const answer=async name=>{await dialog().waitFor();const open=await dialog().elementHandle();await dialog().getByRole('button',{name,exact:true}).click();await open.waitForElementState('hidden');await page.waitForFunction(()=>!window.notesDesktop.sqlite.busy||document.querySelector('dialog.libraryDialog[open]'))};
  const opened=()=>page.waitForFunction(()=>storage.name==='Work.ytnh'&&!!db&&!window.notesDesktop.sqlite.busy);
  const titles=()=>ev(()=>activeItems(db).map(i=>i.title));
  const add=title=>ev(async title=>{const i=createItem(db,'Note');i.title=title;markDirty();render();return requestDatabaseSave({manual:true})},title);
  const save=async()=>{await ev(()=>$('saveFile').click());await page.waitForFunction(()=>!window.notesDesktop.sqlite.busy&&!/pending/.test(storage.handle?.syncLabel||''))};
  const openWork=async()=>{await ev(()=>{window.__pick='Work.ytnh';$('openFile').click()});await dialog().waitFor();await dialog().getByRole('button',{name:'Open File…',exact:true}).click()};
  await page.goto(url);await page.locator('.welcomeEmpty').waitFor();
  await ev(async b64=>{const b=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),h=await (await navigator.storage.getDirectory()).getFileHandle('Work.ytnh',{create:true}),w=await h.createWritable();await w.write(b);await w.close()},Buffer.from(bytes).toString('base64'));
  await openWork();await opened();

  // A write the browser refuses (full storage) is tried again with the next save, not taken as saved.
  await ev(()=>{const put=IDBObjectStore.prototype.put;window.__refuse=true;IDBObjectStore.prototype.put=function(...a){if(window.__refuse&&this.name==='working')throw new DOMException('full','QuotaExceededError');return put.apply(this,a)}});
  await add('Kept after a full disk').catch(()=>{});await ev(()=>{window.__refuse=false});
  assert.match(await page.locator('#storageStatus').textContent(),/Save failed/);
  await page.locator('#saveNotice').getByRole('button',{name:'Retry',exact:true}).click();await page.waitForFunction(()=>!dirty&&$('saveNotice').hidden);await save();await page.reload();await opened();assert((await titles()).includes('Kept after a full disk'),'the refused write was saved the next time');
  // Broken characters (half an emoji) never stop saving.
  assert.equal(await add('half \ud83d here'),true);assert((await titles()).some(t=>t.startsWith('half \ufffd')));await save();
  console.log('PASS a refused write and broken characters');

  // The same file opened again while this browser has edits the file doesn't.
  // The file can't be written for now (another program holds it), so the edits stay in this browser.
  await context.addInitScript(()=>{const write=FileSystemFileHandle.prototype.createWritable;let held=false;window.__hold=on=>held=on;FileSystemFileHandle.prototype.createWritable=function(...a){if(held)throw new DOMException('held','NoModificationAllowedError');return write.apply(this,a)};window.__forgetLast=()=>window.notesDesktop.sqlite.remember(null)});await page.reload();await opened();
  // Started again without that library open (another one was used last), then its file is opened.
  const without=async()=>{await ev(()=>window.__hold(true));await add('Only here '+(++n));await ev(()=>window.__forgetLast());await page.reload();await page.locator('.welcomeEmpty').waitFor()};let n=0;
  await without();await openWork();await dialog().getByText('This browser has unsaved edits').waitFor();await answer('Cancel');
  await openWork();await dialog().getByText('This browser has unsaved edits').waitFor();await answer('Continue With My Edits');await opened();assert((await titles()).includes('Only here 1'));
  await without();await openWork();await dialog().getByText('This browser has unsaved edits').waitFor();await answer('Open the File’s Version');await opened();assert(!(await titles()).some(t=>/Only here/.test(t)&&t!=='Only here 1'));
  await ev(()=>$('restoreBackup').click());await dialog().waitFor();assert(await dialog().locator('input[type=radio],option,button').count()>1,'the edits are kept as an earlier version');await answer('Cancel');
  console.log('PASS a file opened again keeps the edits made here');

  // The file is gone: the copy kept in the browser opens, and says so.
  await add('Before it went');await ev(async()=>{await (await navigator.storage.getDirectory()).removeEntry('Work.ytnh')});await page.reload();await opened();
  assert((await titles()).includes('Before it went'));await page.waitForFunction(()=>/isn’t where it was/.test($('toast').textContent));
  assert.deepEqual(errors,[]);console.log('PASS a missing file opens from the copy in the browser');
 }finally{await browser.close();server.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exit(1)});
