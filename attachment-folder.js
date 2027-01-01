// Attachment folder: pictures and attached files kept as ordinary files in a folder the user chooses, instead of
// inside the library file. A file's record in the library (db.imageAssets, db.fileAssets) then has `file`, its path
// in that folder; notes keep their links (`attachments/<id>.<ext>`). The library file and its backups carry only
// the records that have no `file`. The file in the folder is the current one: editing it there changes what notes
// show, so its id is only a name, not a promise about its content. Which folder it is, is set on each computer.
const AttachmentFolder=(()=>{
 const api=()=>window.notesDesktop?.sqlite,disk=()=>api()?.folder,key=()=>String(db?.createdAt||'');
 const CATALOGS={image:'imageAssets',attachment:'fileAssets'},PREFIX={image:'assets/',attachment:'attachments/'};
 let info=null,lookedFor=new Set(),told=null;
 const cancelled=()=>new DOMException('Cancelled','AbortError');
 const report=error=>{if(error?.name!=='AbortError')toast(error?.message||String(error))};
 const plural=(n,word)=>n+' '+word+(n===1?'':'s');
 const sizeText=n=>n<1048576?Math.max(n?1:0,Math.round(n/1024))+' KB':(n/1048576).toFixed(1)+' MB';
 const sum=list=>list.reduce((n,a)=>n+(a.meta.bytes||0),0);
 function toBase64(bytes){let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+32768));return btoa(s)}
 function fromBase64(text){const s=atob(text),out=new Uint8Array(s.length);for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i);return out}
 async function digest(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('')}
 function imageType(b){
   const at=(i,s)=>[...s].every((c,n)=>b[i+n]===c.charCodeAt(0));
   if(b[0]===0x89&&at(1,'PNG'))return 'png';if(b[0]===0xff&&b[1]===0xd8&&b[2]===0xff)return 'jpg';if(at(0,'GIF8'))return 'gif';if(at(0,'RIFF')&&at(8,'WEBP'))return 'webp';
   if(at(4,'ftyp')&&/^(hei|hev|mif1|msf1|avif)/.test(String.fromCharCode(...b.subarray(8,12))))return 'heif';
   try{const root=new DOMParser().parseFromString(new TextDecoder('utf-8',{fatal:true}).decode(b),'image/svg+xml').documentElement;if(root.localName==='svg'&&root.namespaceURI==='http://www.w3.org/2000/svg')return 'svg'}catch{}
   return '';
 }
 const attachmentType=name=>{const m=/\.([^.]+)$/.exec(name),ext=(m?.[1]||'').toLowerCase();return /^[a-z0-9]{1,10}$/.test(ext)?ext:'bin'};
 const base=path=>path.split('/').pop(),same=(a,b)=>a.normalize('NFC').toLowerCase()===b.normalize('NFC').toLowerCase();
 function fileName(name,ext){
   let n=String(name||'').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g,'-').replace(/^[. ]+|[. ]+$/g,'');
   if(ext&&ext!=='bin'&&!n.toLowerCase().endsWith('.'+ext)&&!(ext==='jpg'&&/\.jpeg$/i.test(n))&&!(ext==='heif'&&/\.heic$/i.test(n)))n+=(n?'':'File')+'.'+ext;
   n=n||'File';const dot=n.lastIndexOf('.'),tail=dot>0?n.slice(dot):'';n=(tail?n.slice(0,dot):n).slice(0,120).trim()+tail;
   return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)?'_'+n:n;
 }
 const numbered=(name,n)=>{const dot=name.lastIndexOf('.');return dot>0?name.slice(0,dot)+' ('+n+')'+name.slice(dot):name+' ('+n+')'};

 const records=()=>Object.entries(CATALOGS).flatMap(([kind,c])=>Object.entries(db?.[c]||{}).map(([hash,meta])=>({kind,hash,meta})));
 const outside=()=>records().filter(a=>a.meta?.file);
 const on=()=>!!info;
 const uses=()=>on()||outside().some(a=>!a.meta.lost);
 async function refresh(){const k=key(),next=db&&disk()?await disk().info(k):null;if(k!==key())return info;info=next;lookedFor.clear();return info}
 function reload(){window.reloadManagedImages?.()}
 // A library was opened: find its folder on this computer.
 function opened(){
   info=null;lookedFor.clear();if(!disk())return;const model=db;
   refresh().then(()=>{if(db!==model)return;if(info)reload();
     if(!info&&told!==key()&&uses()){told=key();toast('The files of this library are in an attachment folder. Choose it on this computer with ☰ → Attachment Folder…',9000)}
   }).catch(report);
 }
 async function choose(){
   const next=await disk().choose(key());if(!next)return null;
   info=next;lookedFor.clear();reload();return info;
 }
 // The folder, chosen and allowed; asks for what is missing.
 async function ready(){
   if(!disk())throw Error('The files of this library are in an attachment folder. This browser can’t use folders: open the library in Chrome, Edge or the desktop app.');
   if(!info)await refresh();
   if(!info){
     if(!await appConfirm('Choose the attachment folder','The pictures and attached files of this library are in a folder. Choose that folder on this computer.','Choose Folder…')||!await choose())throw cancelled();
   }
   if(!info.allowed){
     if(!await disk().allow(key()))throw Error('YTNH needs your permission to use the folder “'+info.name+'”.');
     info={...info,allowed:true};reload();
   }
   return info;
 }
 // Puts bytes in the folder under a readable name; a file that is already there is used as it is.
 async function place(bytes,wanted,hash){
   const k=key(),names=(await disk().list(k,false)).map(f=>f.name);
   for(const name of names)if(same(base(name),wanted)){const there=await disk().read(k,name);if(there&&there.length===bytes.length&&await digest(there)===hash)return name}
   for(let n=1;n<1000;n++){
     const name=n===1?wanted:numbered(wanted,n),taken=names.find(x=>same(x,name));
     if(taken){if(n>1){const there=await disk().read(k,taken);if(there&&there.length===bytes.length&&await digest(there)===hash)return taken}continue}
     await disk().write(k,name,bytes);
     const check=await disk().read(k,name);if(!check||await digest(check)!==hash)throw Error('“'+name+'” could not be written to the attachment folder.');
     return name;
   }
   throw Error('Too many files named “'+wanted+'” in the attachment folder.');
 }
 async function add(kind,bytes,name){
   await ready();
   const extension=kind==='image'?imageType(bytes):attachmentType(name||'');if(!extension)throw Error('Unsupported image');
   const hash=await digest(bytes);let id=hash,old=db[CATALOGS[kind]]?.[hash];
   if(old&&old.extension!==extension)id=null;
   else if(old?.file){
     // The same file was added before. If it was edited since, this one is another file.
     const there=await disk().read(key(),old.file);
     if(there){if(await digest(there)===hash)return {hash,extension,bytes:bytes.length,name:old.name||name,file:old.file};id=null}
   }
   if(!id)id=await digest(new TextEncoder().encode(hash+uuid()));
   return {hash:id,extension,bytes:bytes.length,name,file:await place(bytes,fileName(name||(kind==='image'?'Picture':'Attachment'),extension),hash),...(id===hash?{}:{sha:hash})};
 }
 // Notes an added file in the library's records. `sha`: what it held when added, if its id doesn't say so.
 function record(kind,asset,name,model=db){
   const c=model[CATALOGS[kind]]??={},old=c[asset.hash];
   if(asset.file)c[asset.hash]={extension:asset.extension,bytes:asset.bytes,name:old?.name||name,file:asset.file,...(asset.sha?{sha:asset.sha}:{})};
   else if(!old||old.lost)c[asset.hash]={extension:asset.extension,bytes:asset.bytes,name:old?.name||name};
 }
 async function importImage(lib,data,large,name){return uses()?add('image',fromBase64(data),name):api().importImage(lib,data,large)}
 async function importAttachment(lib,data,name,large){return uses()?add('attachment',fromBase64(data),name):api().importAttachment(lib,data,name,large)}
 async function importReference(lib,src){
   if(!api().importReference)throw Error('The browser can’t fetch this picture. Save it to your computer and insert it from there.');
   if(uses())await ready();
   const asset=await api().importReference(lib,src);if(!asset||!uses())return asset;
   const bytes=await disk().object(lib,asset.hash,asset.bytes);if(!bytes)throw Error('The picture could not be read.');
   return {...await add('image',bytes,asset.name),name:asset.name};
 }

 // A file that isn't where its record says: moved into a subfolder, or renamed but unchanged.
 const namesakes=new Map();
 async function findMoved(hash,meta){
   if(lookedFor.has(hash))return null;lookedFor.add(hash);
   // Never a file that another record already uses: it is that one's, maybe with the same first version.
   const taken=outside().filter(a=>a.hash!==hash).map(a=>a.meta.file),files=(await disk().list(key(),true)).filter(f=>!taken.some(name=>same(name,f.name))),named=files.filter(f=>same(base(f.name),base(meta.file)));
   // Same name elsewhere: only if it also holds the same; otherwise it is offered when you look for the file.
   if(named.length===1)namesakes.set(hash,named[0].name);
   for(const f of [...named,...files])if(f.size===meta.bytes){const bytes=await disk().read(key(),f.name);if(bytes&&await digest(bytes)===(meta.sha||hash))return f.name}
   return null;
 }
 async function fetchFile(kind,hash){
   const k=key(),meta=db[CATALOGS[kind]]?.[hash];if(!meta?.file)return null;
   const bytes=await disk().read(k,meta.file);if(bytes)return bytes;
   const moved=await findMoved(hash,meta);if(!moved||k!==key())return null;
   const now=db[CATALOGS[kind]]?.[hash];if(!now)return null;const was=now.file;now.file=moved;markDirty();toast('“'+was+'” was found as “'+moved+'”');return disk().read(k,moved);
 }
 // For the pictures in a note: {extension,data}, or what to do first ({ask}).
 async function readImage(lib,hash,meta){
   if(!meta.file)return api().readImage(lib,hash,meta);
   if(!disk())return {ask:'unsupported'};if(!info)await refresh();if(!info)return {ask:meta.lost?'find':'choose'};if(!info.allowed)return {ask:'allow'};
   const bytes=await fetchFile('image',hash);if(!bytes)return {ask:'find'};
   return {extension:imageType(bytes)||meta.extension,data:toBase64(bytes)};
 }
 function askText(ask,meta){
   return meta.lost&&ask==='find'?'“'+meta.name+'” is missing from this library. Click to find it on this computer':ask==='unsupported'?'“'+meta.name+'” is in an attachment folder, which this browser can’t use':
     ask==='choose'?'Choose the attachment folder to see “'+meta.name+'”':ask==='allow'?'Click to allow the folder “'+info?.name+'” and see its pictures':
     '“'+base(meta.file)+'” isn’t in the attachment folder. Click to find it';
 }
 function answerAsk(ask,kind,hash){if(ask!=='unsupported')(ask==='find'?locate(kind,hash):ready()).catch(report)}
 // In the browser a new tab must open while the click still counts, so an allowed folder is used straight away.
 async function open(kind,lib,hash,meta,reveal=false){
   if(!meta.file)return kind==='image'?api().openImage(lib,hash,meta,reveal):api().openAttachment(lib,hash,meta,reveal);
   try{
     if(!info?.allowed)await ready();
     if(kind==='image'&&meta.extension==='svg'&&!reveal&&!api().web&&!await appConfirm('Open original SVG','Your default viewer may run scripts or load external resources in this SVG. Open the untouched original?','Open original'))return;
     const file=(db[CATALOGS[kind]]?.[hash]||meta).file;
     if(await disk().open(key(),file,{kind,meta,reveal}))return;
     const moved=await fetchFile(kind,hash);
     if(moved&&await disk().open(key(),db[CATALOGS[kind]][hash].file,{kind,meta,reveal}))return;
     await locate(kind,hash);
   }catch(error){if(error?.name!=='AbortError')throw error}
 }
 async function locate(kind,hash){
   const meta=db[CATALOGS[kind]]?.[hash];if(!meta?.file)return false;await ready();
   const namesake=namesakes.get(hash);
   const choice=await askFileChoice('“'+base(meta.file)+'” isn’t in the attachment folder','It may have been moved, renamed or deleted. Find the file on this computer, or choose another folder if all files moved.\n\nFolder: '+(info.path||info.name),[...(namesake?[['namesake','Use “'+namesake+'”']]:[]),['find','Find File…',true],['folder','Change Folder…']]);
   if(!choice)return false;
   if(choice==='folder')return !!await choose();
   const picked=choice==='namesake'?{inside:namesake}:await disk().pick(key());if(!picked)return false;
   const name=picked.inside||picked.name;
   if(kind==='attachment'&&attachmentType(name)!==meta.extension)throw Error('Choose a .'+meta.extension+' file.');
   if(kind==='image'){const bytes=picked.bytes||await disk().read(key(),picked.inside);if(!bytes||imageType(bytes)!==meta.extension)throw Error('Choose a .'+meta.extension+' picture.')}
   const file=picked.inside||await place(picked.bytes,fileName(picked.name,meta.extension),await digest(picked.bytes)),now=db[CATALOGS[kind]]?.[hash];
   if(!now)return false;checkpoint();now.file=file;delete now.lost;markDirty();reload();toast('Found “'+base(file)+'”');return true;
 }

 // ---- Moving files out of the library file and back -------------------------------------------------------------
 async function references(){
   const out=new Set(),scan=text=>{for(const m of String(text||'').matchAll(/(?:assets|attachments)\/([a-f0-9]{64})\./g))out.add(m[1])};
   for(const i of db.items)scan(i.content);for(const m of Object.values(db.planner?.meetings||{}))scan(m.content);
   for(const text of await disk().archiveTexts(storage.handle))scan(text);
   return out;
 }
 async function saveNow(){
   flushPendingInputs();if(typeof savePromise!=='undefined'&&savePromise)await savePromise;
   if(dirty&&(!await requestDatabaseSave({manual:true})||dirty))throw Error('The library could not be saved. Nothing was moved.');
 }
 async function overview(){
   const used=await references(),all=records().filter(a=>used.has(a.hash)),inside=all.filter(a=>!a.meta.file),out=all.filter(a=>a.meta.file);
   let files=null,missing=[],unused=[];
   if(info?.allowed){
     files=await disk().list(key(),true);const has=name=>files.some(f=>same(f.name,name));
     for(const a of out)if(!has(a.meta.file)&&!await fetchFile(a.kind,a.hash))missing.push(a);
     // Every record keeps its file off this list, also one that only an undo step still needs.
     const kept=outside().map(a=>a.meta.file);unused=files.filter(f=>!kept.some(name=>same(name,f.name))||!out.some(a=>same(a.meta.file,f.name))&&!undoNeeds(f.name));
   }
   return {inside,out,files,missing,unused};
 }
 function undoNeeds(name){const hashes=outside().filter(a=>same(a.meta.file,name)).map(a=>a.hash);return [...undoStack,...redoStack].some(s=>typeof s==='string'&&hashes.some(h=>s.includes('/'+h+'.')))}
 // Copies every file of the library file to the folder and checks each copy. Only when all are there does the
 // library stop carrying them.
 async function moveOut({backup=true,progress=()=>{}}={}){
   await ready();await saveNow();
   const model=db,lib=storage.handle.id,used=await references(),list=records().filter(a=>used.has(a.hash)&&!a.meta.file);
   if(!list.length)return {moved:0,bytes:0,skipped:[]};
   if(backup&&!await api().backupCopy())throw cancelled();
   const places=new Map(),skipped=[];let done=0;
   for(const a of list){
     progress(++done,list.length);
     if(!places.has(a.hash)){
       const bytes=await disk().object(lib,a.hash,a.meta.bytes);
       if(!bytes||await digest(bytes)!==a.hash){skipped.push(a);continue}
       places.set(a.hash,await place(bytes,fileName(a.meta.name||(a.kind==='image'?'Picture':'Attachment'),a.meta.extension),a.hash));
     }
   }
   if(db!==model||storage.handle?.id!==lib)throw Error('Another library was opened. This library was not changed.');
   flushPendingInputs();checkpoint();let moved=0,bytes=0;
   for(const a of list){const file=places.get(a.hash),meta=db[CATALOGS[a.kind]]?.[a.hash];if(file&&meta){meta.file=file;moved++;bytes+=meta.bytes||0}}
   markDirty();await saveNow();$('saveFile')?.click();reload();
   return {moved,bytes,skipped};
 }
 // Takes the files into the library file again. The files in the folder stay there.
 async function moveIn({progress=()=>{}}={}){
   await ready();await saveNow();
   const model=db,lib=storage.handle.id,used=await references(),list=outside().filter(a=>used.has(a.hash)),next=[],skipped=[];let done=0;
   const archived=[];for(const text of await disk().archiveTexts(storage.handle))archived.push(text);
   for(const a of list){
     progress(++done,list.length);const bytes=await fetchFile(a.kind,a.hash);
     if(!bytes||a.kind==='image'&&imageType(bytes)!==a.meta.extension){skipped.push(a);continue}
     const hash=await digest(bytes);
     // An edited file has another id; a note in a cold archive can't be changed to it.
     if(hash!==a.hash&&archived.some(t=>t.includes('/'+a.hash+'.'))){skipped.push(a);continue}
     await disk().store(lib,bytes,'x.'+a.meta.extension);next.push({...a,to:hash,size:bytes.length});
   }
   if(db!==model||storage.handle?.id!==lib)throw Error('Another library was opened. This library was not changed.');
   flushPendingInputs();checkpoint();const changed=new Set();
   for(const a of next){
     const c=db[CATALOGS[a.kind]],{file,sha,lost,...meta}=c[a.hash];void file;void sha;void lost;
     if(a.to===a.hash){c[a.hash]=meta;continue}
     delete c[a.hash];c[a.to]={...c[a.to],...meta,bytes:a.size};
     const from=PREFIX[a.kind]+a.hash+'.',to=PREFIX[a.kind]+a.to+'.',swap=text=>text.split(from).join(to);
     for(const item of db.items){
       if(!String(item.content||'').includes(from))continue;
       const entry=item.fileInfo?.[a.kind+':'+a.hash];if(entry)item.fileInfo[a.kind+':'+a.to]={...entry};
       if(editItemFileText(item,swap)){touch(db,item);changed.add(item)}
     }
     for(const m of Object.values(db.planner?.meetings||{}))if(typeof m.content==='string')m.content=swap(m.content);
   }
   for(const item of changed)finishFileChange(item);
   if(!skipped.length){
     // Records nothing refers to any more would keep asking for the folder.
     for(const a of outside())delete db[CATALOGS[a.kind]][a.hash];
     await disk().forget(key());info=null;
   }
   markDirty();await saveNow();$('saveFile')?.click();reload();
   return {moved:next.length,bytes:next.reduce((n,a)=>n+a.size,0),skipped};
 }

 // ---- The Attachment Folder window ------------------------------------------------------------------------------
 async function show(){
   if(!db||!storage.handle?.sqlite){toast('Open or create a library first.');return}
   if(!disk()){toast('This browser can’t use folders. Attachment folders work in Chrome, Edge and the desktop app.',7000);return}
   await refresh();
   const dialog=document.createElement('dialog');dialog.className='libraryDialog attachmentFolderDialog';dialog.setAttribute('aria-labelledby','attachmentFolderTitle');
   dialog.innerHTML='<h3 id="attachmentFolderTitle">Attachment Folder</h3><p>Pictures and attached files are kept as ordinary files in this folder instead of in the library file, which stays small. If you change a file there, your notes show the new version. YTNH’s backups don’t include the folder.</p><div class="afRows"></div><p class="afStatus" role="status"></p><div class="modalactions"><button type="button" class="primary">Close</button></div>';
   const rows=dialog.querySelector('.afRows'),status=dialog.querySelector('.afStatus');let working=false;
   const close=()=>{if(working)return;dialog.close();dialog.remove()};
   dialog.querySelector('.modalactions button').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close()});dialog.onkeydown=e=>e.stopPropagation();
   const run=async(task,message)=>{
     if(working)return;working=true;for(const b of dialog.querySelectorAll('button'))b.disabled=true;status.textContent=message||'';
     let text='';try{text=await task()||''}catch(error){if(error?.name!=='AbortError')text=error.message||String(error)}
     working=false;await draw().catch(error=>{text=text||error.message||String(error)});for(const b of dialog.querySelectorAll('.modalactions button'))b.disabled=false;status.textContent=text;
   };
   const row=(label,value,...buttons)=>{
     const r=document.createElement('div');r.className='afRow';const t=document.createElement('div'),l=document.createElement('strong'),v=document.createElement('span');l.textContent=label;v.textContent=value;t.append(l,v);r.append(t);
     for(const [caption,action] of buttons){const b=document.createElement('button');b.type='button';b.textContent=caption;b.onclick=action;r.append(b)}rows.append(r);return r;
   };
   const list=(entries)=>{const u=document.createElement('ul');u.className='afList';for(const [text,caption,action] of entries.slice(0,200)){const li=document.createElement('li'),s=document.createElement('span');s.textContent=text;li.append(s);if(caption){const b=document.createElement('button');b.type='button';b.textContent=caption;b.onclick=action;li.append(b)}u.append(li)}rows.append(u)};
   const skippedText=s=>s.length?' '+plural(s.length,'file')+' could not be moved: '+s.slice(0,5).map(a=>a.meta.name||base(a.meta.file||'')).join(', ')+(s.length>5?'…':'')+'.':'';
   const step=verb=>(n,of)=>{status.textContent=verb+' '+n+' of '+of+'…'};
   async function draw(){
     const o=await overview();rows.replaceChildren();
     row('Folder',info?(info.path||info.name):'None chosen on this computer',...(info&&!info.allowed?[['Allow Access',()=>run(async()=>{await ready()})]]:[]),
       [info?'Change…':'Choose Folder…',()=>run(async()=>{const had=info&&o.out.length;return await choose()&&had?'Files don’t move with this. If the old ones aren’t in the new folder, move them there yourself.':''})]);
     if(info?.allowed||o.out.length)row('In the folder',plural(o.out.length-o.missing.length,'file')+' used by notes');
     row('In the library file',o.inside.length?plural(o.inside.length,'file')+', '+sizeText(sum(o.inside)):'No files',...(info&&o.inside.length?[['Move to Folder…',()=>run(async()=>{
       if(!await appConfirm('Move '+plural(o.inside.length,'file')+' to the folder?','YTNH first saves a complete backup copy of the library, then copies the files to “'+info.name+'” and checks each one. Only then are they taken out of the library file.\n\nOlder versions of YTNH can’t open the library afterwards.','Back Up and Move'))return '';
       const r=await moveOut({progress:step('Moving')});return plural(r.moved,'file')+' moved ('+sizeText(r.bytes)+').'+skippedText(r.skipped);
     })]]:[]));
     if(o.missing.length){row('Not found',plural(o.missing.length,'file')+' missing from the folder');list(o.missing.map(a=>[a.meta.file,'Find…',()=>run(async()=>{await locate(a.kind,a.hash)})]))}
     if(o.unused.length){
       const r=row('Not used by any note',plural(o.unused.length,'file')+', '+sizeText(o.unused.reduce((n,f)=>n+f.size,0)),['Show List',()=>{r.querySelector('button').remove();list(o.unused.map(f=>[f.name,'Show',()=>disk().open(key(),f.name,{kind:'attachment',meta:{},reveal:true}).catch(report)]))}]);
     }
     if(o.out.length&&info)row('Back to the library file','Copy the files into it again',['Bring Files Back…',()=>run(async()=>{
       if(!await appConfirm('Bring '+plural(o.out.length,'file')+' back into the library file?','The library file grows by the size of these files. The files in the folder are not deleted.','Bring Back'))return '';
       const r=await moveIn({progress:step('Copying')});return plural(r.moved,'file')+' copied into the library file ('+sizeText(r.bytes)+').'+skippedText(r.skipped);
     })]);
   }
   document.body.append(dialog);dialog.showModal();
   await draw().catch(error=>{status.textContent=error.message||String(error)});
 }
 return {show,opened,refresh,on,uses,ready,record,importImage,importAttachment,importReference,readImage,askText,answerAsk,open,locate,overview,moveOut,moveIn,toBase64,fromBase64,imageType,fileName,get info(){return info}};
})();
