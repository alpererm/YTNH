"use strict";
// Quick Open commands: typing '>' in Quick Open lists commands and settings.
// Menu commands use the same ids as the macOS menu bar (key:/click:/text:/fn:), so they run
// exactly like their shortcut or ☰ entry. Simple settings change the Settings dialog's own
// control, so they apply and save through the same code as the dialog.
function quickOpenCommands(){
 const mod=IS_MAC?'⌘':'Ctrl+',opt=IS_MAC?'⌥':'Alt+',shift=IS_MAC?'⇧':'Shift+';
 const k=s=>s.replace('Mod+',mod).replace('Alt+',opt).replace('Shift+',shift);
 const menu=(title,id,keys)=>({title,run:id,keys:keys?k(keys):''});
 const setControl=(tab,id,value,label)=>({title:label,settings:true,run:()=>{
   openSettings();const el=$(id);if(!el){closeModalShell();return}
   if(el.type==='checkbox')el.checked=value;else el.value=value;
   el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));
   closeModalShell();toast(label)}});
 const openTab=(tab,id,label)=>({title:label+'…',settings:true,run:()=>{openSettings();$('settingsTab-'+tab)?.click();
   // The dialog places its own focus right after opening; move it to the setting afterwards.
   setTimeout(()=>$(id)?.focus(),30)}});
 const onOff=(tab,id,name)=>[setControl(tab,id,true,name+': On'),setControl(tab,id,false,name+': Off')];
 const weekends=on=>({title:'Show weekends: '+(on?'On':'Off'),run:()=>{const box=$('showWeekends');if(!box)return;box.checked=on;box.dispatchEvent(new Event('change',{bubbles:true}));toast('Weekends '+(on?'shown':'hidden'))}});
 // Commands for the selected item, shown first while an item is selected.
 const item=selected&&itemById(db,selected),itemCommands=item&&!item.archived?[
  {title:'Item: Show in Outline',run:()=>selectAndReveal(item.id),keys:k('Mod+Left')},
  ...(relevantCalendarDate(item)?[{title:'Item: Show in Calendar',run:()=>showItemInCalendar(item),keys:k('Mod+Right')}]:[]),
  ...(item.type==='Todo'?TODO_STATUSES.filter(s=>s!==item.status).map(s=>({title:'Item: Mark '+s,run:()=>applyTodoStatus(item,s)})):[]),
  {title:'Item: Move to…',run:()=>moveItemTo(item.id)},
  ...(item.heading?[]:[{title:'Item: What comes before this…',run:()=>chooseOrder(item.id,true),keys:k('Mod+Alt+A')},{title:'Item: What comes after this…',run:()=>chooseOrder(item.id,false)}]),
  {title:'Item: Open as Board',run:()=>{enterBoardView();calendarMode='board';showCalendar();setView('calendar');openBoardOf(item.id)}},
  ...(boardFields().length?[{title:'Item: Board Fields…',run:()=>openBoardValuesDialog(item)}]:[]),
  {title:'Item: Also place under…',run:()=>{selected=item.id;chooseCloneParent()},keys:k('Mod+Shift+C')},
  {title:'Item: '+(pinnedIds().includes(item.id)?'Unpin':'Pin to top'),run:()=>{const ids=pinnedIds(),pinned=ids.includes(item.id);savePins(pinned?ids.filter(x=>x!==item.id):[...ids,item.id])}},
  {title:'Item: Copy link',run:()=>copyPlainText(`[[${refToken(item.id)}]]`)},
  {title:'Item: History…',run:()=>openItemHistory(item.id)},
  {title:'Item: Zoom into branch',run:()=>{selected=item.id;zoomIntoBranch()},keys:k('Mod+Shift+Right')},
  {title:'Item: Archive…',run:()=>askAboutItem(item.id,'archive')},
  {title:'Item: Delete…',run:()=>askAboutItem(item.id,'delete')},
 ]:[];
 return [
  ...itemCommands,
  menu('New Note','key:Mod+N',NEW_ITEM_KEYS.Note),menu('New Task','key:Mod+T',NEW_ITEM_KEYS.Todo),
  menu('Open Library…','click:openFile','Mod+O'),menu('New Library…','click:newFile'),menu('Save','click:saveFile','Mod+S'),
  menu('Back Up Library…','click:exportFile'),menu('Restore Earlier Version…','text:Restore Earlier Version…'),menu('Recover Unsaved Copy…','text:Recover Unsaved Copy…'),menu('Export as JSON…','click:exportJson'),menu('Automatic Backups…','click:backupLocation'),menu('Attachment Folder…','click:attachmentFolder'),menu('Forget This Library on This Computer…','click:forgetLibrary'),
  menu('Archive…','click:archiveBrowser'),{title:'Archive Completed…',run:()=>{$('archiveBrowser')?.click();setTimeout(()=>{const age=$('archiveCompletedAge'),menu=age?.closest('details');if(menu)menu.open=true;age?.focus()},0)}},
  menu('Import Outlook Calendar…','text:Import Outlook Calendar…'),menu('Reimport Outlook Calendar…','text:Reimport Outlook Calendar…'),
  menu('Import Markdown Folder…','click:importMarkdownFolder'),
  menu('Import Board File…','click:importBoardFile'),
  ...(db?[{title:'Board: Fields…',run:()=>openBoardFieldsDialog()}]:[]),
  ...(db?[{title:'Move Late Tasks to Today…',run:()=>offerLateToToday()}]:[]),
  ...(db?[{title:'Fold or Unfold Everything in the Outline',run:()=>outlineFoldAll(),keys:k('Alt+Shift+E')}]:[]),
  ...(db?[{title:'Ready to start: '+(orderReadyFilter()?'Off':'On'),run:()=>{const box=$('filterReady');box.checked=!box.checked;box.dispatchEvent(new Event('change'));toast(box.checked?'Showing Tasks that are ready to start':'Showing Tasks that wait too')}}]:[]),
  menu('Show Outline','key:Alt+1','Alt+1'),menu('Show Editor','key:Alt+2','Alt+2'),menu('Show Calendar','key:Alt+3','Alt+3'),menu('Show Projects','key:Alt+4','Alt+4'),menu('Show Board','key:Alt+5','Alt+5'),menu('Project Tasks','key:Alt+6','Alt+6'),
  menu('Toggle Daily Planner','key:Mod+Shift+D','Mod+Shift+D'),menu('Toggle Right Panel','key:Mod+Backslash'),menu('Focus Mode',IS_MAC?'key:Ctrl+Mod+F':'key:F11',IS_MAC?'Ctrl+Mod+F':'F11'),
  menu('Search the Outline','key:Mod+Shift+F','Mod+Shift+F'),menu('Jump to Date…','key:'+JUMP_DATE_KEY,JUMP_DATE_KEY),menu('Today','key:Alt+Shift+T','Alt+Shift+T'),
  menu('Show or Hide Inactive Items','key:Alt+Shift+D','Alt+Shift+D'),menu('Show or Hide Notes','key:Alt+Shift+N','Alt+Shift+N'),menu('Show or Hide Recurring Items','key:Alt+Shift+R','Alt+Shift+R'),
  ...(db?[{title:'Show or Hide Tasks in Notes and Projects',run:toggleOutlineTasks,keys:k('Alt+Shift+I')},...[['unplanned','Unplanned Tasks'],['planned','Planned Tasks']].map(([v,l])=>({title:'Filter: '+l+(planFilter()===v?' (Off)':''),run:()=>setPlanFilter(planFilter()===v?'':v)}))]:[]),
  menu('Clear All Filters','key:Alt+Shift+C','Alt+Shift+C'),weekends(true),weekends(false),
  ...(db?[['','Off'],['created','Created date'],['modified','Modified date']].map(([mode,label])=>({title:'Calendar Notes by date: '+label,run:()=>{setCalendarNoteDates(mode);toast(mode?'Calendar shows Notes by '+label.toLowerCase():'Calendar shows scheduled items only')}})):[]),
  menu('Find in Document','key:Mod+F','Mod+F'),
  ...(editorIsOpen()&&!sourceMode()?[{title:'Fold Section',run:toggleFoldAtCaret,keys:k('Mod+.')},{title:'Fold All Headings',run:()=>setAllEditorFolds(true)},{title:'Unfold All Headings',run:()=>setAllEditorFolds(false)}]:[]),menu('Find and Replace',IS_MAC?'key:Mod+Alt+F':'key:Mod+H',IS_MAC?'Mod+Alt+F':'Mod+H'),
  {title:'Larger Text',run:()=>stepAppearanceSize(1),keys:k('Mod+Plus')},{title:'Smaller Text',run:()=>stepAppearanceSize(-1),keys:k('Mod+Minus')},{title:'Default Text Size',run:()=>stepAppearanceSize(0),keys:k('Mod+0')},
  menu('Settings…','fn:settings'),menu('Help','fn:help'),menu('Open the Tour','fn:tour'),menu('About YTNH','click:aboutBtn'),
  ...Object.entries(APP_THEMES).map(([value,label])=>setControl('appearance','settingsTheme',value,'Theme: '+label)),
  setControl('general','settingsDefaultView','calendar','Default view: Calendar first'),setControl('general','settingsDefaultView','editor','Default view: Editor first'),
  ...onOff('editor','settingsSpellcheck','Spell checking'),...onOff('editor','settingsLimitWidth','Limit editor width'),
  ...onOff('editor','settingsScrollPastEnd','Scroll past end'),...onOff('general','settingsCompletionSound','Completion sound'),...onOff('general','settingsAnimations','Animations'),...onOff('appearance','settingsOutlineTags','Show tags under items'),
  openTab('appearance','settingsFont','Settings: Font'),openTab('appearance','settingsInterfaceSize','Settings: Interface size'),
  openTab('editor','settingsEditorSize','Settings: Editor size'),openTab('editor','settingsLanguage','Settings: Spell-check language'),
  openTab('calendar','plannerStart','Settings: Daily Planner hours'),{title:'Settings: Board properties and arrow types…',settings:true,run:()=>openBoardSettings()},openTab('general','settingsGlobalQuickOpen','Settings: Global Quick Open shortcut'),
 ];
}
function quickOpenRenderCommands(query){
 const terms=String(query||'').trim().toLowerCase().split(/\s+/).filter(Boolean);
 const list=quickOpenCommands().filter(c=>terms.every(t=>fuzzyTextMatch(t,c.title.toLowerCase())));
 $('refResults').innerHTML=list.length?list.map((c,i)=>`<button type="button" class="refResult commandResult" data-command="${i}"><span class="commandIcon" aria-hidden="true">${c.settings?'⚙':'›'}</span><span>${esc(commandTitleCase(c.title))}</span>${c.keys?`<kbd class="commandKeys">${esc(c.keys)}</kbd>`:''}</button>`).join(''):'<div class="empty">No matching commands.</div>';
 $('refResults').querySelectorAll('[data-command]').forEach(b=>b.onclick=()=>{
   const c=list[Number(b.dataset.command)];modalAfterClose=null;closeModalShell();
   if(typeof c.run==='function')c.run();else window.dispatchEvent(new CustomEvent('ytnh-menu',{detail:c.run}));
 });
}

// Quick Open commands read as command names: Title Case, keeping status names ("Waiting for") and
// short joining words lower case ("Show or Hide", "Pin to Top").
function commandTitleCase(title){
 const small=new Set(['a','an','and','as','at','by','for','in','into','of','on','or','the','to','with']);
 const [prefix,rest]=/^(Item: Mark )(.*)$/.exec(title)?.slice(1)||['',title];
 if(prefix)return prefix+rest;
 return rest.replace(/[\p{L}][\p{L}'’-]*/gu,(word,offset,all)=>{
   const lower=word.toLowerCase(),first=offset===0||/[:(]\s*$/.test(all.slice(0,offset)),last=!/[\p{L}]/u.test(all.slice(offset+word.length));
   if(word!==lower&&word!==word[0]+word.slice(1).toLowerCase())return word; // YTNH, PDF
   if(!first&&!last&&small.has(lower))return lower;
   return word[0].toUpperCase()+word.slice(1);
 });
}
