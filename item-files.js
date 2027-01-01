"use strict";
// #69: the Files tab in the editor's side panel. It lists the pictures in an item and the files on the
// computer it links to, with the date each was added and text fields you fill in (Notes, From and any
// columns added for the whole library). Declarations only; loaded before the main script.

// Pictures (managed images) and links to files on the computer, in the order they appear.
function itemFileEntries(content){
 const found=new Map();
 for(const line of String(content||'').split('\n')){
   const image=managedImageLine(line);
   if(image){const key='image:'+image.hash;if(!found.has(key))found.set(key,{key,kind:'image',hash:image.hash,ext:image.ext,text:image.caption||image.alt||'',label:db?.imageAssets?.[image.hash]?.name||image.caption||image.alt||'Picture'});continue}
   // Attachments and file links, in the order they appear on the line.
   const hits=[];
   for(const m of line.matchAll(/\[((?:\\.|[^\]\\])*)\]\(attachments\/([a-f0-9]{64})\.([a-z0-9]{1,10})\)/g))
     hits.push([m.index,{key:'attachment:'+m[2],kind:'attachment',hash:m[2],ext:m[3],text:m[1].replace(/\\(.)/g,'$1'),label:db?.fileAssets?.[m[2]]?.name||m[1].replace(/\\(.)/g,'$1')||'Attachment'}]);
   for(const m of line.matchAll(/(!?)\[((?:\\.|[^\]\\])*)\]\(<?(file:(?:\((?:(?!%29)[^()\s>])*\)|[^()\s>])+|file:[^)\s>]+)>?\)/gi))
     hits.push([m.index,{key:'file:'+m[3],kind:'file',href:m[3],text:m[2].replace(/\\(.)/g,'$1'),label:m[2].replace(/\\(.)/g,'$1')||fileNameFromURL(m[3])}]);
   for(const m of line.matchAll(/(?<![(\[<])\bfile:\/\/(?:\([^()\s\]>]*\)|[^\s)\]>])+/gi))
     hits.push([m.index,{key:'file:'+m[0],kind:'file',href:m[0],label:fileNameFromURL(m[0])}]);
   for(const [,entry] of hits.sort((a,b)=>a[0]-b[0]))if(!found.has(entry.key))found.set(entry.key,entry);
 }
 return [...found.values()];
}
// A linked file's own name in the Files list. Until you change one of them it is the link's text in the note.
function itemFiles(item,content=item.content){return itemFileEntries(content).map(e=>e.kind==='file'&&item.fileInfo?.[e.key]?.name?{...e,label:item.fileInfo[e.key].name}:e)}
function currentEditorText(item){
 if(item!==editorDocument()||!editorIsOpen())return item.content;
 try{return sourceMode()?$('content').value:editorHTMLToMarkdown()}catch{return item.content}
}
// Redraw after the model changes (for example the date a new file was added).
function filesChanged(){if(typeof sidebarState!=='undefined'&&sidebarState.tab==='files'&&editorIsOpen())renderFilesPanel($('sidebar-files'))}
function fileNameFromURL(href){try{return decodeURIComponent(new URL(href).pathname.split('/').filter(Boolean).pop()||href)}catch{return href}}

// Library-wide extra columns: [{id,name}], kept in the library's settings.
function fileColumns(){const list=db?.settings?.fileColumns;return Array.isArray(list)?list.filter(c=>c&&typeof c.id==='string'&&typeof c.name==='string'):[]}
function validateFileInfo(info){
 if(info===undefined)return;
 if(!info||typeof info!=='object'||Array.isArray(info))throw new Error('Invalid file details.');
 for(const value of Object.values(info)){
   if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid file details.');
   for(const [k,v] of Object.entries(value))if(k==='extra'?(!v||typeof v!=='object'||Array.isArray(v)||Object.values(v).some(x=>typeof x!=='string')):typeof v!=='string')throw new Error('Invalid file details.');
 }
}

// The date a file was added is recorded when it first appears in an item's text. Files that were already
// there before this existed have no date.
function recordAddedFiles(item,before,after){
 if(!item||before===after)return;
 // Only lines that changed can hold a new file, so look at those first; in a long note a keystroke changes one line.
 before=String(before||'');after=String(after||'');
 let head=0;const max=Math.min(before.length,after.length);while(head<max&&before[head]===after[head])head++;
 let tail=0;while(tail<max-head&&before[before.length-1-tail]===after[after.length-1-tail])tail++;
 const from=after.lastIndexOf('\n',head-1)+1,to=after.indexOf('\n',after.length-tail);
 const added=itemFileEntries(after.slice(from,to<0?after.length:to));if(!added.length)return;
 keepListedFileNames(item,before,added,from,tail);
 const old=new Set(itemFileEntries(before).map(e=>e.key)),stamp=now();
 for(const entry of added)if(!old.has(entry.key)){
   item.fileInfo??={};const info=item.fileInfo[entry.key]??={};if(!info.added)info.added=stamp;
 }
}

// Changing a link's text in the note leaves the file's name in the Files list as it was.
function keepListedFileNames(item,before,added,from,tail){
 const end=before.indexOf('\n',before.length-tail);let old=null;
 for(const e of added){
   if(e.kind!=='file'||item.fileInfo?.[e.key]?.name)continue;
   old??=new Map(itemFileEntries(before.slice(from,end<0?before.length:end)).map(x=>[x.key,x]));const was=old.get(e.key);
   if(!was||was.label===e.label)continue;
   ((item.fileInfo??={})[e.key]??={}).name=/^file:/i.test(was.label)?fileNameFromURL(e.href):was.label;
 }
}

// The Files pane: one card per picture or file, with its date and the library's fields under it.
// A card folds away with its chevron (remembered per item on this computer); empty fields and
// "+ Add field" show only on the card last clicked, to keep the pane compact.
const FILE_ICONS={
 image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 18 5-5 3 3 4-6 5 7"/>',
 attachment:'<path d="M16 6.5v9a4 4 0 0 1-8 0V5.5a2.5 2.5 0 0 1 5 0V15a1 1 0 0 1-2 0V7"/>',
 file:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'
};
const FILES_FOLD_KEY='ytnh-files-collapsed';
let filesPanelSignature='',filesCurrentKey=null;
function fileIcon(kind,cls){return '<svg class="'+cls+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+FILE_ICONS[kind]+'</svg>'}
function readFileFolds(){try{return JSON.parse(localStorage.getItem(FILES_FOLD_KEY)||'{}')||{}}catch{return {}}}
function fileCardFolded(id,key){return (readFileFolds()[id]||[]).includes(key)}
function setFileCardFolds(id,keys){const all=readFileFolds();if(keys.length)all[id]=keys;else delete all[id];try{localStorage.setItem(FILES_FOLD_KEY,JSON.stringify(all))}catch{}}
// The date shown for a file: one you set, otherwise the day it was attached or linked.
function fileDate(info){if(validDate(info?.date))return info.date;const t=Date.parse(info?.added||'');if(!Number.isFinite(t))return '';const d=new Date(t);return iso(d)}
function fieldValue(info,id){return info?.extra?.[id]||''}
// Notes and From were built-in fields before; any values move into ordinary library fields of those names.
function migrateLegacyFileFields(database){
 // A linked file with brackets in its name used to be listed under the part before ")": keep its fields.
 for(const i of database.items)if(i.fileInfo&&Object.keys(i.fileInfo).some(k=>k.startsWith('file:')&&k.includes('(')))
   for(const {key,kind} of itemFileEntries(i.content)){const old=kind==='file'&&key.split(')')[0];if(old&&old!==key&&i.fileInfo[old]&&!i.fileInfo[key]){i.fileInfo[key]=i.fileInfo[old];delete i.fileInfo[old]}}
 const legacy=[['notes','Notes'],['from','From']].filter(([key])=>database.items.some(i=>Object.values(i.fileInfo||{}).some(info=>typeof info[key]==='string'&&info[key])));
 const columns=Array.isArray(database.settings?.fileColumns)?database.settings.fileColumns:[];
 for(const [key,name] of legacy)if(!columns.some(c=>c.id===key))columns.push({id:key,name});
 let changed=legacy.length>0;
 for(const i of database.items)for(const info of Object.values(i.fileInfo||{}))for(const key of ['notes','from'])if(key in info){if(info[key]){info.extra??={};info.extra[key]??=info[key]}delete info[key];changed=true}
 if(changed){database.settings??={};database.settings.fileColumns=columns}
 return changed;
}
function renderFilesPanel(host,{force=false}={}){
 const item=editorDocument();if(!host||!item)return;
 // Follow the editor as you type (a new file link, a changed link text), not only what's saved.
 // Cards taken off the list with "Remove from Files list" stay in the note and come back with "Show hidden".
 const all=itemFiles(item,currentEditorText(item)),hidden=all.filter(e=>item.fileInfo?.[e.key]?.hidden),entries=all.filter(e=>!item.fileInfo?.[e.key]?.hidden),columns=fileColumns();
 const signature=JSON.stringify([host.id||'item-panel',selected,entries.map(e=>[e.key,e.label]),item.fileInfo||null,columns,filesCurrentKey,readFileFolds()[item.id]||[]]);
 if(!force&&signature===filesPanelSignature&&host.childElementCount)return;
 // Never redraw under a field that's being typed in.
 if(!force&&host.contains(document.activeElement)&&document.activeElement.matches('input'))return;
 filesPanelSignature=signature;host.replaceChildren();
 const showHidden=()=>{if(!hidden.length)return null;const b=document.createElement('button');b.type='button';b.className='filesShowHidden';b.textContent='Show '+hidden.length+' hidden';b.onclick=()=>unhideFiles(item,hidden.map(e=>e.key));return b};
 if(!entries.length){const empty=document.createElement('p');empty.className='sidebarEmpty';empty.textContent='Pictures and files linked or attached from your computer appear here.';host.append(empty);const b=showHidden();if(b)host.append(b);return}
 const bar=document.createElement('div');bar.className='filesBar';
 for(const [label,fold,path] of [['Expand all',false,'m7 6 5 5 5-5M7 13l5 5 5-5'],['Collapse all',true,'m7 11 5-5 5 5M7 18l5-5 5 5']]){
   const b=document.createElement('button');b.type='button';b.className='filesBarButton';b.setAttribute('aria-label',label);b.title=label;
   b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
   b.onclick=()=>{setFileCardFolds(item.id,fold?entries.map(e=>e.key):[]);renderFilesPanel(host,{force:true})};bar.append(b);
 }
 const list=document.createElement('div');list.className='fileCards';
 for(const entry of entries){
   const info=item.fileInfo?.[entry.key]||{},folded=fileCardFolded(item.id,entry.key),current=entry.key===filesCurrentKey;
   const card=document.createElement('div');card.className='fileCard'+(current?' current':'');card.dataset.fileKey=entry.key;
   const head=document.createElement('div');head.className='fileCardHead';
   const chevron=document.createElement('button');chevron.type='button';chevron.className='fileChevron';chevron.setAttribute('aria-expanded',String(!folded));
   chevron.setAttribute('aria-label',(folded?'Show':'Hide')+' details of '+entry.label);chevron.innerHTML=disclosureIcon(!folded);
   chevron.onclick=()=>{const keys=new Set(readFileFolds()[item.id]||[]);folded?keys.delete(entry.key):keys.add(entry.key);setFileCardFolds(item.id,[...keys]);renderFilesPanel(host,{force:true})};
   const name=document.createElement('button');name.type='button';name.className='fileLink';name.textContent=entry.label;
   name.title=entry.kind==='file'?(entry.href+' · Click: show in the note · Double-click: open'):(entry.kind==='attachment'?'Attached (kept in the library) · ':'')+'Click: show in the note · Double-click: open';
   let clickTimer=null;
   name.onclick=()=>{clearTimeout(clickTimer);clickTimer=setTimeout(()=>{revealFileInEditor(entry);filesCurrentKey=entry.key;renderFilesPanel(host,{force:true})},220)};
   name.ondblclick=e=>{e.preventDefault();clearTimeout(clickTimer);openItemFile(entry)};
   const kind=entry.kind==='image'?'image':entry.kind==='attachment'?'attachment':'file';
   head.innerHTML='';head.append(chevron);head.insertAdjacentHTML('beforeend',fileIcon(kind,'fileKindIcon'));head.append(name);card.append(head);
   if(!folded){
     const fields=document.createElement('div');fields.className='fileFields';
     // Date: YTNH's date field and its small calendar. Clearing it goes back to the day it was added.
     const dateRow=document.createElement('div');dateRow.className='fileFieldRow';
     const dateLabel=document.createElement('span');dateLabel.className='fileFieldLabel';dateLabel.textContent='Date';
     const input=document.createElement('input');input.type='date';input.className='field fileDateInput';input.min='1900-01-01';input.max='2150-12-31';input.value=fileDate(info);input.setAttribute('aria-label','Date of '+entry.label);
     input.onchange=()=>setFileDate(item,entry.key,input.value);
     const holder=document.createElement('span');holder.className='fileFieldValue';holder.append(input);dateRow.append(dateLabel,holder,document.createElement('span'));fields.append(dateRow);
     dayFirstField(input,{popup:true});const text=holder.querySelector('.dayFirstText');if(text&&!input.value)text.placeholder='Add date';
     for(const column of columns){
       const value=fieldValue(info,column.id);if(!value&&!current)continue;
       const row=document.createElement('div');row.className='fileFieldRow';
       const label=document.createElement('span');label.className='fileFieldLabel';label.textContent=column.name;label.title=column.name;
       // Wraps onto more lines, so the whole value is visible.
       const field=document.createElement('textarea');field.className='fileField';field.rows=1;field.value=value;field.placeholder='Add…';field.dataset.fieldId=column.id;field.setAttribute('aria-label',column.name+' for '+entry.label);
       field.oninput=()=>fitFileField(field);
       field.onchange=()=>setFileField(item,entry.key,'extra:'+column.id,field.value.replace(/\s*\n\s*/g,' ').trim());
       field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();field.blur()}else if(e.key==='Escape'){e.stopPropagation();field.value=value;fitFileField(field);field.blur()}};
       const valueCell=document.createElement('span');valueCell.className='fileFieldValue';valueCell.append(field);
       const remove=document.createElement('button');remove.type='button';remove.className='fieldRemove';remove.textContent='×';remove.setAttribute('aria-label','Remove the field '+column.name);remove.title='Remove this field from every item';
       remove.onclick=()=>removeFileColumn(column,host);
       row.append(label,valueCell,remove);fields.append(row);
     }
     if(current){
       const add=document.createElement('button');add.type='button';add.className='addFileField';add.textContent='+ Add field';
       add.onclick=()=>addFileColumn(host);fields.append(add);
     }
     card.append(fields);
   }
   card.addEventListener('focusin',()=>{if(filesCurrentKey!==entry.key){filesCurrentKey=entry.key;card.classList.add('current')}});
   // A click anywhere on a card selects it: its empty fields and "+ Add field" appear. A field that was clicked keeps focus.
   card.addEventListener('click',e=>{
     if(card.dataset.rendered==='current'||e.target.closest('.fileChevron,.fieldRemove,.addFileField,.fileLink'))return;
     const fieldId=e.target.closest('[data-field-id]')?.dataset.fieldId;
     filesCurrentKey=entry.key;renderFilesPanel(host,{force:true});
     if(fieldId){const again=host.querySelector('.fileCard[data-file-key="'+CSS.escape(entry.key)+'"] [data-field-id="'+CSS.escape(fieldId)+'"]');if(again){again.focus();again.setSelectionRange?.(again.value.length,again.value.length)}}
   });
   if(current)card.dataset.rendered='current';
   card.addEventListener('contextmenu',e=>{if(e.target.closest('input,textarea'))return;e.preventDefault();fileCardMenu(e,item,entry,name)});
   name.addEventListener('keydown',e=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();const r=name.getBoundingClientRect();fileCardMenu({clientX:r.x,clientY:r.bottom},item,entry,name)}});
   list.append(card);
 }
 {const b=showHidden();if(b)bar.prepend(b)}
 host.append(bar,list);
 for(const field of list.querySelectorAll('textarea.fileField'))fitFileField(field);
}
function fitFileField(field){field.style.height='auto';field.style.height=(field.scrollHeight+field.offsetHeight-field.clientHeight)+'px'}
function setFileDate(item,fileKey,value){
 const info=item.fileInfo?.[fileKey]||{},added=fileDate({added:info.added});
 const next=!value||value===added?undefined:value;
 if(next===info.date)return;
 checkpoint();item.fileInfo??={};const record=item.fileInfo[fileKey]??={};
 if(next)record.date=next;else delete record.date;
 if(!Object.keys(record).length)delete item.fileInfo[fileKey];
 if(!Object.keys(item.fileInfo).length)delete item.fileInfo;
 if(itemById(db,item.id))touch(db,item);else markDirty();
 filesPanelSignature='';refreshFilesPanel();
}
function setFileField(item,fileKey,key,value){
 const id=key.slice(6),current=item.fileInfo?.[fileKey]?.extra?.[id]||'';
 if(value===current)return;
 checkpoint();item.fileInfo??={};const info=item.fileInfo[fileKey]??={};
 info.extra??={};if(value)info.extra[id]=value;else delete info.extra[id];if(!Object.keys(info.extra).length)delete info.extra;
 if(!Object.keys(info).length)delete item.fileInfo[fileKey];
 if(!Object.keys(item.fileInfo).length)delete item.fileInfo;
 if(itemById(db,item.id))touch(db,item);else markDirty();
 filesPanelSignature='';
}
function addFileColumn(host){
 askFileText('Add a Field','Field name','',name=>{
   name=name.trim();if(!name)return;
   if(fileColumns().some(c=>c.name.toLowerCase()===name.toLowerCase())){toast('There is already a field called “'+name+'”.');return}
   checkpoint();db.settings.fileColumns=[...fileColumns(),{id:uuid(),name}];markDirty();renderFilesPanel(host,{force:true});
 },'This field is added to the Files pane of every item in this library, not only this one. Each item keeps its own value.');
}
async function removeFileColumn(column,host){
 const used=db.items.reduce((n,i)=>n+Object.values(i.fileInfo||{}).filter(info=>info.extra?.[column.id]).length,0);
 if(!await appConfirm('Remove the field “'+column.name+'”?','It is removed from every item in this library'+(used?', with the values typed in it (in '+used+' file'+(used===1?'':'s')+')':'')+'. Undo brings it back.','Remove Field'))return;
 checkpoint();db.settings.fileColumns=fileColumns().filter(c=>c.id!==column.id);
 for(const i of db.items){if(!i.fileInfo)continue;for(const [key,info] of Object.entries(i.fileInfo)){if(info.extra){delete info.extra[column.id];if(!Object.keys(info.extra).length)delete info.extra}if(!Object.keys(info).length)delete i.fileInfo[key]}if(!Object.keys(i.fileInfo).length)delete i.fileInfo}
 markDirty();renderFilesPanel(host,{force:true});
}
function askFileText(title,label,value,done,message=''){
 resetModalShell();$('modalTitle').textContent=title;$('modalText').textContent=message;
 const input=document.createElement('input');input.className='field';input.value=value;input.setAttribute('aria-label',label);input.placeholder=label;
 $('modalExtra').replaceChildren(input);$('modalOK').textContent=title.startsWith('Add')?'Add Field':'Rename';
 // Later, so the Enter that confirms can't also press a button in the next dialog.
 const ok=()=>{closeModalShell();const value=input.value;setTimeout(()=>done(value),0)};
 $('modalOK').onclick=ok;input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ok()}};
 $('modalCancel').onclick=closeModalShell;$('modalbg').classList.add('open');input.focus();input.select();
}
function refreshFilesPanel(){filesPanelSignature='';if(typeof sidebarState!=='undefined'&&sidebarState.tab==='files')renderFilesPanel($('sidebar-files'),{force:true});if(typeof itemPanelTab!=='undefined'&&itemPanelTab==='files'&&!editorIsOpen())itemPanelRepaint()}
// Single click: show it in the note (unfolding its section and flashing it).
function revealFileInEditor(entry){
 if(!editorIsOpen()){openSelectedInFullEditor(selected);requestAnimationFrame(()=>revealFileInEditor(entry));return}
 if(sourceMode()){toast('Switch from Source to Rich Text to show files in the note.');return}
 const root=$('richEditor');let target=null;
 if(entry.kind==='image')target=[...root.querySelectorAll('[data-mdblock=image]')].find(b=>managedImageLine(b.dataset.imageSource||'')?.hash===entry.hash);
 else if(entry.kind==='attachment')target=root.querySelector('.attachmentRef[data-attachment="'+entry.hash+'"]');
 else target=[...root.querySelectorAll('a[href]')].find(a=>a.getAttribute('href')===entry.href);
 if(!target){toast('Not found in the note.');return}
 const block=target.closest('[data-mdblock]')||target;revealEditorBlock(block);
 // Move the cursor to it before focusing: WebKit scrolls focus to the old cursor even with preventScroll,
 // which undid the jump on the first click when the editor had focus.
 if(entry.kind==='file'||entry.kind==='attachment'){const r=document.createRange();r.setStartAfter(target);r.collapse(true);const s=getSelection();s.removeAllRanges();s.addRange(r);root.focus({preventScroll:true});rememberRichSelection()}
 target.scrollIntoView({block:'center'});
 target.classList.remove('fileRevealFlash');void target.offsetWidth;target.classList.add('fileRevealFlash');setTimeout(()=>target.classList.remove('fileRevealFlash'),1400);
}
// Double click: open it in its default app.
function openItemFile(entry){
 if(entry.kind==='file'){openEditorLink(entry.href);return}
 if(entry.kind==='attachment'){openAttachment(entry.hash,entry.label);return}
 const api=window.notesDesktop?.sqlite,meta=db?.imageAssets?.[entry.hash];
 if(!api?.openImage||!meta||!storage.handle?.id){toast('Pictures open in their app in the desktop version.');return}
 AttachmentFolder.open('image',storage.handle.id,entry.hash,meta).catch(error=>toast(error.message));
}

// The selected item's Files tab (Mod+Alt+3 opens it from the keyboard).
function openItemFiles(){if(!selected)return;if(!editorIsOpen())edit(selected);selectSidebarTab('files')}

// Attached files open in their default app from a copy the desktop app writes for them.
// The name may be shown without its extension; the copy that opens always keeps the file's own type.
function attachmentFileName(name,meta){
 const base=String(name||meta?.name||'Attachment'),ext=meta?.extension;
 return ext&&!base.toLowerCase().endsWith('.'+ext.toLowerCase())?base+'.'+ext:base;
}
// The notes that hold an attached file now hold its edited version, stored under a new fingerprint. One Undo step.
function swapAttachment(oldHash,asset){
 const assets=db.fileAssets||{},old=assets[oldHash];if(!old)throw new Error('This attached file is no longer in the library.');
 flushPendingInputs();checkpoint();
 db.fileAssets={...assets,[asset.hash]:{...old,bytes:asset.bytes}};
 const pattern=new RegExp('attachments/'+oldHash+'\\.','g'),next='attachments/'+asset.hash+'.',changed=[];
 for(const item of db.items){
   if(!String(item.content||'').includes('attachments/'+oldHash))continue;
   const info=item.fileInfo?.['attachment:'+oldHash];if(info)item.fileInfo['attachment:'+asset.hash]={...info};
   if(editItemFileText(item,content=>content.replace(pattern,next))){touch(db,item);changed.push(item)}
 }
 for(const m of Object.values(db.planner?.meetings||{}))if(typeof m.content==='string')m.content=m.content.replace(pattern,next);
 markDirty();for(const item of changed)finishFileChange(item);
 return asset.hash;
}
function openAttachment(hash,name,reveal=false){
 const api=window.notesDesktop?.sqlite,meta=db?.fileAssets?.[hash];
 if(!api?.openAttachment||!meta||!storage.handle?.id){toast(reveal?'Files are shown in their folder in the desktop version.':'Attached files open in their app in the desktop version.');return}
 AttachmentFolder.open('attachment',storage.handle.id,hash,{...meta,name:attachmentFileName(name||meta.name,meta)},reveal).catch(error=>toast(error.message));
}
// Finder on a Mac, File Explorer on Windows: a linked file where it is; an attached file or picture as
// the copy the app keeps for opening it.
function revealFileLabel(){return /Mac/i.test(navigator.platform)?'Show in Finder':'Show in File Explorer'}
function revealItemFile(entry){
 if(entry.kind==='file'){
   if(!window.notesDesktop?.revealLink){toast('Files are shown in their folder in the desktop version.');return}
   if(!/^file:/i.test(entry.href)){toast('Only files on this computer can be shown in their folder.');return}
   window.notesDesktop.revealLink(entry.href).catch(error=>toast(error.message));return;
 }
 if(entry.kind==='attachment'){openAttachment(entry.hash,entry.label,true);return}
 const api=window.notesDesktop?.sqlite,meta=db?.imageAssets?.[entry.hash];
 if(!api?.openImage||!meta||!storage.handle?.id){toast('Files are shown in their folder in the desktop version.');return}
 AttachmentFolder.open('image',storage.handle.id,entry.hash,meta,true).catch(error=>toast(error.message));
}
// Opens the Files tab with this file's card selected and in view.
function showFileInPane(item,entry){
 if(item.fileInfo?.[entry.key]?.hidden==='true')unhideFiles(item,[entry.key]);
 filesCurrentKey=entry.key;selectSidebarTab('files');refreshFilesPanel();
 const card=$('sidebar-files')?.querySelector('.fileCard[data-file-key="'+CSS.escape(entry.key)+'"]');
 if(card){card.scrollIntoView({block:'nearest'});card.classList.remove('fileRevealFlash');void card.offsetWidth;card.classList.add('fileRevealFlash');setTimeout(()=>card.classList.remove('fileRevealFlash'),1400)}
}
// The same commands on a Files card and on the file's link, chip or picture in the note.
function fileEntryActions(item,entry,{inEditor=false,editLink=null}={}){
 const hidden=item.fileInfo?.[entry.key]?.hidden==='true';
 return [
   inEditor?['Show in Files pane',()=>showFileInPane(item,entry)]:['Show in note',()=>revealFileInEditor(entry)],
   ['Open',()=>openItemFile(entry)],[revealFileLabel(),()=>revealItemFile(entry)],'-',
   ...(editLink?[editLink]:[]),
   ['Rename…',()=>renameItemFile(item,entry,{inEditor})],
   hidden?['Show in Files list',()=>unhideFiles(item,[entry.key])]:['Remove from Files list',()=>hideItemFile(item,entry)],'-',
   [entry.kind==='file'?'Remove link…':'Delete…',()=>deleteItemFile(item,entry),{danger:true}]
 ];
}
// The Files entry for a link, attachment chip or picture in the editor, if it is one.
function editorFileEntry(target){
 const item=editorDocument();if(!item||!itemById(db,item.id))return null;
 const chip=target.closest('.attachmentRef'),image=chip?null:target.closest('[data-mdblock=image]'),link=chip||image?null:target.closest('a[href]');
 const key=chip?'attachment:'+chip.dataset.attachment:image?'image:'+managedImageLine(image.dataset.imageSource||'')?.hash:link?'file:'+link.getAttribute('href'):null;
 if(!key)return null;
 syncModelFromRich?.();
 const entry=itemFiles(item).find(e=>e.key===key);
 return entry?{item,entry}:null;
}
function openAttachmentChip(chip){openAttachment(chip.dataset.attachment,chip.querySelector('.refTitle')?.textContent)}

// Right-click on a file card: show it, open it, rename it, take it off the list, or delete it from the note.
function fileCardMenu(e,item,entry,returnFocus){
 DailyPlanner.popup(e.clientX,e.clientY,fileEntryActions(item,entry),returnFocus);
}
// A small dialog with a choice of buttons; resolves with the chosen key, or null for Cancel/Escape.
function askFileChoice(title,message,choices){
 return new Promise(resolve=>{
   const dialog=document.createElement('dialog');dialog.className='libraryDialog fileChoiceDialog';dialog.setAttribute('aria-labelledby','fileChoiceTitle');
   const heading=document.createElement('h3');heading.id='fileChoiceTitle';heading.textContent=title;
   const text=document.createElement('p');text.textContent=message;
   const actions=document.createElement('div');actions.className='modalactions';
   const finish=value=>{dialog.close();dialog.remove();resolve(value)};
   const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.onclick=()=>finish(null);actions.append(cancel);
   let first=null;for(const [key,label,primary] of choices){const b=document.createElement('button');b.type='button';b.textContent=label;if(primary)b.className='primary';b.onclick=()=>finish(key);actions.append(b);first??=b}
   dialog.addEventListener('cancel',event=>{event.preventDefault();finish(null)});
   dialog.append(heading,text,actions);document.body.append(dialog);dialog.showModal();(actions.querySelector('.primary')||first).focus();
 });
}
// Change the item's text: bring the editor's current text into the model first, and redraw it after.
function editItemFileText(item,change){
 if(editorIsOpen()&&editorDocument()===item)syncModelFromRich?.();
 const before=item.content,after=change(before);if(after===before)return false;
 item.content=after;recordAddedFiles(item,before,after);return true;
}
function fileLinkPatterns(entry){
 const h=entry.hash,esc=x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 if(entry.kind==='attachment')return new RegExp('\\[((?:\\\\.|[^\\]\\\\])*)\\]\\(attachments\\/'+h+'\\.[a-z0-9]{1,10}\\)','g');
 if(entry.kind==='image')return new RegExp('!\\[((?:\\\\.|[^\\]\\\\])*)\\]\\(assets\\/'+h+'\\.[a-z0-9]{1,10}\\)','g');
 return new RegExp('(!?)\\[((?:\\\\.|[^\\]\\\\])*)\\]\\(<?'+esc(entry.href)+'>?\\)|(?<![(\\[<])'+esc(entry.href)+'(?![^\\s)\\]>])','g');
}
const escapeLinkText=text=>String(text).replace(/[\r\n]+/g,' ').replace(/[\\\[\]]/g,'\\$&');
// The name in the note and the name in the Files list are separate: change one of them, or both.
async function renameItemFile(item,entry,{inEditor=false}={}){
 const stored=entry.kind==='attachment'?db.fileAssets?.[entry.hash]:entry.kind==='image'?db.imageAssets?.[entry.hash]:null;
 const listed=stored?.name||entry.label,current=inEditor?entry.text||listed:listed,ext=stored?.extension||entry.ext||'';
 const name=await new Promise(resolve=>askFileText('Rename','Name',current,value=>resolve(value),stored?(ext?'The extension can be left off: it stays a .'+ext+' file.':''):'The file on the computer keeps its name.'));
 // The name is kept as typed: without an extension it only reads better, the file's type doesn't change.
 const next=String(name||'').replace(/[\r\n]+/g,' ').trim();if(!next||next===current)return;
 const note=['note','Only in the Note',inEditor],list=['list','Only in the Files List',!inEditor],both=['both','In Both'];
 const choice=await askFileChoice('Rename “'+current+'”?','Where should it be called “'+next+'”?',inEditor?[both,list,note]:[both,note,list]);if(!choice)return;
 checkpoint();
 if(choice!=='note'){if(stored)stored.name=next;else((item.fileInfo??={})[entry.key]??={}).name=next}
 if(choice!=='list'){
   const pattern=fileLinkPatterns(entry);
   editItemFileText(item,content=>content.replace(pattern,(whole,...groups)=>{
     if(entry.kind==='file'){const url=entry.href;return (groups[0]||'')+'['+escapeLinkText(next)+']('+url+')'}
     return whole.replace(/^(!?)\[((?:\\.|[^\]\\])*)\]/,(_,bang)=>bang+'['+escapeLinkText(next)+']');
   }));
 }
 touch(db,item);finishFileChange(item);toast({both:'Renamed in the note and the Files list',note:'Renamed in the note; the Files list is unchanged',list:'Renamed in the Files list; the note is unchanged'}[choice]);
}
async function deleteItemFile(item,entry){
 const stored=entry.kind!=='file';
 const choice=await askFileChoice(stored?'Delete “'+entry.label+'”?':'Remove the link to “'+entry.label+'”?',
   stored?'Delete it from this note? The copy kept in the library goes once no other item uses it, and Undo brings it back. Or only take it off the Files list and keep it in the note.'
     :'Remove the link from this note? The file on your computer is not touched. Or only take it off the Files list and keep the link.',
   [['list','Only Remove from Files List'],['note',stored?'Delete from Note':'Remove Link',true]]);
 if(!choice)return;
 if(choice==='list')return hideItemFile(item,entry);
 checkpoint();
 const pattern=fileLinkPatterns(entry);
 editItemFileText(item,content=>content.split('\n').map(line=>{
   const marked=line.replace(pattern,'\0');if(marked===line)return line;
   // Close the gap the link leaves; the rest of the line, its indentation and its list marker stay.
   const kept=marked.replace(/([ \t]*)\0([ \t]*)/g,(all,before,after,at,whole)=>{
     const head=whole.slice(0,at),tail=whole.slice(at+all.length);
     if(/^[ \t]*(?:[-*+](?: \[[ xX]\])?|\d+[.)]|>|#{1,6})?$/.test(head))return before;
     return !tail||!before&&!after||/^[.,;:!?)]/.test(tail)?'':' ';
   });
   return kept.trim()?kept:null; // nothing else on the line: it goes
 }).filter(line=>line!==null).join('\n'));
 if(item.fileInfo?.[entry.key]){delete item.fileInfo[entry.key];if(!Object.keys(item.fileInfo).length)delete item.fileInfo}
 touch(db,item);finishFileChange(item);toast(stored?'Deleted from the note':'Link removed');
}
function hideItemFile(item,entry){
 checkpoint();item.fileInfo??={};(item.fileInfo[entry.key]??={}).hidden='true';
 if(itemById(db,item.id))touch(db,item);else markDirty();
 if(filesCurrentKey===entry.key)filesCurrentKey=null;refreshFilesPanel();toast('Removed from the Files list; it stays in the note');
}
function unhideFiles(item,keys){
 checkpoint();for(const key of keys){const info=item.fileInfo?.[key];if(!info)continue;delete info.hidden;if(!Object.keys(info).length)delete item.fileInfo[key]}
 if(item.fileInfo&&!Object.keys(item.fileInfo).length)delete item.fileInfo;
 if(itemById(db,item.id))touch(db,item);else markDirty();refreshFilesPanel();
}
function finishFileChange(item){
 if(editorIsOpen()&&editorDocument()===item&&itemById(db,item.id))edit(item.id);else renderTree();
 refreshFilesPanel();
}
