"use strict";
// #69: the Files tab in the editor's side panel. It lists the pictures in an item and the files on the
// computer it links to, with the date each was added and text fields you fill in (Notes, From and any
// columns added for the whole library). Declarations only; loaded before the main script.

// Pictures (managed images) and links to files on the computer, in the order they appear.
function itemFileEntries(content){
 const found=new Map();
 for(const line of String(content||'').split('\n')){
   const image=managedImageLine(line);
   if(image){const key='image:'+image.hash;if(!found.has(key))found.set(key,{key,kind:'image',hash:image.hash,ext:image.ext,label:image.caption||image.alt||'Picture'});continue}
   // Attachments and file links, in the order they appear on the line.
   const hits=[];
   for(const m of line.matchAll(/\[((?:\\.|[^\]\\])*)\]\(attachments\/([a-f0-9]{64})\.([a-z0-9]{1,10})\)/g))
     hits.push([m.index,{key:'attachment:'+m[2],kind:'attachment',hash:m[2],ext:m[3],label:m[1].replace(/\\(.)/g,'$1')||db?.fileAssets?.[m[2]]?.name||'Attachment'}]);
   for(const m of line.matchAll(/(!?)\[((?:\\.|[^\]\\])*)\]\(<?(file:[^)\s>]+)>?\)/gi))
     hits.push([m.index,{key:'file:'+m[3],kind:'file',href:m[3],label:m[2].replace(/\\(.)/g,'$1')||fileNameFromURL(m[3])}]);
   for(const m of line.matchAll(/(?<![(\[<])\bfile:\/\/[^\s)\]>]+/gi))
     hits.push([m.index,{key:'file:'+m[0],kind:'file',href:m[0],label:fileNameFromURL(m[0])}]);
   for(const [,entry] of hits.sort((a,b)=>a[0]-b[0]))if(!found.has(entry.key))found.set(entry.key,entry);
 }
 return [...found.values()];
}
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
 const old=new Set(itemFileEntries(before).map(e=>e.key)),stamp=now();
 for(const entry of added)if(!old.has(entry.key)){
   item.fileInfo??={};const info=item.fileInfo[entry.key]??={};if(!info.added)info.added=stamp;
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
 const entries=itemFileEntries(currentEditorText(item)),columns=fileColumns();
 const signature=JSON.stringify([selected,entries.map(e=>[e.key,e.label]),item.fileInfo||null,columns,filesCurrentKey,readFileFolds()[item.id]||[]]);
 if(!force&&signature===filesPanelSignature&&host.childElementCount)return;
 // Never redraw under a field that's being typed in.
 if(!force&&host.contains(document.activeElement)&&document.activeElement.matches('input'))return;
 filesPanelSignature=signature;host.replaceChildren();
 if(!entries.length){const empty=document.createElement('p');empty.className='sidebarEmpty';empty.textContent='Pictures and files linked or attached from your computer appear here.';host.append(empty);return}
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
   list.append(card);
 }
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
 const ok=()=>{closeModalShell();done(input.value)};
 $('modalOK').onclick=ok;input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ok()}};
 $('modalCancel').onclick=closeModalShell;$('modalbg').classList.add('open');input.focus();input.select();
}
function refreshFilesPanel(){filesPanelSignature='';if(typeof sidebarState!=='undefined'&&sidebarState.tab==='files')renderFilesPanel($('sidebar-files'),{force:true})}
// Single click: show it in the note (unfolding its section and flashing it).
function revealFileInEditor(entry){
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
 api.openImage(storage.handle.id,entry.hash,meta).catch(error=>toast(error.message));
}

// Alt+F (like Alt+D for Details): the selected item's Files tab.
function openItemFiles(){if(!selected)return;if(!editorIsOpen())edit(selected);selectSidebarTab('files')}

// Attached files open in their default app from a copy the desktop app writes for them.
function openAttachment(hash,name){
 const api=window.notesDesktop?.sqlite,meta=db?.fileAssets?.[hash];
 if(!api?.openAttachment||!meta||!storage.handle?.id){toast('Attached files open in their app in the desktop version.');return}
 api.openAttachment(storage.handle.id,hash,{...meta,name:name||meta.name}).catch(error=>toast(error.message));
}
function openAttachmentChip(chip){openAttachment(chip.dataset.attachment,chip.querySelector('.refTitle')?.textContent)}
