// The attachment folder (attachment-folder.js): files go to a folder instead of the library file, are read from
// there, found again when they move, and can be moved out of and back into a library. In Chromium the browser
// version runs with its private file system standing in for a real folder; both engines run the shared part with a
// folder kept in memory, as the desktop app provides one.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),http=require('node:http'),{execFileSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),Core=require(path.join(root,'ytnh-core.js')),engine=process.env.BROWSER_ENGINE||'chromium';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
(async()=>{
 const browser=await ({chromium,webkit}[engine]).launch({headless:true,...(process.env.BROWSER_PATH&&engine==='chromium'?{executablePath:process.env.BROWSER_PATH}:{})});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ytnh-attachments-')),errors=[];let server,count=0;
 const test=async(name,fn)=>{await fn();assert.deepEqual(errors,[]);console.log('PASS '+name);count++};
 const answerOn=page=>async button=>{const d=page.locator('dialog.libraryDialog[open]').last();await d.waitFor();await d.getByRole('button',{name:button,exact:true}).click()};
 try{
 // ---- The shared part, with a folder in memory ----
 {
  const page=await browser.newPage({viewport:{width:1300,height:950}});page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
  await page.goto(pathToFileURL(path.join(root,'app.html')).href);const ev=(f,a)=>page.evaluate(f,a),answer=answerOn(page),settle=()=>page.waitForTimeout(120);
  await ev(png=>{
   window.F=new Map();window.V=new Map();window.opened=[];window.chosen=null;window.backups=0;window.PNG=Uint8Array.from(atob(png),c=>c.charCodeAt(0));
   const hash=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');window.hashOf=hash;
   const vault=async(data,ext,name)=>{const b=AttachmentFolder.fromBase64(data),h=await hash(b);V.set(h,b);return {hash:h,extension:ext,bytes:b.length,name}};
   window.notesDesktop={sqlite:{imageEditing:true,importImage:(id,data)=>vault(data,'png'),importAttachment:(id,data,name)=>vault(data,name.split('.').pop(),name),backupCopy:async()=>{backups++;return 'x'},
    async readImage(id,h){return V.has(h)?{extension:'png',data:AttachmentFolder.toBase64(V.get(h))}:null},async openImage(){opened.push('library')},async openAttachment(){opened.push('library')},
    folder:{info:async()=>chosen,allow:async()=>true,choose:async()=>chosen={name:'Files',path:'/Users/me/Files',allowed:true},forget:async()=>{chosen=null},
     list:async()=>[...F].map(([name,b])=>({name,size:b.length})),read:async(k,n)=>F.get(n)||null,write:async(k,n,b)=>{if(F.has(n))throw Error('exists');F.set(n,b)},
     open:async(k,n,o)=>{if(!F.has(n))return false;opened.push((o.reveal?'show ':'')+n);return true},pick:async()=>window.picked,
     object:async(id,h)=>V.get(h)||null,store:async(id,b)=>{V.set(await hash(b),b)},archiveTexts:async()=>window.archives||[]}}};
   initManagedImageImports();autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.handle={id:'lib',sqlite:true,async queryPermission(){return 'granted'},async saveModel(){return {mode:'direct',name:'T.ytnh'}}};storage.name='T.ytnh';
   window.fresh=()=>{const n=createItem(db,'Note');n.title='N';n.content='Text';window.N=n.id;selected=n.id;render();edit(n.id);setView('editor')};fresh();
   window.md=()=>{syncModelFromRich();return itemById(db,N).content};window.caret=()=>{const e=$('richEditor'),r=document.createRange();e.focus();r.selectNodeContents(e);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);rememberRichSelection()};
  },PNG.toString('base64'));
  const attach=async(name,text)=>{await ev(()=>caret());const wait=page.waitForEvent('filechooser');await ev(()=>$('attachFile').click());await (await wait).setFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(text)});await settle()};
  const picture=async name=>{await ev(()=>caret());const wait=page.waitForEvent('filechooser');await ev(()=>$('insertImage').click());await (await wait).setFiles({name,mimeType:'image/png',buffer:PNG});await settle()};
  const files=()=>ev(()=>[...F.keys()].sort());
  await test('without a folder, files go into the library as before',async()=>{
   await attach('Old.txt','old');assert.deepEqual(await files(),[]);assert.equal(await ev(()=>Object.values(db.fileAssets)[0].file),undefined);assert.equal(await ev(()=>V.size),1);
  });
  await test('with a folder, new files and pictures are written there under readable names',async()=>{
   await ev(async()=>{await AttachmentFolder.refresh();chosen={name:'Files',path:'/Users/me/Files',allowed:true};await AttachmentFolder.refresh()});
   await attach('Teklif ü.pdf','v1');await picture('Foto.png');
   assert.deepEqual(await files(),['Foto.png','Teklif ü.pdf']);assert.equal(await ev(()=>V.size),1,'nothing new in the library');
   assert.match(await ev(()=>md()),/\[Teklif ü\.pdf\]\(attachments\/[a-f0-9]{64}\.pdf\)/);
   await page.locator('#richEditor [data-mdblock=image] img').waitFor();
   await attach('Teklif ü.pdf','another file');assert.deepEqual(await files(),['Foto.png','Teklif ü (2).pdf','Teklif ü.pdf']);
   await attach('Teklif ü.pdf','v1');assert.equal((await files()).length,3,'the same file is used again');
   await ev(()=>F.set('Projects/Here.txt',new TextEncoder().encode('here')));await attach('Here.txt','here');
   assert.equal((await files()).length,4,'a file already in a subfolder is not copied');assert.equal(await ev(()=>Object.values(db.fileAssets).some(a=>a.file==='Projects/Here.txt')),true);
  });
  await test('a file edited in the folder stays linked; attaching its first version again adds a file',async()=>{
   await ev(()=>F.set('Teklif ü.pdf',new TextEncoder().encode('v2')));await attach('Teklif ü.pdf','v1');
   const r=await ev(()=>Object.values(db.fileAssets).filter(a=>/^Teklif/.test(a.file)).map(a=>a.file).sort());assert.deepEqual(r,['Teklif ü (2).pdf','Teklif ü (3).pdf','Teklif ü.pdf']);
  });
  await test('files open from the folder, also after they moved; a lost one can be found',async()=>{
   const openIt=file=>ev(async file=>{const [h,m]=Object.entries(db.fileAssets).find(([,m])=>m.file===file);openAttachment(h,m.name)},file);
   await openIt('Teklif ü.pdf');await settle();assert.deepEqual(await ev(()=>opened),['Teklif ü.pdf']);
   await ev(()=>{F.set('2026/Teklif ü (2).pdf',F.get('Teklif ü (2).pdf'));F.delete('Teklif ü (2).pdf')});await openIt('Teklif ü (2).pdf');await settle();assert.equal(await ev(()=>opened.at(-1)),'2026/Teklif ü (2).pdf');
   await ev(()=>{F.set('Renamed.pdf',F.get('Teklif ü (3).pdf'));F.delete('Teklif ü (3).pdf')});await openIt('Teklif ü (3).pdf');await settle();assert.equal(await ev(()=>opened.at(-1)),'Renamed.pdf','unchanged but renamed');
   await ev(()=>{F.delete('Teklif ü.pdf');window.picked={name:'New.pdf',bytes:new TextEncoder().encode('v3')}});await openIt('Teklif ü.pdf');await answer('Find File…');await settle();
   assert.equal(await ev(()=>F.has('New.pdf')&&Object.values(db.fileAssets).some(a=>a.file==='New.pdf')),true);
  });
  await test('a missing picture says so in the note and can be found there',async()=>{
   await ev(()=>{F.delete('Foto.png');reloadManagedImages()});const ask=page.locator('#richEditor .imageAsk');await ask.waitFor();assert.match(await ask.textContent(),/“Foto\.png” isn’t in the attachment folder/);
   const before=await ev(()=>md());await ev(()=>window.picked={name:'Foto yeni.png',bytes:PNG});await ask.click();await answer('Find File…');await page.locator('#richEditor [data-mdblock=image] img').waitFor();assert.equal(await ev(()=>md()),before,'the note is unchanged');
  });
  await test('the window moves the library’s files out after a backup, and Undo still finds them',async()=>{
   await ev(()=>{$('richEditor').blur();AttachmentFolder.show()});const d=page.locator('.attachmentFolderDialog');await d.getByRole('button',{name:'Move to Folder…'}).click();await answer('Back Up and Move');
   await page.waitForFunction(()=>/1 file moved/.test(document.querySelector('.afStatus')?.textContent));
   assert.equal(await ev(()=>backups),1);assert.equal(await ev(()=>F.has('Old.txt')&&Object.values(db.fileAssets).every(a=>a.file)),true);
   assert.match(await d.textContent(),/In the library fileNo files/);if(process.env.SHOT)await page.screenshot({path:process.env.SHOT});
   await d.getByRole('button',{name:'Close'}).click();
   await ev(()=>undo());assert.equal(await ev(()=>Object.values(db.fileAssets).filter(a=>!a.file).length),1);await ev(()=>redo());assert.equal(await ev(()=>Object.values(db.fileAssets).filter(a=>!a.file).length),0);
  });
  await test('a damaged or missing file is left in the library; a failed backup changes nothing',async()=>{
   await ev(async()=>{const bad=await hashOf(new TextEncoder().encode('gone'));db.fileAssets[bad]={extension:'txt',bytes:4,name:'Gone.txt'};edit(N);itemById(db,N).content+='\n[Gone](attachments/'+bad+'.txt)';edit(N)});
   assert.equal(await ev(async()=>{const old=notesDesktop.sqlite.backupCopy;notesDesktop.sqlite.backupCopy=async()=>null;try{await AttachmentFolder.moveOut();return 'moved'}catch(e){return e.name}finally{notesDesktop.sqlite.backupCopy=old}}),'AbortError');
   const r=await ev(async()=>{const r=await AttachmentFolder.moveOut();return [r.moved,r.skipped.map(a=>a.meta.name)]});assert.deepEqual(r,[0,['Gone.txt']]);
   assert.equal(await ev(()=>Object.values(db.fileAssets).find(a=>a.name==='Gone.txt').file),undefined);
   await ev(()=>{itemById(db,N).content=itemById(db,N).content.replace(/\n\[Gone\].*/,'');edit(N)});
  });
  await test('files come back into the library with their edits, and the folder is let go',async()=>{
   await ev(()=>V.clear());const r=await ev(async()=>{const r=await AttachmentFolder.moveIn();return [r.moved,r.skipped.length,chosen]});assert.equal(r[1],0);assert.equal(r[2],null);assert.ok(r[0]>=6);
   assert.equal(await ev(()=>[...Object.values(db.fileAssets),...Object.values(db.imageAssets)].some(a=>a.file)),false);
   const refs=await ev(()=>[...md().matchAll(/(assets|attachments)\/([a-f0-9]{64})/g)].map(m=>[!!(m[1]==='assets'?db.imageAssets:db.fileAssets)[m[2]],V.has(m[2])]));assert.ok(refs.length>=6&&refs.every(r=>r[0]&&r[1]),'every link has its record and its file');
   assert.ok((await files()).length>=6,'the folder keeps its files');
  });
  await test('a library from elsewhere asks for its folder',async()=>{
   await ev(()=>{const m=createEmptyDatabase(),n=createItem(m,'Note'),h='a'.repeat(64);n.title='P';n.content='![Pic](assets/'+h+'.png)';m.imageAssets={[h]:{extension:'png',bytes:PNG.length,name:'Pic',file:'Foto yeni.png'}};window.N=n.id;installDatabase(m);selected=N;render();edit(N);setView('editor')});
   await page.waitForFunction(()=>/attachment folder/.test($('toast').textContent));
   const ask=page.locator('#richEditor .imageAsk');await ask.waitFor();assert.match(await ask.textContent(),/Choose the attachment folder/);await ask.click();await answer('Choose Folder…');await page.locator('#richEditor [data-mdblock=image] img').waitFor();
  });
  await page.close();
 }
 // ---- The browser version, with real library files ----
 await Core.init({initSqlJs:require(path.join(root,'vendor/sqljs/sql-wasm.js')),wasmBinary:fs.readFileSync(path.join(root,'vendor/sqljs/sql-wasm.wasm'))});
 const file=path.join(dir,'ytnh-web.html');execFileSync(process.execPath,[path.join(root,'scripts/build-web.cjs'),file],{stdio:'pipe'});const html=fs.readFileSync(file);
 server=http.createServer((req,res)=>{if(req.url==='/ytnh.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(html)}else{res.writeHead(404);res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/ytnh.html`;
 const big=Buffer.alloc(300000,7),hb=await Core.digest(big),hp=await Core.digest(PNG),arch=JSON.parse(fs.readFileSync(path.join(root,'crates/library/tests/fixtures/cold-archive.json')));
 const old=Buffer.from('in the archive'),ho=await Core.digest(old);arch.items[0].content='[Old](attachments/'+ho+'.txt)';const archive=Buffer.from(JSON.stringify(arch)),ha=await Core.digest(archive);
 const model=JSON.parse(fs.readFileSync(path.join(root,'crates/library/tests/fixtures/library.json'))),host=model.items.find(i=>!i.archived&&i.type==='Note')||model.items[0];
 host.title='Host';host.content='[Report](attachments/'+hb+'.docx)\n![Pic](assets/'+hp+'.png)';model.imageAssets={[hp]:{extension:'png',bytes:PNG.length,name:'Pic.png'}};
 model.fileAssets={[hb]:{extension:'docx',bytes:big.length,name:'Report.docx'},[ho]:{extension:'txt',bytes:old.length,name:'Old.txt'}};
 const repo=Core.Repository.create();await repo.save(model,null,'desktop',{'archive-id-1':[ha,archive.length]});
 const packed=(await Core.writePackage(repo,new Map([[ha,new Uint8Array(archive)],[hb,new Uint8Array(big)],[hp,new Uint8Array(PNG)],[ho,new Uint8Array(old)]]))).bytes;repo.close();
 const libraryPath=path.join(dir,'Lib.ytnh');fs.writeFileSync(libraryPath,packed);
 const context=await browser.newContext({viewport:{width:1300,height:950},acceptDownloads:true});
 if(engine==='chromium')await context.addInitScript(()=>{
  const top=()=>navigator.storage.getDirectory();
  window.showOpenFilePicker=async()=>[await (await top()).getFileHandle(window.__pick)];
  window.showDirectoryPicker=async()=>(await top()).getDirectoryHandle('Ekler',{create:true});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);const ev=(f,a)=>page.evaluate(f,a),answer=answerOn(page);
 await page.goto(url);await page.locator('.welcomeEmpty').waitFor();
 if(engine==='chromium'){
  await ev(async b64=>{const h=await (await navigator.storage.getDirectory()).getFileHandle('Lib.ytnh',{create:true}),w=await h.createWritable();await w.write(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)));await w.close();window.__pick='Lib.ytnh'},Buffer.from(packed).toString('base64'));
  const readLib=async()=>{const b=Buffer.from(await ev(async()=>{const f=await (await (await navigator.storage.getDirectory()).getFileHandle('Lib.ytnh')).getFile(),b=new Uint8Array(await f.arrayBuffer());return AttachmentFolder.toBase64(b)}),'base64');const p=await Core.openPackage(new Uint8Array(b)),m=p.repo.load();p.repo.close();return {size:b.length,objects:Object.keys(p.manifest.objects),model:m}};
  const folder=()=>ev(async()=>{const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('Ekler',{create:true}),out=[];for await(const [n,h] of d.entries())out.push([n,(await h.getFile()).size]);return out.sort()});
  const openHost=()=>ev(()=>{const i=db.items.find(i=>i.title==='Host');selected=i.id;render();edit(i.id);setView('editor')});
  const saved=()=>page.waitForFunction(()=>!dirty&&!window.notesDesktop.sqlite.busy&&!/pending/.test(storage.handle?.syncLabel||''));
  await test('browser: pictures in the library show; files can be added once a folder is chosen',async()=>{
   await page.locator('.welcomeEmpty [data-welcome="open"]').click();await answer('Open File…');await page.waitForFunction(()=>storage.name==='Lib.ytnh'&&!!db);
   await openHost();await page.locator('#richEditor [data-mdblock=image] img').waitFor();assert.equal(await ev(()=>AttachmentFolder.on()),false);
  });
  await test('browser: the library’s files move to the folder, also those only an archive uses, and the file shrinks',async()=>{
   await ev(()=>$('attachmentFolder').click());const d=page.locator('.attachmentFolderDialog');await d.getByRole('button',{name:'Choose Folder…'}).click();
   const path=page.getByLabel('Path');await path.fill('/Users/me/Ekler/');await answer('Save');
   const down=page.waitForEvent('download');await d.getByRole('button',{name:'Move to Folder…'}).click();await answer('Back Up and Move');
   const backup=await Core.openPackage(new Uint8Array(fs.readFileSync(await (await down).path())));assert.equal(backup.objects.size,4,'the backup is complete');backup.repo.close();
   await page.waitForFunction(()=>/3 files moved/.test(document.querySelector('.afStatus')?.textContent));assert.match(await d.textContent(),/\/Users\/me\/Ekler/);
   assert.deepEqual(await folder(),[['Old.txt',old.length],['Pic.png',PNG.length],['Report.docx',big.length]]);await d.getByRole('button',{name:'Close'}).click();await saved();
   const lib=await readLib();assert.ok(lib.size<packed.length-290000);assert.deepEqual(lib.objects,[ha],'only the archive is left in the library file');
   assert.equal(lib.model.fileAssets[hb].file,'Report.docx');assert.equal(lib.model.items.find(i=>i.title==='Host').content,host.content,'the note’s text is unchanged');
  });
  await test('browser: after a reload everything comes from the folder, and new pictures go there',async()=>{
   await page.reload();await page.waitForFunction(()=>storage.name==='Lib.ytnh'&&!!db&&AttachmentFolder.on());await openHost();await page.locator('#richEditor [data-mdblock=image] img').waitFor();
   await ev(()=>{const e=$('richEditor'),r=document.createRange();e.focus();r.selectNodeContents(e.firstElementChild);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r)});
   await ev(()=>{const d=new DataTransfer();d.items.add(new File([new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>')],'Plan.svg',{type:'image/svg+xml'}));$('richEditor').dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))});
   await page.waitForFunction(()=>document.querySelectorAll('#richEditor [data-mdblock=image] img').length===2);assert.ok((await folder()).some(([n])=>n==='Plan.svg'));
   await ev(()=>requestDatabaseSave({manual:true}));await ev(()=>$('saveFile').click());await saved();const lib=await readLib();assert.deepEqual(lib.objects,[ha]);
  });
  await test('browser: a Word file is pointed to in the folder, a picture opens in a tab',async()=>{
   await page.locator('#richEditor .attachmentRef').first().dblclick();await page.waitForFunction(()=>/Report\.docx/.test($('toast').textContent)&&/Ekler/.test($('toast').textContent));
   const popup=context.waitForEvent('page');await page.locator('#richEditor [data-mdblock=image] img').last().dblclick();await (await popup).close();
  });
  await test('browser: a folder that needs permission again is asked for in the note',async()=>{
   await ev(async()=>{const p=FileSystemDirectoryHandle.prototype;window.__ok=false;p.queryPermission=async()=>window.__ok?'granted':'prompt';p.requestPermission=async()=>{window.__ok=true;return 'granted'};await AttachmentFolder.refresh();reloadManagedImages()});
   const ask=page.locator('#richEditor .imageAsk');await ask.first().waitFor();assert.match(await ask.first().textContent(),/allow the folder “Ekler”/);await ask.first().click();await page.waitForFunction(()=>document.querySelectorAll('#richEditor [data-mdblock=image] img').length===2);
  });
 }else{
  await test('browser without folder access: files stay in the library and the menu says why',async()=>{
   await page.evaluate(()=>{const m=createEmptyDatabase();installDatabase(m);storage.handle={sqlite:true,web:true,id:'x'};$('attachmentFolder').click()});
   await page.waitForFunction(()=>/Chrome, Edge/.test($('toast').textContent));
  });
 }
 console.log(count+' attachment folder checks passed');
 }finally{await browser.close();server?.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exit(1)});
