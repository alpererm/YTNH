"use strict";
// Library storage: the active file handle, autosave queue, recent libraries and recovery.
// Loaded before the main script; everything here is declarations, so nothing runs at load
// except reading the autosave preference.
// The browser version (scripts/build-web.cjs) can't use Ctrl/⌘+N and +T: the browser keeps them for windows and tabs.
const NEW_ITEM_KEYS=document.documentElement.dataset.build==='web'?{Note:'Alt+N',Todo:'Alt+T'}:{Note:'Mod+N',Todo:'Mod+T'};
class FileStorage{
 constructor(){this.handle=null;this.name=null;this.lastLoadedText=null}
 get directWrite(){return !!this.handle?.sqlite}
 async save(db){
   if(!this.handle?.sqlite)throw new Error('Open or create a library before saving.');
   return this.handle.saveModel(db);
 }
 export(db,name=`productivity-backup-${today()}.json`){return this.handle?.sqlite?window.notesDesktop.sqlite.exportModel(this.handle,db):downloadText(name,JSON.stringify(db,null,2))}
}
function downloadText(name,text){if(!window.notesDesktop)throw new Error('Recovery export requires the desktop application.');return window.notesDesktop.exportText(name,text)}
async function recentFileRecords(){return window.notesDesktop?window.notesDesktop.recentFiles():[]}
async function openRecentFile(record){
 if((storage.handle?.portable||record.handle?.portable)&&window.notesDesktop?.sqlite?.openRecent)return window.notesDesktop.sqlite.openRecent(record);
 if(!await allowDatabaseSwitch())return;if(!record.handle){$('openFile').click();return}
 fileOperationBusy=true;const owner=db,revision=JSON.stringify(db);
 try{const handle=record.handle;if(await handle.requestPermission({mode:'readwrite'})!=='granted')throw new Error('File permission was not granted.');const file=await handle.getFile(),text=await file.text(),next=migrateDatabase(JSON.parse(text));if(db!==owner||JSON.stringify(db)!==revision)throw new Error('The library changed. Try again.');storage.handle=handle;storage.name=file.name;storage.lastLoadedText=text;installDatabase(next,!!next.__migratedFromSchema);await rememberLastFile();$('appMenu').open=false;toast('Opened '+file.name)}catch(e){toast('Could not open recent file: '+e.message)}finally{fileOperationBusy=false}
}
function lastFileRecord(value){return window.notesDesktop?.lastFileRecord(value)}
async function rememberLastFile(){
 try{await lastFileRecord({handle:storage.handle,name:storage.name})}catch(e){/* Saving remains available if session metadata is unavailable. */}
}
// One queue owns manual and automatic database writes; view changes never reload the editor.
let saveState='Unsaved',saveBlocked=false,savePromise=null,saveAgain=false,saveTimer=null,saveDeadline=null,changeSerial=0;
let autosaveEnabled=(()=>{try{return localStorage.getItem('yutanohe-autosave')!=='false'}catch{return true}})();
// A save that failed is tried again by itself, and a bar above the app stays until saving works: a closed message and a
// menu nobody opens are not enough to notice that the last hour isn't saved.
let saveProblem=null,saveRetryTimer=null,saveFailures=0,tabNotice=null;
function clearSaveProblem(){clearTimeout(saveRetryTimer);saveRetryTimer=null;saveFailures=0;saveProblem=null}
function retryFailedSave(){if(!saveProblem||saveProblem.conflict)return;clearTimeout(saveRetryTimer);saveRetryTimer=null;saveBlocked=false;void requestDatabaseSave({manual:true})}
function scheduleSaveRetry(){
 clearTimeout(saveRetryTimer);saveRetryTimer=null;if(!autosaveEnabled||!saveProblem||saveProblem.conflict)return;
 saveRetryTimer=setTimeout(()=>{saveRetryTimer=null;if(!saveProblem||saveProblem.conflict||!dirty)return;saveBlocked=false;void requestDatabaseSave()},Math.min(30000,4000*saveFailures));
}
async function exportUnsavedCopy(){try{flushPendingInputs();if(storage.handle?.web||!window.notesDesktop){const name=(String(storage.name||'library').replace(/\.ytnh$/i,'').replace(/[\\/:*?"<>|]+/g,'-')||'library')+' unsaved-recovery-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json',url=URL.createObjectURL(new Blob([JSON.stringify(db,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);toast('Unsaved copy exported: '+name);return}await storage.export(db,'unsaved-recovery-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json')}catch(error){if(error.name!=='AbortError')toast('Recovery export failed: '+error.message)}}
async function reloadOpenLibrary(){if(dirty&&!await appConfirm('Discard pending changes?','Reload the library and discard changes that are not saved yet. Export an unsaved copy first if you need it.','Discard and reload'))return;const owner=db,serial=changeSerial;fileOperationBusy=true;try{const file=await storage.handle.getFile(),text=await file.text(),next=migrateDatabase(JSON.parse(text));if(owner!==db||serial!==changeSerial)throw new Error('Changes occurred while reloading. Current version retained.');storage.lastLoadedText=text;closeModalShell();installDatabase(next);tabNotice=null;paintSaveState()}catch(e){toast(e.message)}finally{fileOperationBusy=false}}
function paintSaveNotice(){
 let bar=$('saveNotice');const app=document.querySelector('#app');if(!app)return;
 const web=!!storage.handle?.web,copy=['Export a Copy',exportUnsavedCopy];let text='',buttons=[],urgent=true;
 if(!db)text='';
 else if(saveProblem?.conflict)[text,buttons]=[(web?'This library was changed in another tab or window.':'This library was changed outside this window.')+' Your latest changes here are not saved.',[copy,['Options…',openSaveRecovery]]];
 else if(saveProblem)[text,buttons]=['Your latest changes are not saved: '+saveProblem.message.replace(/[.\s]*$/,'.')+(autosaveEnabled?' YTNH keeps trying.':''),[['Retry',retryFailedSave],copy]];
 else if(tabNotice==='changed')[text,buttons]=['This library was changed in another tab or window. Load it again before you go on.',[['Load Again',reloadOpenLibrary]]];
 else if(tabNotice==='open')[text,buttons,urgent]=['This library is already open in another tab or window. Work in one of them: once one saves, the other can’t.',[['OK',()=>{tabNotice='seen';paintSaveNotice()}]],false];
 const shown=bar&&!bar.hidden?bar.dataset.text:'';
 if(shown===text)return;
 if(!bar){bar=document.createElement('div');bar.id='saveNotice';bar.hidden=true;app.prepend(bar);new ResizeObserver(()=>document.documentElement.style.setProperty('--save-bar',bar.offsetHeight+'px')).observe(bar)}
 bar.hidden=!text;bar.dataset.text=text;bar.setAttribute('role',urgent?'alert':'status');bar.classList.toggle('mild',!urgent);
 const words=document.createElement('span');words.textContent=text;
 bar.replaceChildren(words,...buttons.map(([label,run])=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>run();return b}));
}
// The open library's name, small and grey at the top of the Outline.
function paintLibraryName(){const el=$('libraryName');if(!el)return;const name=db?String(storage.name||'').replace(/\.(ytnh|json)$/i,''):'';el.hidden=!name;el.textContent=name;el.dataset.tip=name?'The open library: '+storage.name:''}
function paintSaveState(){paintLibraryName();window.notesDesktop?.sqlite?.watchTabs?.(storage.handle);paintSaveNotice();const el=$('storageStatus');if(el&&db){el.textContent=(storage.handle?.sqlite&&['Saved','Loaded'].includes(saveState)?storage.handle.syncLabel||'Saved locally':saveState)+' · '+(storage.name||'No library open');el.title=storage.handle?.sqlite?(storage.handle.syncDetail||'Changes autosave locally. Saving, and closing the app, update your library file. Cloud sync isn’t confirmed.'):'No library open. Click for recovery options.';el.onclick=openSaveRecovery;el.tabIndex=0;el.setAttribute('role','button');el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openSaveRecovery()}}}}
function scheduleAutosave(){changeSerial++;if(!savePromise&&saveState!=='Conflict detected'&&saveState!=='Save failed')saveState='Unsaved';paintSaveState();if(!autosaveEnabled||saveBlocked)return;clearTimeout(saveTimer);saveTimer=setTimeout(()=>{saveTimer=null;requestDatabaseSave()},2000);if(!saveDeadline)saveDeadline=setTimeout(()=>{saveDeadline=null;requestDatabaseSave()},15000)}
function resetAutosave(){clearTimeout(saveTimer);clearTimeout(saveDeadline);saveTimer=saveDeadline=null;saveBlocked=false;saveAgain=false;clearSaveProblem();tabNotice=null;saveState=dirty?'Unsaved':'Loaded';changeSerial++;if(dirty)scheduleAutosave()}
async function requestDatabaseSave({manual=false}={}){
 if(!db||(!manual&&!autosaveEnabled))return false;
 if(savePromise){saveAgain=true;await savePromise;return !dirty}
 if(saveBlocked&&manual&&saveProblem&&!saveProblem.conflict)saveBlocked=false; // Save tries again at once
 if(saveBlocked){if(manual)openSaveRecovery();return false}
 if(fileOperationBusy||archiveOperationBusy){if(dirty&&!saveTimer)saveTimer=setTimeout(()=>{saveTimer=null;requestDatabaseSave()},1000);return false}
 if(!dirty&&storage.directWrite)return true;
 if(!manual&&!storage.directWrite){saveState='Unsaved';paintSaveState();return false}
 clearTimeout(saveTimer);clearTimeout(saveDeadline);saveTimer=saveDeadline=null;
 savePromise=(async()=>{
  do{
   saveAgain=false;const owner=db;if(manual){rememberEditorLocation();flushPendingInputs();if(editorIsOpen())restoreItemEditorLocation(selected)}if(/\\ud[89a-f][0-9a-f]{2}/i.test(JSON.stringify(db)))repairBrokenText(db);const serial=changeSerial,snapshot=JSON.parse(JSON.stringify(db));fileOperationBusy=true;saveState='Saving…';paintSaveState();
   try{
    const result=await storage.save(snapshot,{interactive:manual});
    if(result.mode!=='direct'){saveState='Unsaved';paintSaveState();return false}
    if(db!==owner)return false;
    Promise.resolve(rememberLastFile()).catch(error=>console.warn("Recent file could not be recorded",error));clearSaveProblem();if(changeSerial===serial){markClean();saveState='Saved'}else{saveState='Unsaved';saveAgain=true}
    paintSaveState();
   }catch(error){
    if(error.name==='AbortError'){saveState='Unsaved';paintSaveState();return false}
    saveState=/changed outside|changed while|cloud-synced|conflict/i.test(error.message)?'Conflict detected':error.name==='NotAllowedError'?'Unsaved':'Save failed';
    saveBlocked=true;const known=saveProblem?.message===error.message;saveProblem={message:String(error.message||error),conflict:saveState==='Conflict detected'};saveFailures++;scheduleSaveRetry();paintSaveState();
    if(!known||manual)toast(saveState+': '+error.message);return false;
   }finally{fileOperationBusy=false}
  }while(saveAgain&&dirty&&!saveBlocked);
  return !dirty;
 })();
 try{return await savePromise}finally{savePromise=null;if(dirty&&!saveBlocked&&autosaveEnabled)scheduleAutosave()}
}
function flushAutosaveOnNavigation(){if(dirty&&autosaveEnabled)void requestDatabaseSave()}
// Retain read-only access to existing recovery snapshots; desktop backups are native.
function readRecoverySnapshots(){return new Promise((resolve,reject)=>{const req=indexedDB.open('yutanohe-recovery',1);req.onupgradeneeded=()=>req.result.createObjectStore('snapshots');req.onerror=()=>reject(req.error);req.onsuccess=()=>{const connection=req.result,tx=connection.transaction('snapshots','readonly'),op=tx.objectStore('snapshots').get('rolling');tx.oncomplete=()=>{connection.close();resolve(op.result||[])};tx.onerror=()=>{connection.close();reject(tx.error)}}})}
function openSaveRecovery(){
 if(savePromise){toast('Saving is in progress.');return}
 resetModalShell();$('modalTitle').textContent='Saving and Recovery';$('modalText').textContent=saveState==='Conflict detected'?'External changes detected. Saving is stopped. Preserve your unsaved copy before reloading.':'Open a library to save. Recovery snapshots are still available below.';
 $('modalExtra').innerHTML='<label><input id="autosaveToggle" type="checkbox"> Autosave (2 seconds idle / 15 seconds while editing)</label><div class="group"><button id="recoverExport">Export unsaved copy</button><button id="recoverRetry">Retry manual Save</button><button id="recoverReload">Reload connected file</button><button id="recoverSaveAs">Save as a new library file…</button></div><div id="recoverySnapshots"></div>';
 if(storage.handle?.sqlite)$('modalText').textContent=saveProblem?.conflict?(storage.handle.web?'This library was changed in another tab or window after you opened it here, so saving is stopped: your changes would replace the ones made there. Export your unsaved copy, then reload the library and bring over what is missing.':$('modalText').textContent):saveProblem?'Your latest changes are not saved: '+saveProblem.message:storage.handle.web?storage.handle.syncDetail:storage.handle.portable?'Changes autosave locally. Saving, and closing the app, update your library file. If that fails, your local work is kept.':'A registered legacy library must be explicitly converted before editing. Original files and recovery exports are retained.';
 $('autosaveToggle').checked=autosaveEnabled;$('autosaveToggle').onchange=()=>{autosaveEnabled=$('autosaveToggle').checked;try{localStorage.setItem('yutanohe-autosave',String(autosaveEnabled))}catch{toast('Autosave preference applies to this session only.')};if(autosaveEnabled&&dirty)scheduleAutosave();else{clearTimeout(saveTimer);clearTimeout(saveDeadline);saveTimer=saveDeadline=null}};
 $('recoverExport').onclick=exportUnsavedCopy;
 $('recoverRetry').onclick=()=>{if(storage.handle?.portable){closeModalShell();void window.notesDesktop.sqlite.manualSave();return}if(saveState==='Conflict detected'){toast('Reload or export your unsaved copy first. External changes will not be overwritten.');return}saveBlocked=false;closeModalShell();requestDatabaseSave({manual:true})};
 {const sa=$('recoverSaveAs');sa.hidden=!$('saveAsFile');sa.onclick=()=>{closeModalShell();$('saveAsFile')?.click()}}$('recoverReload').disabled=!storage.handle;$('recoverReload').onclick=reloadOpenLibrary;
 readRecoverySnapshots().then(rows=>{const host=$('recoverySnapshots');if(!host)return;for(const row of rows.slice().reverse()){const button=document.createElement('button');button.textContent=row.name;button.onclick=()=>downloadText(row.name,row.text);host.append(button)}}).catch(()=>{});
 $('modalOK').textContent='Close';$('modalOK').onclick=closeModalShell;$('modalCancel').classList.add('hidden');$('modalbg').classList.add('open');
}
