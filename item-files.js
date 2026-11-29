"use strict";
// #69: the Files tab in the editor's side panel. It lists the pictures in an item and the files on the
// computer it links to, with the date each was added and text fields you fill in (Notes, From and any
// columns added for the whole library). Declarations only; loaded before the main script.

// Pictures (managed images) and links to files on the computer, in the order they appear.
function itemFileEntries(content){
 const found=new Map();
 for(const line of String(content||'').split('\n')){
   for(const m of line.matchAll(/\[((?:\\.|[^\]\\])*)\]\(attachments\/([a-f0-9]{64})\.([a-z0-9]{1,10})\)/g)){
     const key='attachment:'+m[2];if(!found.has(key))found.set(key,{key,kind:'attachment',hash:m[2],ext:m[3],label:m[1].replace(/\\(.)/g,'$1')||db?.fileAssets?.[m[2]]?.name||'Attachment'});
   }
   const image=managedImageLine(line);
   if(image){const key='image:'+image.hash;if(!found.has(key))found.set(key,{key,kind:'image',hash:image.hash,ext:image.ext,label:image.caption||image.alt||'Picture'});continue}
   for(const m of line.matchAll(/(!?)\[((?:\\.|[^\]\\])*)\]\(<?(file:[^)\s>]+)>?\)/gi)){
     const key='file:'+m[3];if(!found.has(key))found.set(key,{key,kind:'file',href:m[3],label:m[2].replace(/\\(.)/g,'$1')||fileNameFromURL(m[3])});
   }
   for(const m of line.matchAll(/(?<![(\[<])\bfile:\/\/[^\s)\]>]+/gi)){
     const key='file:'+m[0];if(!found.has(key))found.set(key,{key,kind:'file',href:m[0],label:fileNameFromURL(m[0])});
   }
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

let filesPanelSignature='';
function renderFilesPanel(host,{force=false}={}){
 const item=editorDocument();if(!host||!item)return;
 // Follow the editor as you type (a new file link, a changed link text), not only what's saved.
 const entries=itemFileEntries(currentEditorText(item)),columns=fileColumns();
 const signature=JSON.stringify([selected,entries.map(e=>[e.key,e.label]),item.fileInfo||null,columns]);
 if(!force&&signature===filesPanelSignature&&host.childElementCount)return;
 // Never redraw under a field that's being typed in.
 if(!force&&host.contains(document.activeElement)&&document.activeElement.matches('input'))return;
 filesPanelSignature=signature;host.replaceChildren();
 if(!entries.length){const empty=document.createElement('p');empty.className='sidebarEmpty';empty.textContent='Pictures and files linked from your computer appear here.';host.append(empty);return}
 const wrap=document.createElement('div');wrap.className='filesTableWrap';
 const table=document.createElement('table');table.className='filesTable';
 const fields=[['notes','Notes'],['from','From'],...columns.map(c=>['extra:'+c.id,c.name,c])];
 const head=document.createElement('tr');
 for(const [key,label,column] of [['file','File'],['date','Date'],...fields]){
   const th=document.createElement('th');th.scope='col';th.textContent=label;
   if(column){th.title='Right-click to rename or remove this column';th.oncontextmenu=e=>{e.preventDefault();fileColumnMenu(e,column)}}
   head.append(th);
 }
 const add=document.createElement('th');add.className='filesAddColumn';
 const addButton=document.createElement('button');addButton.type='button';addButton.textContent='+';addButton.title='Add a column';addButton.setAttribute('aria-label','Add a column');addButton.onclick=()=>askFileText('Add Column','Column name','',name=>{if(!name.trim())return;checkpoint();db.settings.fileColumns=[...fileColumns(),{id:uuid(),name:name.trim()}];markDirty();renderFilesPanel(host,{force:true})});
 add.append(addButton);head.append(add);
 const thead=document.createElement('thead');thead.append(head);
 const body=document.createElement('tbody');
 for(const entry of entries){
   const info=item.fileInfo?.[entry.key]||{},row=document.createElement('tr');row.dataset.fileKey=entry.key;
   const name=document.createElement('td');name.className='fileName';
   const icon=entry.kind==='attachment'?'<path d="M16 6.5v9a4 4 0 0 1-8 0V5.5a2.5 2.5 0 0 1 5 0V15a1 1 0 0 1-2 0V7"/>':entry.kind==='image'?'<path d="M4 5.5h16v13H4z"/><circle cx="9" cy="10" r="1.5"/><path d="m4 17 5-4.5 3.5 3 3-2.5 4.5 4"/>':ITEM_ICON_PATHS.note;
   const inner=document.createElement('span');inner.className='fileNameInner';
   inner.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icon+'</svg>';
   const link=document.createElement('button');link.type='button';link.className='fileLink';link.textContent=entry.label;link.title=entry.kind==='file'?(entry.href+' · Click: show in the note · Double-click: open'):(entry.kind==='attachment'?'Attached (kept in the library) · ':'')+'Click: show in the note · Double-click: open';
   let clickTimer=null;
   link.onclick=()=>{clearTimeout(clickTimer);clickTimer=setTimeout(()=>revealFileInEditor(entry),220)};
   link.ondblclick=e=>{e.preventDefault();clearTimeout(clickTimer);openItemFile(entry)};
   inner.append(link);name.append(inner);row.append(name);
   const date=document.createElement('td');date.className='fileDate';date.textContent=info.added?displayDate(info.added.slice(0,10)):'';date.title=info.added?new Date(info.added).toLocaleString('en-GB',{hourCycle:'h23'}):'Added before dates were recorded';row.append(date);
   for(const [key,label] of fields){
     const cell=document.createElement('td'),input=document.createElement('input');input.className='fileField';input.setAttribute('aria-label',label+' for '+entry.label);
     input.value=key.startsWith('extra:')?(info.extra?.[key.slice(6)]||''):(info[key]||'');
     input.onchange=()=>setFileField(item,entry.key,key,input.value);
     input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur()}else if(e.key==='Escape'){e.stopPropagation();input.value=key.startsWith('extra:')?(info.extra?.[key.slice(6)]||''):(info[key]||'');input.blur()}};
     cell.append(input);row.append(cell);
   }
   row.append(document.createElement('td'));
   body.append(row);
 }
 table.append(thead,body);wrap.append(table);host.append(wrap);
}
function setFileField(item,fileKey,key,value){
 const current=key.startsWith('extra:')?(item.fileInfo?.[fileKey]?.extra?.[key.slice(6)]||''):(item.fileInfo?.[fileKey]?.[key]||'');
 if(value===current)return;
 checkpoint();item.fileInfo??={};const info=item.fileInfo[fileKey]??={};
 if(key.startsWith('extra:')){info.extra??={};if(value)info.extra[key.slice(6)]=value;else delete info.extra[key.slice(6)];if(!Object.keys(info.extra).length)delete info.extra}
 else if(value)info[key]=value;else delete info[key];
 if(!Object.keys(info).length)delete item.fileInfo[fileKey];
 if(!Object.keys(item.fileInfo).length)delete item.fileInfo;
 if(itemById(db,item.id))touch(db,item);else markDirty();
 filesPanelSignature='';
}
function fileColumnMenu(e,column){
 const menu=document.createElement('div');menu.className='tagSuggestions';menu.setAttribute('role','menu');
 const close=()=>{menu.remove();document.removeEventListener('pointerdown',outside,true)};
 const outside=ev=>{if(!menu.contains(ev.target))close()};
 for(const [label,run] of [['Rename Column…',()=>askFileText('Rename Column','Column name',column.name,name=>{if(!name.trim()||name.trim()===column.name)return;checkpoint();db.settings.fileColumns=fileColumns().map(c=>c.id===column.id?{...c,name:name.trim()}:c);markDirty();refreshFilesPanel()})],
   ['Remove Column',async()=>{if(!await appConfirm('Remove the column “'+column.name+'”?','It is removed from every item’s Files table, with what was typed in it. Undo brings it back.','Remove'))return;checkpoint();db.settings.fileColumns=fileColumns().filter(c=>c.id!==column.id);for(const i of db.items){if(!i.fileInfo)continue;for(const [key,info] of Object.entries(i.fileInfo)){if(info.extra){delete info.extra[column.id];if(!Object.keys(info.extra).length)delete info.extra}if(!Object.keys(info).length)delete i.fileInfo[key]}if(!Object.keys(i.fileInfo).length)delete i.fileInfo}markDirty();refreshFilesPanel()}]]){
   const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.textContent=label;b.onclick=()=>{close();run()};menu.append(b);
 }
 document.body.append(menu);menu.style.left=Math.max(4,Math.min(e.clientX,innerWidth-menu.offsetWidth-4))+'px';menu.style.top=Math.max(4,Math.min(e.clientY,innerHeight-menu.offsetHeight-4))+'px';
 setTimeout(()=>document.addEventListener('pointerdown',outside,true));menu.querySelector('button').focus();
 menu.onkeydown=ev=>{if(ev.key==='Escape'){ev.preventDefault();close()}};
}
function askFileText(title,label,value,done){
 resetModalShell();$('modalTitle').textContent=title;$('modalText').textContent='';
 const input=document.createElement('input');input.className='field';input.value=value;input.setAttribute('aria-label',label);input.placeholder=label;
 $('modalExtra').replaceChildren(input);$('modalOK').textContent=title.startsWith('Add')?'Add':'Rename';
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
