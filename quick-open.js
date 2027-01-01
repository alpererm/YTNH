"use strict";
// Quick Open (Mod+K): one bar to find items, switch views and run commands.
// Before typing it lists the selected item, recent items, the views and common actions. Typing searches
// items (with their parent path), offers Create Note/Todo, then matching views and commands; '>' lists only
// commands. Tab or Right shows what you can do with a result (the item's right-click menu); Esc, Left in an
// empty field or Backspace in an empty field steps back one level, then Esc closes.
// It keeps the ids the rest of the app knows (#refSearch, #refResults, data-ref-pick, data-command,
// data-create-reference) and runs inside the shared modal shell, so "a dialog is open" checks still apply.
const QuickOpen=(()=>{
 let levels=[],rows=[],choice=0;
 const VIEW_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M10 5v14"/></svg>';
 const PLANNER_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>';
 const fold=s=>searchFold(s);
 const termsOf=q=>fold(q).trim().split(/\s+/).filter(Boolean);
 const matchesAll=(terms,text)=>{const hay=fold(text);return terms.every(t=>hay.includes(t))};
 const input=()=>$('refSearch');
 const isTodo=item=>item?.type==='Todo'&&!item.heading;
 // Key labels with arrows and ↵, in the platform's notation (⌥⌘← on macOS, Ctrl+Alt+← on Windows).
 const keyText=spec=>shortcutText(spec).replace(/Enter$/,'↵').replace(/Left$/,'←').replace(/Right$/,'→');

 // Close the bar, then run what was chosen once focus has gone back where it was.
 function finish(fn){modalAfterClose=fn||null;closeModalShell()}
 function openInEditor(item){const words=input()?.value||'';finish(()=>{openSelectedInFullEditor(item.id);queueMicrotask(()=>{focusBodyStart();showFoundText(item.id,words)})})}
 function showInOutline(item){finish(()=>{selectAndReveal(item.id);activePane='outline';focusOutlineItem(item.id)})}
 function showInCalendar(item){
   if(!relevantCalendarDate(item)){toast('This item has no date in the Calendar.');return}
   finish(()=>{selected=item.id;showItemInCalendar(item)});
 }
 function toggleDone(item){
   if(!isTodo(item)){toast('Only a Task can be marked done.');return false}
   if(editorIsOpen())syncModelFromRich?.();
   const next=toggledTodoStatus(item);checkpoint();setItemCompletionStatus(item,next);
   // No completion grace here: it moves focus to the Outline afterwards, away from the bar.
   cancelCompletionGrace(item.id);globalThis.render();if(editorIsOpen()&&selected===item.id)edit(item.id);
   if(!isRecurringTodo(item)&&item.status!=='Done')toast('Marked '+item.status); // done has its own message, with Undo
   return true;
 }
 function runCommand(c){finish(()=>{if(typeof c.run==='function')c.run();else window.dispatchEvent(new CustomEvent('ytnh-menu',{detail:c.run}))})}

 // Rows ------------------------------------------------------------------------------------------
 function itemRow(item,section){
   return {kind:'item',section,item,icon:itemMarker(item),title:item.title||'(untitled)',sub:itemPathText(item),more:true,inactive:inactiveRank(item)>0,
     run:()=>openInEditor(item),actions:()=>push(actionsLevel(item))};
 }
 function recentItems(limit=5){
   const ids=[];
   const add=id=>{if(!id||id===selected||ids.includes(id))return;const i=itemById(db,id);if(i&&!i.archived)ids.push(id)};
   if(focusHistoryCurrent)add(focusHistoryCurrent.id);
   for(const state of [...focusBack].reverse())add(state.id);
   for(const id of [...editorLocations.keys()].reverse())add(id);
   if(ids.length<limit)activeItems(db).slice().sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))).some(i=>{add(i.id);return ids.length>=limit});
   return ids.slice(0,limit).map(id=>itemById(db,id));
 }
 function currentView(){
   const view=$('layout').dataset.view;
   return view==='calendar'?(calendarMode==='years'?'Projects':calendarMode==='board'?'Board':'Calendar'):view==='editor'?'Editor':'Outline';
 }
 function viewRows(section='Views'){
   const now=currentView();
   const list=[['Outline',1,'Alt+1'],['Editor',2,'Alt+2'],['Calendar',3,'Alt+3'],['Projects',4,'Alt+4'],['Board',5,'Alt+5']].map(([name,n,keys])=>({kind:'view',section,icon:VIEW_ICON,title:name,
     sub:name===now?'the view shown now':'view',check:name===now,keys:shortcutText(keys),run:()=>finish(()=>focusAppArea(n))}));
   if($('plannerToggle')){const open=!!document.querySelector('.plannerOpen');
     list.push({kind:'view',section,icon:PLANNER_ICON,title:'Daily Planner',sub:open?'shown beside the view':'beside the view',check:open,keys:shortcutText('Mod+Shift+D'),run:()=>finish(()=>$('plannerToggle')?.click())})}
   return list;
 }
 function commandByTitle(title){return quickOpenCommands().find(c=>c.title===title)}
 function homeActionRows(){
   const out=[];
   for(const title of ['New Note','New Task','Jump to Date…','Search the Outline','Settings…']){const c=commandByTitle(title);if(c)out.push({...commandRow(c,'Actions'),keys:c.keys||(title==='Settings…'?shortcutText('Mod+,'):'')})}
   out.push({kind:'action',section:'Actions',icon:'›',title:'Keyboard shortcuts',keys:'?',run:()=>finish(()=>openHelp())});
   return out;
 }
 function commandRow(c,section,index=null){
   return {kind:'command',section,icon:c.settings?'⚙':'›',title:commandTitleCase(c.title),keys:c.keys||'',index,run:()=>runCommand(c)};
 }
 function withRow(item){
   return {kind:'with',section:'Selected',item,icon:'≡',title:`With “${item.title||'(untitled)'}”`,
     sub:isTodo(item)?'Status, dates, move, copy link, archive…':'Show in, move, copy link, archive…',more:true,
     run:()=>push(actionsLevel(item)),actions:()=>push(actionsLevel(item))};
 }
 function homeRows(){
   const out=[],item=selected&&itemById(db,selected);
   if(item&&!item.archived)out.push(withRow(item));
   out.push(...recentItems().map(i=>itemRow(i,'Recent')),...viewRows(),...homeActionRows());
   return out;
 }
 function capturePick(){return capturePicksOf(input())}
 // Date words at the end of a new title schedule it, like @ and a date; the chip below the bar says so, and its ×
 // keeps the words as text. Words typed with a mark (^ < > @ !) are that mark's own.
 let plainDateOff='';
 function plainDate(typed){
   const mark=typed.search(/(^|\s)[\^<>@!](?![\s<>^])/),head=mark<0?typed:typed.slice(0,mark),rest=mark<0?'':typed.slice(mark);
   if(/(^|\s)@(?![\s<>^])/.test(rest))return null;
   const tags=/(?:\s+#[^\s#]+)*\s*$/.exec(head)[0],found=titleEndDate(head.slice(0,head.length-tags.length));if(!found||found.words.toLowerCase()===plainDateOff)return null;
   return {...found,text:found.title+(tags.trim()?' '+tags.trim():'')+' @'+found.date+rest.replace(/^(?=\S)/,' ')};
 }
 function captureText(typed){return plainDate(typed)?.text||typed}
 function paintDateChip(){
   const chip=$('qoDate');if(!chip)return;
   const typed=input().value.trim(),found=levels.length===1&&!typed.startsWith('>')&&rows.some(r=>r.kind==='create')?plainDate(typed):null;
   chip.hidden=!found;if(!found){chip.innerHTML='';return}
   chip.innerHTML=`<span>Scheduled: ${esc(found.words)}</span><button type="button" class="qoDateOff" data-tip="Keep “${esc(found.words)}” as text in the title" aria-label="Don’t schedule: keep “${esc(found.words)}” as text in the title">×</button>`;
   const off=chip.querySelector('.qoDateOff');
   off.onclick=()=>{plainDateOff=found.words.toLowerCase();renderBar(false);input().focus()};
   off.onmouseenter=()=>showFormatTooltip(off);off.onmouseleave=hideFormatTooltip;
 }
 function searchRows(raw){
   if(raw.trimStart().startsWith('>'))return commandRows(raw.trimStart().slice(1));
   const q=raw.trim().toLowerCase();if(!q)return homeRows();
   const all=activeItems(db).filter(i=>!i.archived).sort((a,b)=>itemCode(db,a).localeCompare(itemCode(db,b)));
   // A view's own name opens it with Enter; its first letters come before the Create rows.
   const terms=termsOf(raw),name=fold(raw).trim(),titled=all.some(i=>String(i.title||'').trim().toLowerCase()===q);
   const views=viewRows().filter(r=>matchesAll(terms,r.title+' view')),exact=views.filter(r=>!titled&&(fold(r.title)===name||fold(r.title+' view')===name)),near=views.filter(r=>!exact.includes(r)&&name.length>1&&fold(r.title).startsWith(name));
   const out=rankItems(all,q,{codes:i=>itemSearchCodes(db,i),body:i=>descriptionSearchText(i.content)}).slice(0,80).map(i=>itemRow(i,'Items'));
   out.unshift(...exact);out.push(...near);
   if(!titled){
     const typed=captureText(raw.trim());
     for(const type of appearance.defaultView==='editor'?['Note','Todo']:['Todo','Note']){
       const {shown,summary}=pickerCreatePlan(type,typed,true,capturePick());
       out.push({kind:'create',section:'Create',type,icon:'',title:`Create ${typeLabel(type)}: “${shown}”`,sub:summary.join(' · '),
         run:()=>createFromPickerQuery(type,captureText(input().value.trim()),{captureTokens:true,pick:capturePick(),onChoose:target=>{openSelectedInFullEditor(target.id);queueMicrotask(()=>focusBodyStart())}})});
     }
   }
   out.push(...views.filter(r=>!exact.includes(r)&&!near.includes(r)));
   out.push(...quickOpenCommands().filter(c=>matchesAll(terms,c.title)).slice(0,8).map(c=>commandRow(c,'Commands')));
   return out;
 }
 function commandRows(query){
   const terms=String(query||'').trim().toLowerCase().split(/\s+/).filter(Boolean);
   return quickOpenCommands().filter(c=>terms.every(t=>fuzzyTextMatch(t,c.title.toLowerCase()))).map((c,i)=>commandRow(c,'Commands',i));
 }

 // Tab actions: the item's right-click menu, with its submenus as further levels.
 function actionsLevel(item){
   const actions=itemMenuActions(item,{x:innerWidth/2,y:innerHeight/3});
   return {title:item.title||'(untitled)',placeholder:'Filter actions…',rows:q=>filterRows(menuRows(actions,item),q)};
 }
 function menuRows(actions,item){
   const out=[];let gap=false;
   for(const a of actions){
     if(a==='-'){gap=out.length>0;continue}
     let row;
     if(a&&!Array.isArray(a)&&Array.isArray(a.row)){
       const current=a.row.find(r=>r.on)?.label||'';
       row={kind:'action',icon:'›',title:a.label,sub:current,more:true,
         open:()=>push({title:a.label,placeholder:'Filter…',rows:q=>filterRows(a.row.map(r=>({kind:'action',iconHtml:r.svg,title:r.label,check:r.on,
           keys:r.label==='Done'?keyText('Mod+Enter'):'',run:()=>finish(r.act)})),q)})};
     }else if(Array.isArray(a)){
       const [label,act,opts={}]=a;
       if(Array.isArray(act))row={kind:'action',icon:'›',title:label,more:true,open:()=>push({title:label,placeholder:'Filter…',rows:q=>filterRows(menuRows(act,item),q)})};
       else row={kind:'action',icon:'›',title:label,keys:actionKeys(label),danger:!!opts.danger,run:()=>finish(act)};
     }
     if(!row)continue;
     if(row.open){row.run=row.open;row.actions=row.open}
     if(gap){row.gap=true;gap=false}
     out.push(row);
   }
   return out;
 }
 function actionKeys(label){
   return ({'Open':'↵','Outline':keyText('Mod+Alt+Left'),'Show in Outline':keyText('Mod+Alt+Left'),'Calendar':keyText('Mod+Alt+Right'),'Show in Calendar':keyText('Mod+Alt+Right')})[label]||'';
 }
 function filterRows(list,q){const terms=termsOf(q);return terms.length?list.filter(r=>matchesAll(terms,r.title)).map(r=>({...r,gap:false})):list}

 // Levels ----------------------------------------------------------------------------------------
 function push(level){
   levels.at(-1).query=input().value;levels.push(level);input().value='';
   delete input().dataset.captureText;choice=0;renderBar();input().focus();
 }
 function back(){
   if(levels.length<2){closeModalShell();return}
   levels.pop();const level=levels.at(-1);input().value=level.query||'';
   if(levels.length===1)input().dataset.captureText='1';
   choice=level.choice||0;renderBar(false);input().focus();
 }

 // Rendering -------------------------------------------------------------------------------------
 function rowHtml(r,i){
   const cls=['refResult','qoRow'];if(r.kind==='command')cls.push('commandResult');if(r.inactive)cls.push('inactiveResult');if(r.danger)cls.push('qoDanger');if(r.gap)cls.push('qoGap');
   const data=r.kind==='item'?` data-ref-pick="${esc(r.item.id)}"`:r.kind==='command'?` data-command="${r.index??i}"`:r.kind==='create'?` data-create-reference="${esc(r.type)}"`:'';
   const icon=r.iconHtml?`<span class="qoIcon qoSvg" aria-hidden="true">${r.iconHtml}</span>`:r.kind==='item'?`<span class="qoIcon qoMarker">${r.icon}</span>`:r.kind==='create'?'<span class="qoIcon qoPlus" aria-hidden="true"></span>':`<span class="qoIcon" aria-hidden="true">${/^</.test(r.icon)?r.icon:esc(r.icon||'›')}</span>`;
   const sub=r.sub?`<small class="qoSub refLocationDescription${r.kind==='item'?' refPath':''}">${esc(r.sub)}</small>`:'';
   const right=[r.keys?`<kbd class="qoKeys commandKeys">${esc(r.keys)}</kbd>`:'',r.check?'<span class="qoCheck" aria-label="current">✓</span>':'',r.more?'<span class="qoMore" data-qo-more aria-label="Actions">›</span>':''].join('');
   return `<button type="button" class="${cls.join(' ')}" data-qo="${i}" role="option"${data}>${icon}<span class="qoMain"><span class="qoTitle">${esc(r.title)}</span>${sub}</span>${right?`<span class="qoRight">${right}</span>`:''}</button>`;
 }
 function renderBar(resetChoice=true){
   const results=$('refResults');if(!results)return;
   const raw=input().value,level=levels.at(-1);
   rows=levels.length===1?searchRows(raw):level.rows(raw);
   if(resetChoice)choice=0;choice=Math.max(0,Math.min(choice,rows.length-1));
   let html='',section=null;
   rows.forEach((r,i)=>{if(r.section&&r.section!==section){section=r.section;html+=`<div class="qoSection" role="presentation">${esc(section)}</div>`}html+=rowHtml(r,i)});
   results.innerHTML=html||`<div class="empty qoEmpty">${raw.trimStart().startsWith('>')&&levels.length===1?'No matching commands.':'No matches.'}</div>`;
   results.querySelectorAll('[data-qo]').forEach(b=>{
     const i=Number(b.dataset.qo);
     b.onclick=e=>{const r=rows[i];if(!r)return;if(e.target.closest?.('[data-qo-more]')&&r.actions){levels.at(-1).choice=i;r.actions();return}r.run()};
     b.onmousemove=()=>{if(choice!==i){choice=i;paint()}};
   });
   const crumb=$('qoCrumb');
   if(crumb){crumb.hidden=levels.length<2;crumb.innerHTML=levels.length<2?'':`<button type="button" class="qoBack" aria-label="Back">‹</button>`+levels.slice(1).map(l=>`<span>${esc(l.title)}</span>`).join('<span class="qoCrumbSep">›</span>');crumb.querySelector('.qoBack')?.addEventListener('click',back)}
   input().placeholder=levels.length<2?'Search items and views, or type > for commands':level.placeholder||'Filter…';
   paintDateChip();paintFooter();paint();
 }
 function paint(){
   const buttons=[...$('refResults').querySelectorAll('[data-qo]')];
   buttons.forEach((b,i)=>{const on=i===choice;b.classList.toggle('active',on);b.setAttribute('aria-selected',on?'true':'false')});
   buttons[choice]?.scrollIntoView({block:'nearest'});
 }
 function paintFooter(){
   const foot=$('qoFooter');if(!foot)return;
   const k=(keys,label)=>`<span class="qoHint">${keys.map(x=>`<kbd>${esc(x)}</kbd>`).join('')}<span>${esc(label)}</span></span>`;
   const hints=[k(['↑↓'],'move'),k(['↵'],'open')];
   if(levels.length===1){hints.push(k([keyText('Mod+Enter')],'done'),k([keyText('Mod+Alt+Left')],'Outline'),k(['Tab'],'actions'),k(['>'],'commands'))}
   else hints.push(k(['esc'],'back'));
   foot.innerHTML=hints.join('');
 }

 // Keys ------------------------------------------------------------------------------------------
 function onKey(e){
   if(e.isComposing)return;
   // The date chip's ×: Shift+Tab goes to it, Enter or Space presses it, anything else goes back to the field.
   if(e.target.closest?.('.qoDateOff')){if(['Enter',' '].includes(e.key)){e.stopPropagation();return}if(['Tab','Escape'].includes(e.key)){e.preventDefault();e.stopPropagation();input().focus()}return}
   const field=input(),empty=!field.value,mod=IS_MAC?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey,r=rows[choice];
   const stop=()=>{e.preventDefault();e.stopPropagation()};
   if(e.key==='Escape'){stop();back();return}
   if(mod&&e.altKey&&!e.shiftKey&&['ArrowLeft','ArrowRight'].includes(e.key)&&!e.getModifierState?.('AltGraph')){
     const item=r?.item;if(!item)return;stop();if(e.repeat)return;
     if(e.key==='ArrowLeft')showInOutline(item);else showInCalendar(item);return;
   }
   if(e.key==='Tab'){stop();if(e.shiftKey){if(levels.length>1)back();else $('modalExtra').querySelector('.qoDateOff')?.focus();return}if(r?.actions){levels.at(-1).choice=choice;r.actions()}return}
   if(e.key==='ArrowRight'&&!mod&&!e.altKey&&!e.shiftKey&&field.selectionStart===field.value.length&&r?.actions){stop();levels.at(-1).choice=choice;r.actions();return}
   if((e.key==='ArrowLeft'||e.key==='Backspace')&&empty&&levels.length>1&&!mod&&!e.altKey){stop();back();return}
   if(e.key==='Enter'){
     stop();if(!r||e.repeat&&mod)return;
     if(mod&&!e.altKey&&!e.shiftKey){
       if(!r.item)return;const id=r.item.id;
       if(toggleDone(r.item)){renderBar();const at=rows.findIndex(x=>x.item?.id===id);if(at>=0){choice=at;paint()}}
       return;
     }
     r.run();return;
   }
   if(['ArrowDown','ArrowUp','PageDown','PageUp'].includes(e.key)&&!e.altKey&&!e.shiftKey){
     stop();if(!rows.length)return;const down=e.key==='ArrowDown'||e.key==='PageDown';
     if(mod&&e.key.startsWith('Arrow'))choice=down?rows.length-1:0;
     else if(e.key.startsWith('Page'))choice=Math.max(0,Math.min(rows.length-1,choice+(down?10:-10)));
     else choice=(choice+(down?1:-1)+rows.length)%rows.length;
     paint();
   }
 }

 function open(){
   if($('modalbg').classList.contains('open')&&$('modalTitle').dataset.quickOpen==='true'){input()?.focus();return}
   if(fileOperationBusy||archiveOperationBusy||$('modalbg').classList.contains('open')){toast('Finish the current dialog or file operation before Quick Open.');return}
   if(!db){toast('Open a library before Quick Open.');return}
   flushPendingInputs();
   const returnState=captureEditorSelection();
   if(returnState?.control==='richEditor'&&returnState.endPath){returnState.startPath=returnState.endPath;returnState.start=returnState.end}
   resetModalShell();modalAfterClose=()=>restoreEditorSelection(returnState);
   document.querySelector('.modal').classList.add('quickOpenModal');
   $('modalTitle').textContent='Quick Open';$('modalTitle').dataset.quickOpen='true';$('modalText').textContent='';
   $('modalExtra').innerHTML='<div class="qo"><div class="qoSearch"><span class="qoGlass" aria-hidden="true">⌕</span><input id="refSearch" class="field" role="combobox" aria-controls="refResults" aria-label="Quick Open" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"><kbd class="qoEsc">esc</kbd></div><div id="qoCrumb" class="qoCrumb" hidden></div><div id="qoDate" class="qoDate" aria-live="polite" hidden></div><div id="refResults" class="qoResults" role="listbox"></div><div id="qoFooter" class="qoFooter" aria-hidden="true"></div></div>';
   $('modalOK').textContent='Cancel';$('modalCancel').classList.add('hidden');
   $('modalOK').onclick=()=>closeModalShell();
   levels=[{title:null,query:''}];plainDateOff='';
   const field=input();field.dataset.captureText='1';bindTagAutocomplete(field);bindDateAutocomplete(field);
   field.oninput=()=>renderBar();
   $('modalExtra').onkeydown=onKey;
   $('modalbg').classList.add('open');
   renderBar();
   setTimeout(()=>{if($('modalbg').classList.contains('open'))input()?.focus()},0);
 }
 return {open};
})();
