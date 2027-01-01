// The browser version's .ytnh code (ytnh-core.js) against the desktop's Rust library crate, in both directions:
// Rust writes a library file, JavaScript opens, edits and saves it, Rust checks that file and saves on top, and
// JavaScript opens the result. Needs cargo; not part of the browser suite (run: node tests/ytnh-core-rust.cjs).
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),Core=require(path.join(root,'ytnh-core.js'));
(async()=>{
 await Core.init({initSqlJs:require(path.join(root,'vendor/sqljs/sql-wasm.js')),wasmBinary:fs.readFileSync(path.join(root,'vendor/sqljs/sql-wasm.wasm'))});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ytnh-compat-'));
 const cargo=phase=>execFileSync('cargo',['test','--quiet','--locked','--manifest-path',path.join(root,'crates/library/Cargo.toml'),'--test','browser_compat',phase,'--','--exact','--test-threads=1'],{env:{...process.env,YTNH_BROWSER_COMPAT:dir},stdio:['ignore','pipe','inherit']});
 let count=0;const pass=name=>{console.log('PASS '+name);count++};
 const core=fs.readFileSync(path.join(root,'ytnh-core.js'),'utf8');
 for(const sql of ['schema.sql','planner.sql'])assert(core.includes(JSON.stringify(fs.readFileSync(path.join(root,'crates/library/src',sql),'utf8').replace(/\r\n/g,'\n'))),sql+' changed: rebuild the copy in ytnh-core.js');
 pass('ytnh-core.js carries the current schema');
 cargo('browser_compat_1_desktop_writes');
 const desktop=await Core.openPackage(new Uint8Array(fs.readFileSync(path.join(dir,'desktop.ytnh'))));
 const model=desktop.repo.load();
 assert(Core.same(model,JSON.parse(fs.readFileSync(path.join(dir,'desktop.json'),'utf8'))));
 assert.equal(desktop.objects.size,2);
 pass('a desktop library file opens with its image and cold archive');
 await desktop.repo.check();
 pass('its revision checksum matches the one JavaScript computes');
 const base=desktop.repo.identity().head,files=desktop.repo.inventory();
 model.items[0].title='Browser edit ü';model.items[0].explicitTags=['browser','proje/bahçe'];
 model.settings.browserScale=1.25;
 // A picture and a file kept in the attachment folder: neither side needs their bytes.
 const away='e'.repeat(64),pic='f'.repeat(64);
 model.items[0].content+='\n[Plan](attachments/'+away+'.pdf)\n![Photo](assets/'+pic+'.png)';
 model.fileAssets={[away]:{extension:'pdf',bytes:12345,name:'Plan',file:'2026/Plan.pdf'}};model.imageAssets[pic]={extension:'png',bytes:99,name:'Photo',file:'Photo.png'};
 const moved=model.items[0];moved.parentId=null;moved.rootId='009';moved.order=1;
 model.planner={settings:{dayStart:480},sessions:{[Core.uuid()]:{item:model.items[1].id,date:'2026-12-21',start:540,duration:60}},rules:{},sources:{},meetings:{}};
 // Autosaves between two saves to the file become one revision; the desktop code must accept that.
 const title=model.items[1].title;let rev=base;for(const t of ['one','two',title]){model.items[1].title=t;model.items[0].order=t===title?1:2;rev=await desktop.repo.save(model,rev,'browser',files)}
 const before=desktop.repo.itemsChangedSince(base);desktop.repo.mergeHistory(base);await desktop.repo.check();
 assert.equal(desktop.repo.revisionInfo().generation,2);assert.equal(desktop.repo.revisionInfo().parent,base);assert.deepEqual(desktop.repo.itemsChangedSince(base),before);
 pass('autosaves that were in no file become one revision');
 const saved=await Core.writePackage(desktop.repo,desktop.objects);
 fs.writeFileSync(path.join(dir,'browser.ytnh'),saved.bytes);
 pass('JavaScript saves the edit as a new revision and a new library file');
 cargo('browser_compat_2_desktop_reads');
 const read=JSON.parse(fs.readFileSync(path.join(dir,'browser-as-read-by-desktop.json'),'utf8'));
 assert(Core.same(read,model));
 assert.equal(Object.keys((await Core.openPackage(saved.bytes)).manifest.objects).length,2,'files in the attachment folder are not in the library file');
 pass('the desktop code accepts the browser file and reads the same library');
 const after=await Core.openPackage(new Uint8Array(fs.readFileSync(path.join(dir,'desktop-after.ytnh'))));
 assert.equal(after.repo.load().items[1].title,'Desktop edit after the browser');
 assert.deepEqual(after.repo.itemsChangedSince(rev),[model.items[1].id]);
 assert.equal(after.repo.revisionInfo().generation,3);
 pass('the browser opens what the desktop saved on top and sees which items changed');
 console.log(count+' desktop/browser file checks passed');fs.rmSync(dir,{recursive:true,force:true});
})().catch(e=>{console.error(e);process.exit(1)});
