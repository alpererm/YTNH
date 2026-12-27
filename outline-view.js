"use strict";
// Theme application, full redraws, status helpers, grouping and drawing the Outline tree.
// Declarations only; loaded before the main script.
function storedTheme(){
 if(appearance.theme)return appearance.theme;
 if(appearanceTheme(db?.settings?.theme))return appearanceTheme(db.settings.theme);
 try{
   const t=localStorage.getItem("local-notes-todos-theme");
   if(appearanceTheme(t))return appearanceTheme(t);
 }catch{}
 return "light";
}
function applyTheme(theme=storedTheme()){
 const t=appearanceTheme(theme)||'light';
 document.body.dataset.theme=t;
 window.dispatchEvent(new CustomEvent('notes-theme-changed',{detail:t}));
}

function render(){
 window.dailyPlanner?.refresh();
 applyTheme();applySplitSetting();renderTree();if(!editorIsOpen())renderCalendar();renderStatus();
}
function renderStatus(){
 let ready=!!db;["saveFile","exportFile","archiveBrowser"].forEach(id=>$(id).disabled=!ready);
 $("showWeekends").disabled=!ready;$("showWeekends").checked=!weekendsHidden();if($("calendarNoteDates")){$("calendarNoteDates").disabled=!ready;$("calendarNoteDates").value=calendarNoteDatesMode()}$("storageStatus").textContent=(dirty?"Unsaved changes · ":"")+(storage.handle?`Connected: ${storage.name}`:db?`Loaded: ${storage.name||"new file"}${dirty?"":" · saved"}`:"No file open");updateDirtyUI();paintSaveState();$("notice").classList.toggle("hidden",!!db)
}

function normalizeStatusValue(v){
 const x=String(v||"").replace(/^["']|["']$/g,"").trim().toLowerCase().replace(/[_-]+/g," ");
 return TODO_STATUSES.find(s=>s.toLowerCase()===x)||
   (x==="waiting"?"Waiting for":x==="onhold"||x==="hold"?"On hold":null);
}
function parseSearchQuery(raw){
 const out={texts:[],tags:[],statuses:[],createdFrom:"",createdTo:"",scheduledFrom:"",scheduledTo:""};
 const tokens=String(raw||"").match(/[^\s"]+:"[^"]+"|"[^"]+"|\S+/g)||[];
 for(let token of tokens){
   if(/^#\S+/.test(token)){const t=normalizeTag(token);if(t)out.tags.push(t);continue}
   const m=token.match(/^([a-zA-Z]+):(.*)$/);
   if(m){
     const key=m[1].toLowerCase(),value=m[2].replace(/^"|"$/g,"");
     if(key==="tag"){const t=normalizeTag(value);if(t)out.tags.push(t);continue}
     if(key==="status"){const s=normalizeStatusValue(value);if(s)out.statuses.push(s);continue}
     const dm=value.match(/^(>=|<=|>|<)?(\d{4}-\d{2}-\d{2})$/);
     if(dm&&(key==="created"||key==="scheduled")){
       const op=dm[1]||">=";let d=dm[2];
       if(!validDate(d)){out.texts.push(token);continue}
       if(op===">"||op==="<"){const date=new Date(d+"T12:00:00Z");date.setUTCDate(date.getUTCDate()+(op===">"?1:-1));d=date.toISOString().slice(0,10)}
       if(key==="created"){if(op===">="||op===">")out.createdFrom=d;else out.createdTo=d}
       else {if(op===">="||op===">")out.scheduledFrom=d;else out.scheduledTo=d}
       continue
     }
   }
   out.texts.push(token.replace(/^"|"$/g,""));
 }
 return out;
}
function laterDate(a,b){return !a?b:!b?a:(a>b?a:b)}
function earlierDate(a,b){return !a?b:!b?a:(a<b?a:b)}


// Scoped to the Filters panel: a whole-document search ran once per Outline row and made redraws
// grow with the square of the library size (review 5).
function selectedStatusFilters(){
 const box=$("statusFilterBox")||document;
 return [...box.querySelectorAll("[data-status-filter]:checked")].map(x=>x.dataset.statusFilter);
}
function statusRecurringOnly(){return $("filterRecurrence").value==="recurring"}
function selectedItemTypes(){return [...$('filterType').selectedOptions].map(o=>o.value).filter(Boolean)}
function itemMatchesSelectedTypes(item){const types=selectedItemTypes();return !types.length||types.some(t=>t==='notes'?item.type==='Note':t==='targets'?item.type==='Todo'&&(!!item.target||(isMilestone(item)&&!!nearestPlanningAncestor(item,p=>p.type==='Todo'&&!!p.target))):item.type==='Todo'&&!item.target)}
function statusNotesOnly(){return selectedItemTypes().join(',')==='notes'}
function statusTodosOnly(){return selectedItemTypes().join(',')==='todos'}
function statusNotRecurring(){return $('filterRecurrence').value==='non-recurring'}
function clearStatusTypeMode(){for(const o of $('filterType').options)o.selected=false;$('filterRecurrence').value='';syncTypeFilter()}
function syncTypeFilter(){const types=selectedItemTypes();document.querySelectorAll('[data-type-filter]').forEach(c=>c.checked=types.includes(c.dataset.typeFilter))}
function showDoneItems(){return !!$('showDone')?.checked}
// Completion feedback (43): a just-completed Todo stays visible for a short grace period.
const completionGrace=new Map();
function doneIsVisible(status,_statuses,item){return !['Done','Cancelled','On hold'].includes(status)||showDoneItems()||!!(item&&completionGrace.has(item.id))}
let outlineDayFilter=null,outlineRevealId=null;
function weekendsHidden(){return db?.settings?.hideWeekends!==false}
// Hidden weekends: on a Saturday the Saturdays show all the same (on a Sunday the Sundays), so today is never missing.
function weekendDayHidden(d){const n=d.getDay();return weekendsHidden()&&(n===0||n===6)&&n!==new Date().getDay()}
// #57: the Calendar can also list unscheduled Notes on the day they were created or last modified (per library).
function calendarNoteDatesMode(){const m=db?.settings?.calendarNoteDates;return m==='created'||m==='modified'?m:''}
function calendarDatedDay(item){
 const mode=calendarNoteDatesMode();if(!mode||item?.type!=='Note'||item.archived)return null;
 const t=Date.parse(mode==='created'?item.createdAt:item.updatedAt);if(!Number.isFinite(t))return null;
 const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function setCalendarNoteDates(mode){
 if(!db)return;mode=['created','modified'].includes(mode)?mode:'';if(calendarNoteDatesMode()===mode)return;
 checkpoint();db.settings=db.settings||{};if(mode)db.settings.calendarNoteDates=mode;else delete db.settings.calendarNoteDates;markDirty();render();
}
function displayFilterActive(){return !!(weekendsHidden()||db?.settings?.hideRecurring)}
function statusFilterActive(){
 return !!(selectedStatusFilters().length||orderReadyFilter()||statusRecurringOnly()||selectedItemTypes().length||outlineDayFilter||statusNotRecurring()||displayFilterActive());
}
function isWeekendDateString(ds){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(ds||""))return false;
 const [y,m,d]=ds.split("-").map(Number),day=new Date(y,m-1,d,12).getDay();
 return day===0||day===6;
}
function itemPassesDisplayFilters(item){
 if(!itemMatchesSelectedTypes(item)||(item.type==='Todo'&&!doneIsVisible(item.status,parseSearchQuery($("search").value).statuses.length?parseSearchQuery($("search").value).statuses:selectedStatusFilters(),item)))return false;
 if(outlineDayFilter&&!scheduledGroupingDates(item).includes(outlineDayFilter)&&calendarDatedDay(item)!==outlineDayFilter)return false;
 if(db?.settings?.hideRecurring&&item.type==="Todo"&&item.recurrence?.frequency)return false;
 if(!orderPassesFilter(item))return false;
 // "Hide weekends" only leaves Saturday and Sunday out of the Calendar: a Todo planned for a weekend stays in the
 // Outline (since the setting has no chip, nothing would say why it was missing).
 return true;
}
function updateStatusFilterLabel(){
 document.querySelectorAll("[data-recurrence-filter]").forEach(c=>c.checked=c.dataset.recurrenceFilter===$("filterRecurrence").value);
 const chips=[];
 const add=(key,label,clear)=>chips.push({key,label,clear});
 for(const type of selectedItemTypes())add('type-'+type,{notes:'Notes',todos:'Tasks',targets:'Projects'}[type],()=>{for(const o of $('filterType').options)if(o.value===type)o.selected=false;$('filterType').dispatchEvent(new Event('change'))});
 const recurrence=$('filterRecurrence').value;
 if(recurrence)add('recurrence',recurrence==='recurring'?'Recurring':'Non-recurring',()=>{$('filterRecurrence').value='';$('filterRecurrence').dispatchEvent(new Event('change'))});
 for(const status of selectedStatusFilters())add('status-'+status,status,()=>{const cb=[...document.querySelectorAll('[data-status-filter]')].find(c=>c.dataset.statusFilter===status);cb.checked=false;cb.dispatchEvent(new Event('change'))});
 if(orderReadyFilter()){const n=orderHiddenCount();add('ready','Ready to start'+(n?' · '+n+' waiting hidden':''),()=>{$('filterReady').checked=false;$('filterReady').dispatchEvent(new Event('change'))});}
 if(showDoneItems())add('show-done','Show inactive',()=>{$('showDone').checked=false;$('showDone').dispatchEvent(new Event('change'))});
 const shortDate=d=>new Date(d+'T12:00:00').toLocaleDateString('en-GB');
 for(const [key,label] of [['created','Created'],['scheduled','Scheduled']]){
   const from=$(key+'From').value,to=$(key+'To').value;
   if(from||to)add(key,label+(from&&to?': '+shortDate(from)+' – '+shortDate(to):from?' ≥ '+shortDate(from):' ≤ '+shortDate(to)),()=>$(key==='created'?'clearCreatedDates':'clearScheduledDates').click());
 }
 // Show weekends is a view setting, not a filter: it stays in the Filters menu and gets no chip (calm pass).
 if(db?.settings?.hideRecurring)add('hide-recurring','Hide recurring',()=>{checkpoint();db.settings.hideRecurring=false;markDirty();render()});
 if(outlineDayFilter)add('day',shortDate(outlineDayFilter),()=>clearOutlineDayFilter()); // the date alone says it's a day filter
 if($('search').value)add('search','Search: '+$('search').value,()=>{$('search').value='';$('search').dispatchEvent(new Event('input'))});
 const host=$('activeFilterChips'),focused=document.activeElement?.dataset?.removeFilter;
 host.replaceChildren();
 for(const chip of chips){
   const el=document.createElement('span');el.className='activeFilterChip';
   const label=document.createElement('span');label.textContent=chip.label;
   const button=document.createElement('button');button.type='button';button.textContent='×';button.dataset.removeFilter=chip.key;button.setAttribute('aria-label','Remove '+chip.label+' filter');
   button.onclick=()=>{const expanded=$('filtersToggle').getAttribute('aria-expanded');chip.clear();if(!document.activeElement?.dataset?.removeFilter)$('filtersToggle').focus({preventScroll:true});$('filtersToggle').setAttribute('aria-expanded',expanded)};
   el.append(label,button);host.append(el);
 }
 if(focused){const button=[...host.querySelectorAll('button')].find(b=>b.dataset.removeFilter===focused);button?.focus({preventScroll:true})}
 $('statusFilterBox').classList.toggle('has-filter',chips.length>0);
 $('clearAllFilters').hidden=chips.length===0;
 updateOutlineToolbarState();
}

function updateDateFilterSection(){updateStatusFilterLabel()}

function dateFilterValidation(){
 const cf=$("createdFrom")?.value||"",ct=$("createdTo")?.value||"",sf=$("scheduledFrom")?.value||"",st=$("scheduledTo")?.value||"";
 if(cf&&ct&&cf>ct)return {kind:"created",message:"Created date range is invalid: From must be on or before To."};
 if(sf&&st&&sf>st)return {kind:"scheduled",message:"Scheduled date range is invalid: From must be on or before To."};
 return null;
}
function updateDateFilterValidation(){
 const err=dateFilterValidation(),box=$("dateFilterError");
 ["createdFrom","createdTo","scheduledFrom","scheduledTo"].forEach(id=>$(id)?.removeAttribute("aria-invalid"));
 if(box){
   box.classList.toggle("hidden",!err);
   box.textContent=err?.message||"";
 }
 if(err){
   const ids=err.kind==="created"?["createdFrom","createdTo"]:["scheduledFrom","scheduledTo"];
   ids.forEach(id=>$(id)?.setAttribute("aria-invalid","true"));
 }
 return err;
}

function clearAllFilters(){
 outlineDayFilter=null;outlineRevealId=null;$("showDone").checked=false;$("search").value="";
 clearFilterSection();
}


let branchZoomLocation=null,branchZoomRoot=null,branchZoomHistory=[],branchZoomCollapsed=false;
function zoomRootItem(){
 const root=branchZoomRoot&&db&&itemById(db,branchZoomRoot);
 if(branchZoomRoot&&(!root||root.archived)){branchZoomRoot=null;branchZoomHistory=[]}
 return root&&!root.archived?root:null;
}
function inZoomBranch(item){
 const root=zoomRootItem();if(!root)return true;
 if(db.locations){const g=locationsForRead(db),id=branchZoomLocation||g.primary(root).id;return g.byItem.get(item.id)?.some(p=>g.chain(p).some(a=>a.id===id))}
 let current=item;const seen=new Set();
 while(current&&!seen.has(current.id)){if(current.id===root.id)return true;seen.add(current.id);current=current.parentId?itemById(db,current.parentId):null}return false;
}
function zoomIntoBranch(){
 const item=selected&&itemById(db,selected);if(!item||item.archived||item.id===branchZoomRoot||!inZoomBranch(item))return;
 branchZoomHistory.push({location:branchZoomLocation,root:branchZoomRoot,selected:item.id,scroll:$('tree').scrollTop,collapsed:branchZoomCollapsed});branchZoomRoot=item.id;branchZoomLocation=db.locations?new OutlineLocations(db).selected(item).id:null;branchZoomCollapsed=false;
 outlineRevealId=null;multiSelected.clear();milestoneSelection=null;dueSelection=null;render();$('tree').scrollTop=0;focusOutlineItem(item.id);
}
function zoomOutBranch(){
 if(!zoomRootItem())return;
 const previous=branchZoomHistory.pop();branchZoomLocation=previous?.location||null;branchZoomRoot=previous?.root||null;branchZoomCollapsed=previous?.collapsed||false;selected=previous?.selected||selected;
 if(!itemById(db,selected)||!inZoomBranch(itemById(db,selected)))selected=branchZoomRoot;
 outlineRevealId=null;multiSelected.clear();milestoneSelection=null;dueSelection=null;render();
 $('tree').scrollTop=previous?.scroll||0;focusOutlineItem(selected);
 if(editorIsOpen()&&selected)edit(selected);
}
function updateBranchZoomBar(){
 const root=zoomRootItem();$('branchZoomBar').classList.toggle('hidden',!root);
 $('branchZoomLabel').textContent=root?'› '+(root.title||'(untitled)'):'';
}

function directMatchedItems(){
 if(!db)return [];
 const q=parseSearchQuery($("search").value),uiStatus=selectedStatusFilters();
 if($('search').value.trim())return filterItems(db,{texts:q.texts,tags:q.tags,status:q.statuses,createdFrom:q.createdFrom,createdTo:q.createdTo,scheduledFrom:q.scheduledFrom,scheduledTo:q.scheduledTo,scheduledDatesForItem:scheduledGroupingDates}).filter(item=>item.type!=='Todo'||doneIsVisible(item.status,null,item));
 const statuses=q.statuses.length?q.statuses:uiStatus;
 const tags=[...q.tags].filter(Boolean);
 const typeMode=statusNotesOnly()?"notes":statusTodosOnly()?"todos":"";
 return filterItems(db,{
   texts:q.texts,status:statuses,tags,typeMode,recurringOnly:statusRecurringOnly(),notRecurring:statusNotRecurring(),
   createdFrom:laterDate(q.createdFrom,$("createdFrom").value),
   createdTo:earlierDate(q.createdTo,$("createdTo").value),
   scheduledFrom:laterDate(q.scheduledFrom,$("scheduledFrom").value),
   scheduledTo:earlierDate(q.scheduledTo,$("scheduledTo").value),
   scheduledDatesForItem:scheduledGroupingDates
 }).filter(item=>inZoomBranch(item)&&itemPassesDisplayFilters(item));
}
function matchedSet(){
 const arr=directMatchedItems(),s=new Set(arr.map(x=>x.id));
 const revealed=outlineRevealId===selected?itemById(db,selected):null;if(revealed&&!revealed.archived&&inZoomBranch(revealed)&&!s.has(revealed.id)){arr.push(revealed);s.add(revealed.id)}
 if(arr.length)for(const i of arr){let p=i.id===branchZoomRoot?null:i.parentId;while(p){s.add(p);if(p===branchZoomRoot)break;p=itemById(db,p)?.parentId}}
 if(db.locations){const g=new OutlineLocations(db);s.locations=new Set();for(const i of arr)for(const p of g.byItem.get(i.id)||[])for(const a of g.chain(p)){s.add(a.item.id);s.locations.add(a.id)}}
 if(zoomRootItem())s.add(branchZoomRoot);
 // A real filter hides a heading with nothing shown under it.
 if(headingFilterActive())for(const i of db.items)if(i.heading&&s.has(i.id)&&!descendants(db,i.id).some(x=>s.has(x.id))){s.delete(i.id);if(s.locations&&db.locations)for(const p of new OutlineLocations(db).byItem.get(i.id)||[])s.locations.delete(p.id)}
 return s
}
// A real filter (not just "hide finished items" or the weekend setting) hides headings with nothing visible under them.
function headingFilterActive(){return !!(selectedStatusFilters().length||statusRecurringOnly()||statusNotRecurring()||selectedItemTypes().length||outlineDayFilter||$('createdFrom').value||$('createdTo').value||$('scheduledFrom').value||$('scheduledTo').value)}
function headingContextPath(item){
 const parts=[];let cur=item;const seen=new Set();
 while(cur&&!seen.has(cur.id)){seen.add(cur.id);const parent=itemById(db,cur.parentId);if(parent)parts.unshift(parent.title||'(untitled)');cur=parent}
 return parts.join(' › ');
}
const GROUP_BY_VALUES=["","when","created","scheduled","due","type","tag","status","target"];
const collapsedOutlineGroups=new Set();
// ---- When: the day a Todo is planned for, and the Outline's When groups (as in the Boards app's Tasks) ----
// A Todo's When is its Due date once that has passed, else its next Scheduled date (today or later; else its
// last one), else its Due date, else the end of its Milestone week, else the end of its Project's last month; a done Todo's is the day it was done.
function whenShift(ds,n){const d=new Date(ds+'T12:00:00');d.setDate(d.getDate()+n);return iso(d)}
function whenMonday(ds){const d=new Date(ds+'T12:00:00');return whenShift(ds,-((d.getDay()+6)%7))}
function itemWhen(item,t=today()){
 if(!item||item.type!=='Todo'||item.heading)return null;
 if(item.status==='Done')return validDate(item.doneAt)?{date:item.doneAt,why:'done'}:null;
 if(item.status==='Cancelled')return null;
 const due=dueDateOf(item)||'';
 let sched='';
 if(isRecurringTodo(item))sched=nextActiveOccurrence(item,t)||'';
 else{const ds=(item.scheduledDates||[]).filter(validDate).sort();sched=ds.find(d=>d>=t)||ds.at(-1)||''}
 if(due&&due<t)return {date:due,why:'due',due};
 if(sched)return {date:sched,why:'scheduled',due};
 if(due)return {date:due,why:'due',due};
 const week=item.milestone&&milestoneMonday(item.milestone.targetWeek);
 if(week)return {date:whenShift(week,6),why:'milestone',week};
 if(item.target?.endMonth){const [y,m]=item.target.endMonth.split('-').map(Number);return {date:iso(new Date(y,m,0,12)),why:'target',month:item.target.endMonth}}
 return null;
}
// Overdue (planned before today, or past Due), Today, This week (to Sunday), Later, No date, Done this week,
// Done earlier, Cancelled; Notes last.
const WHEN_GROUPS=[['1-overdue','Overdue'],['2-today','Today'],['3-week','This week'],['4-later','Later'],['5-none','No date'],['6-done','Done this week'],['7-done','Done earlier'],['8-cancelled','Cancelled'],['9-notes','Notes']];
function whenGroupOf(item,t=today()){
 if(item.type!=='Todo'||item.heading)return '9-notes';
 if(item.status==='Cancelled')return '8-cancelled';
 const w=itemWhen(item,t);
 if(item.status==='Done')return w&&w.date>=whenMonday(t)?'6-done':'7-done';
 if(w&&(w.date<t||(w.due&&w.due<t)))return '1-overdue';
 if(!w)return '5-none';
 if(w.date===t)return '2-today';
 return w.date<=whenShift(whenMonday(t),6)?'3-week':'4-later';
}
function whenOutlineGroups(items){
 const t=today(),by=new Map();
 for(const i of items){const k=whenGroupOf(i,t);if(!by.has(k))by.set(k,[]);by.get(k).push(i)}
 const dateOf=i=>itemWhen(i,t)?.date||'9999';
 return WHEN_GROUPS.filter(([k])=>by.has(k)).map(([key,label])=>({key,label,items:by.get(key).sort((a,b)=>(key==='6-done'||key==='7-done'?dateOf(b).localeCompare(dateOf(a)):dateOf(a).localeCompare(dateOf(b)))||itemCode(db,a).localeCompare(itemCode(db,b)))}));
}
// Fold or unfold everything (Alt+Shift+E): every item with children in the Outline (or the branch zoomed
// into), or every group when the Outline is grouped. With no choice given it folds when anything is open.
function outlineFoldAll(fold){
 if(!db)return;
 const mode=currentGroupBy();
 if(mode){
   const keys=outlineGroups(directMatchedItems(),mode).map(g=>mode+'|'+g.key);if(!keys.length)return;
   if(fold===undefined)fold=keys.some(k=>!collapsedOutlineGroups.has(k));
   for(const k of keys)if(fold)collapsedOutlineGroups.add(k);else collapsedOutlineGroups.delete(k);
 }else{
   const root=zoomRootItem(),items=(root?descendants(db,root.id):activeItems(db)).filter(i=>!i.archived&&childrenOf(db,i.id).length);
   if(!items.length)return;
   if(fold===undefined)fold=items.some(i=>!outlineCollapsed(i));
   for(const i of items)setOutlineCollapsed(i,fold);
   // The selection stays in view: on its nearest shown ancestor.
   if(fold&&selected){let it=itemById(db,selected),top=it;while(it&&it.parentId&&it.id!==root?.id){it=itemById(db,it.parentId);if(it&&outlineCollapsed(it)&&it.id!==root?.id)top=it}if(top&&top.id!==selected){selected=top.id;multiSelected.clear()}}
   markDirty();
 }
 renderTree();
 if(fold&&selected)paintOutlineSelection();
 toast(fold?'Folded everything':'Unfolded everything');
}
function currentGroupBy(){
 if(zoomRootItem())return '';
 const v=db?.settings?.groupBy||"";
 return GROUP_BY_VALUES.includes(v)?v:"";
}
function syncGroupByUI(){
 const mode=currentGroupBy();
 $('groupBySelect').value=mode;
 $('groupBySelect').disabled=!!zoomRootItem();
 $("groupByBox")?.classList.toggle("has-filter",!!mode);
 updateOutlineToolbarState();
}
// An empty library invites the first item; a search or filter that finds nothing says so.
function outlineEmptyHTML(){return activeItems(db).length?'<div class="empty">No matching items.</div>':`<div class="empty outlineStart"><p>Nothing here yet.</p><div class="outlineStartButtons"><button type="button" class="primary" data-outline-new="Todo">New Task</button><button type="button" data-outline-new="Note">New Note</button></div><p class="outlineStartKeys">or press <kbd>${esc(shortcutText(NEW_ITEM_KEYS.Todo))}</kbd> for a Task, <kbd>${esc(shortcutText(NEW_ITEM_KEYS.Note))}</kbd> for a Note</p></div>`}
// The quiet line under the list: its menu makes a new item at the end of the list (not while searching).
function outlineNewLineHTML(){return activeItems(db).length&&!$('search').value.trim()?'<div class="outlineNewLine"><button type="button" data-outline-new="" aria-haspopup="menu">+ New…</button></div>':''}
function outlineNewAtEnd(type,opts={}){
 const zoom=zoomRootItem();let last=childrenOf(db,zoom?.id||null).at(-1);
 if(last?.heading&&!opts.heading)last=childrenOf(db,last.id).at(-1)||last; // at the end of the last section
 quickCreateRoot(type,{...opts,after:(last||zoom)?.id});
}
function outlineNewClick(e){
 const b=e.target.closest?.('[data-outline-new]');if(!b||!db)return;e.preventDefault();e.stopPropagation();
 if(b.dataset.outlineNew){quickCreateRoot(b.dataset.outlineNew);return}
 const at=b.getBoundingClientRect(),end=(type,opts)=>()=>outlineNewAtEnd(type,opts);
 DailyPlanner.popup(at.left,at.bottom+2,[['Task',end('Todo'),{hint:shortcutText(NEW_ITEM_KEYS.Todo)}],['Note',end('Note'),{hint:shortcutText(NEW_ITEM_KEYS.Note)}],['Heading',end('Note',{heading:true})],'-',['Project',end('Todo',{plan:'target'})],['Milestone',end('Todo',{plan:'milestone'})]],b);
}
function outlineTargetMonth(month){return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(month.slice(5,7))-1]+' '+month.slice(0,4)}
// "Nov 2026 – Feb 2027", or just "Nov 2026" for a one-month target.
// A Project's months in its Outline heading: "Jan – Mar 2027", or "Nov 2026 – Feb 2027" across years.
function outlineTargetMonths(target){const [a,b]=[outlineTargetMonth(target.startMonth),outlineTargetMonth(target.endMonth)];return a===b?a:a.slice(-4)===b.slice(-4)?a.slice(0,3)+' – '+b:a+' – '+b}
// How many of the Todos directly under a Project are done (cancelled ones don't count): [done,total].
function outlineTargetProgress(children){let done=0,total=0;for(const c of children){if(c.type!=='Todo'||c.status==='Cancelled')continue;total++;if(c.status==='Done')done++}return [done,total]}
function outlineTargetRange(target){const a=outlineTargetMonth(target.startMonth),b=outlineTargetMonth(target.endMonth);return a===b?a:a+' – '+b}
function groupDateLabel(ds){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(ds||""))return ds||"No date";
 const [y,m,d]=ds.split("-").map(Number);
 return new Date(y,m-1,d,12).toLocaleDateString('en-GB');
}
function targetLocationGroups(graph,items){
 const groups=new Map();
 for(const item of items)for(const p of graph.byItem.get(item.id)||[]){
   const path=graph.chain(p),n=path.findLastIndex(n=>n.item.target),target=path[n],key=target?'target:'+target.id:'~notarget';
   if(!groups.has(key))groups.set(key,{key,location:target,places:new Set()});
   const group=groups.get(key);for(const node of path.slice(Math.max(n,0)))group.places.add(node.id);
 }
 return [...groups.values()].sort((a,b)=>!a.location?1:!b.location?-1:graph.code(a.location).localeCompare(graph.code(b.location),undefined,{numeric:true}));
}
function targetOutlineGroups(items){
 const groups=new Map();
 for(const item of items){
   const target=item.type==='Todo'&&item.target?item:nearestPlanningAncestor(item,p=>p.type==='Todo'&&!!p.target);
   const key=target?'target:'+target.id:'~notarget';
   if(!groups.has(key))groups.set(key,{key,label:target?target.title||'(untitled Project)':'No Project',items:[],target});
   const group=groups.get(key);let current=item;
   // Include intermediate ancestors as context, stopping at this group's Project.
   while(current&&!current.archived){
     if(!group.items.some(i=>i.id===current.id))group.items.push(current);
     if(current.id===target?.id)break;
     current=current.parentId?itemById(db,current.parentId):null;
   }
 }
 const result=[...groups.values()];
 result.sort((a,b)=>!a.target?1:!b.target?-1:itemCode(db,a.target).localeCompare(itemCode(db,b.target),undefined,{numeric:true}));
 for(const group of result)group.items.sort((a,b)=>a.order-b.order);
 return result;
}
// Grouped Outline headers share the Outline's own disclosure chevron.
function outlineGroupHead(key,collapsed,label,count,depth=0,countTitle=''){
 return `<button type="button" class="outlineGroupHead" data-group-toggle="${esc(key)}" aria-expanded="${collapsed?"false":"true"}" style="--group-depth:${depth}"><span class="groupHeadLabel"><span class="groupChevron" aria-hidden="true">${disclosureIcon(!collapsed)}</span><span class="groupHeadTitle">${esc(label)}</span></span><span class="groupHeadCount"${countTitle?` title="${esc(countTitle)}"`:''}>${esc(String(count))}</span></button>`;
}
// Nested tags (a/b/c) form a tree: children follow their nearest ancestor group and collapse with it.
function tagGroupTree(groups){
 const tagOf=g=>g.key.startsWith('tag:')?g.key.slice(4):null,byTag=new Map();
 for(const g of groups){const tag=tagOf(g);if(tag!==null)byTag.set(tag,g)}
 const nodes=new Map();
 for(const g of groups){
  const tag=tagOf(g);if(tag===null){nodes.set(g.key,{label:g.label,depth:0,ancestors:[],total:g.items.length});continue}
  const parts=tag.split('/'),ancestors=[];let parentTag=null;
  for(let n=1;n<parts.length;n++){const a=parts.slice(0,n).join('/');if(byTag.has(a)){ancestors.push('tag:'+a);parentTag=a}}
  nodes.set(g.key,{label:parentTag?tag.slice(parentTag.length+1):g.label,depth:ancestors.length,ancestors,total:0,tag});
 }
 for(const g of groups){const node=nodes.get(g.key);if(node.tag===undefined)continue;const ids=new Set();
  for(const [tag,other] of byTag)if(tag===node.tag||tag.startsWith(node.tag+'/'))other.items.forEach(i=>ids.add(i.id));node.total=ids.size}
 const tagged=groups.filter(g=>tagOf(g)!==null).sort((a,b)=>{const x=tagOf(a).split('/'),y=tagOf(b).split('/');for(let i=0;i<Math.min(x.length,y.length);i++){const c=compareTags(x[i],y[i]);if(c)return c}return x.length-y.length});
 return {nodes,order:[...tagged,...groups.filter(g=>tagOf(g)===null)]};
}
function outlineGroups(items,mode){
 if(mode==='target')return targetOutlineGroups(items);
 if(mode==='when')return whenOutlineGroups(items);
 const map=new Map(),add=(key,label,item)=>{
   if(!map.has(key))map.set(key,{key,label,items:[]});
   if(!map.get(key).items.some(x=>x.id===item.id))map.get(key).items.push(item);
 };
 for(const i of items){
   if(mode==="created"){
     const ds=stampDay(i.createdAt)||"unknown";
     add(ds,ds==="unknown"?"No creation date":groupDateLabel(ds),i);
   }else if(mode==="scheduled"){
     const dedicated=i.type==="Note"?"~notes":isMilestone(i)?"~milestones":i.target?"~targets":null;
     if(dedicated)add(dedicated,dedicated==="~notes"?"Notes":dedicated==="~milestones"?"Milestones":"Projects",i);
     const groupingDates=scheduledGroupingDates(i);
     let dates=groupingDates.slice().sort();
     if(weekendsHidden())dates=dates.filter(ds=>!weekendDayHidden(new Date(ds+'T12:00:00')));
     if(dates.length)dates.forEach(ds=>add(ds,groupDateLabel(ds),i));
     else if(!dedicated&&!isRecurringTodo(i)&&!groupingDates.length)add("~unscheduled","Unscheduled",i);
   }else if(mode==="due"){
     // One group per due day, earliest first; then Todos without a due date, repeating Todos and Notes.
     const due=dueDateOf(i);
     if(due)add(due,groupDateLabel(due),i);
     else if(i.type==="Note")add("~notes","Notes",i);
     else if(isRecurringTodo(i))add("~repeating","Repeating Tasks",i);
     else add("~nodue","No due date",i);
   }else if(mode==="type"){
     add(i.type==="Note"?"1-note":"2-todo",i.type==="Note"?"Notes":"Tasks",i);
   }else if(mode==="status"){
     const status=i.type==="Todo"?i.status:"Notes";add(String(i.type==="Todo"?TODO_STATUSES.indexOf(status):5)+"-"+status,status,i);
   }else if(mode==="tag"){
     const tags=inheritedTags(db,i);
     if(tags.length)tags.forEach(tag=>add("tag:"+tag,"#"+tag,i));
     else add("~notag","No tag",i);
   }
 }
 let groups=[...map.values()];
 if(mode==="created")groups.sort((a,b)=>b.key.localeCompare(a.key));
 else if(mode==="due"){const rank=key=>({"~nodue":1,"~repeating":2,"~notes":3}[key]||0);groups.sort((a,b)=>rank(a.key)-rank(b.key)||a.key.localeCompare(b.key))}
 else if(mode==="scheduled"){const rank=key=>({"~unscheduled":-1,"~notes":2,"~milestones":3,"~targets":4}[key]||0);groups.sort((a,b)=>rank(a.key)-rank(b.key)||a.key.localeCompare(b.key))}
 else groups.sort((a,b)=>a.key.localeCompare(b.key));
 for(const g of groups)g.items.sort((a,b)=>itemCode(db,a).localeCompare(itemCode(db,b)));
 return groups;
}
function currentDisclosureKey(){return JSON.stringify([$("search").value,selectedStatusFilters(),selectedItemTypes(),showDoneItems(),outlineDayFilter,$("filterRecurrence").value,db?.settings?.hideWeekends,db?.settings?.hideRecurring,...["createdFrom","createdTo","scheduledFrom","scheduledTo"].map(id=>$(id).value)])}
function outlineFiltering(){return !!($("search").value||statusFilterActive()||["createdFrom","createdTo","scheduledFrom","scheduledTo"].some(id=>$(id).value))}
function outlineCollapsed(item){if(item.id===branchZoomRoot)return branchZoomCollapsed;return outlineFiltering()?(filterDisclosure.get(item.id)??false):!!item.collapsed}
function setOutlineCollapsed(item,value){if(item.id===branchZoomRoot){branchZoomCollapsed=value;return}item.collapsed=value;if(outlineFiltering())filterDisclosure.set(item.id,value)}
function renderTree(){
 renderOutlineTree();ocPaintBars();ocPaintHead();
 // HTML style attributes are rejected by the packaged nonce-based CSP.
 for(const container of [$('tree'),$('pinnedOutline')]){
   container.querySelectorAll('[data-hierarchy-depth]').forEach(row=>row.style.setProperty('--hierarchy-depth',Number(row.dataset.hierarchyDepth)||0));
   container.querySelectorAll('[data-pin-depth]').forEach(row=>row.style.setProperty('--pin-depth',Number(row.dataset.pinDepth)||0));
 }
}
// Outline indentation (45, 47): one level equals the 20 px arrow slot plus the 5 px gap, so a child's
// arrow sits exactly under its parent's marker at every interface size. Levels past 6 indent a third as much.
function outlineIndent(depth){
 const step=25;
 return 6+step*Math.min(depth,6)+Math.round(step/3)*Math.max(0,depth-6);
}
// Headings (44) are parents whose items are drawn flush under them. Grouped views leave headings out.
function applyHeadingSections(t){
 const grouped=!!currentGroupBy();
 for(const r of t.querySelectorAll('.row[data-id]'))r.classList.toggle('sectionHidden',grouped&&r.classList.contains('headingRow'));
}
// Folding a heading is folding a parent.
function toggleHeadingSection(h,open=null){
 if(!h?.heading)return;const close=open===null?!outlineCollapsed(h):!open;
 const place=db.locations&&locationsForRead(db).nodes.get(locationRow(h.id)?.dataset.location||'');
 if(place&&!place.primary){db.locations[place.id].collapsed=close;filterDisclosure.set(place.id,close)}else setOutlineCollapsed(h,close);
 db.updatedAt=now();markDirty();keepOutlineScroll(renderTree);focusOutlineItem(h.id);
}
function headingSection(h){return childrenOf(db,h.id)}
// Convert to parent: its items are already its children; they now show indented.
function convertHeadingToParent(h){
 checkpoint();delete h.heading;setOutlineCollapsed(h,false);touch(db,h);
 selected=h.id;render();toast('Heading converted to a parent item');
}
// Convert to Note: its items stay where they were, at the heading's level below it.
function convertHeadingToNote(h){
 checkpoint();unwrapHeadingChildren(h);delete h.heading;touch(db,h);render();toast('Heading converted to a Note');
}
function unwrapHeadingChildren(h){
 const kids=childrenOf(db,h.id);if(!kids.length)return;
 const at=childrenOf(db,h.parentId||null).findIndex(x=>x.id===h.id)+1;
 delete h.heading;kids.forEach((x,n)=>moveItem(db,x.id,h.parentId||null,at+n));
}
function renderOutlineTree(){invalidateInlineHosts();orderInvalidate();const navigationSessions=upcomingItemSessions();locationIndex=null;queueMicrotask(updateOutlinePaneMarker);refreshInlineTodos();paintTargetSelection();
 updateBranchZoomBar();
 const previousScrollTop=$("tree").scrollTop;
 rememberFocusedItem();
 const focusedRow=document.activeElement?.closest?.('.row[data-id]')?.dataset.id;
 queueMicrotask(()=>{const row=locationRow(selected);if(row){if(!recurrenceViewportHold)row.scrollIntoView({block:'nearest'});if(focusedRow&&focusedRow===selected&&!isTextEntry(document.activeElement))row.focus({preventScroll:true})}});
 const searching=!!$('search').value.trim();
 const disclosureKey=currentDisclosureKey();if(!searching&&disclosureKey!==filterDisclosureKey){filterDisclosure.clear();filterDisclosureKey=disclosureKey}

 const t=$("tree");updateDateFilterSection();syncGroupByUI();
 const dateErr=updateDateFilterValidation();
 if(!db){$('pinnedOutline').hidden=true;t.innerHTML='<div class="empty welcomeEmpty"><p><strong>Welcome to YTNH</strong></p><p>New here? The Tour is a practice library that shows you around in a few minutes.</p><div class="welcomeActions"><button type="button" class="primary" data-welcome="tour">Take the Tour</button><button type="button" data-welcome="new">New Library…</button><button type="button" data-welcome="open">Open Library…</button></div></div>';t.querySelectorAll('[data-welcome]').forEach(b=>b.onclick=()=>{const k=b.dataset.welcome;if(k==='tour')YTNHTour.open();else $(k==='new'?'newFile':'openFile').click()});return}

 const match=searching?null:matchedSet(),filtering=!!(!showDoneItems()||$("search").value||statusFilterActive()||$("createdFrom").value||$("createdTo").value||$("scheduledFrom").value||$("scheduledTo").value);
 const graph=db.locations?locationsForRead(db):null,chosen=graph?.selected(itemById(db,selected));
 const rowRaw=(i,d,{grouped=false,shortcut=false,hierarchy=false,allowed=null,heading=null,location=graph?.primary(i)}={})=>{
   const current=selected===i.id&&(!graph||location?.id===chosen?.id);
   if(allowed&&!allowed.has(graph&&hierarchy?location.id:i.id))return '';
   if(!grouped&&(filtering||graph)&&!(match?.locations?match.locations.has(location.id):match.has(i.id)))return '';
   const kids=graph?graph.siblings(location.id):childrenOf(db,i.id),ks=outlineColumnsSort(kids);
   const renderChild=(child,depth)=>row(graph?child.item:child,depth,{grouped,hierarchy,allowed,location:graph?child:undefined});
   if(!shortcut&&i.type==='Todo'&&!doneIsVisible(i.status,null,i))return heading?'':ks.map(k=>renderChild(k,d)).join('');
   // A Note follows its nearest Todo, Project or Milestone: hidden with it when that is finished (its own
   // unfinished Todos stay visible), shown dimmed with "Show inactive".
   const followsInactive=i.type==='Note'&&!!inactiveTodoAbove(i);
   if(!shortcut&&followsInactive&&!showDoneItems())return heading?'':ks.map(k=>renderChild(k,d)).join('');
   const cl=i.type==='Todo'&&i.status==='Done'?'done':i.status==='Cancelled'?'cancelled':'',tags=inheritedTags(db,i);
   let visualDepth=d;
   if(grouped&&!hierarchy){
     visualDepth=0;
     if(!shortcut&&allowed){
       if(graph){for(const ancestor of graph.chain(location).slice(0,-1))if(allowed.has(ancestor.item.id))visualDepth++}
       else{let parent=itemById(db,i.parentId);const seen=new Set();while(parent&&!seen.has(parent.id)){seen.add(parent.id);if(allowed.has(parent.id))visualDepth++;parent=itemById(db,parent.parentId)}}
     }
   }
   const indent=outlineIndent(visualDepth);
   const count=graph?.byItem.get(i.id)?.length||1;
   const link=count>1?`<button type="button" class="locationButton" aria-label="Linked item — ${count} locations" title="Linked item — ${count} locations"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M9 15H7a4 4 0 0 1 0-8h4m2 0h4a4 4 0 0 1 0 8h-2M8 11h8"/></svg></button>`:'';
   const collapsed=graph?(branchZoomRoot===i.id?branchZoomCollapsed:outlineFiltering()?(filterDisclosure.get(location.id)??false):location.collapsed):outlineCollapsed(i);
   // Only children that would actually be shown (filters, hidden weekends/recurring items, search) earn an arrow.
   const shownKids=(filtering||graph)&&match&&!grouped?ks.filter(k=>match.locations?match.locations.has(k.id):match.has((k.item||k).id)):ks;
   const showArrow=hasDisclosureChild(shownKids),groupArrow=heading&&(!ks.length||showArrow);
   const icons=inlineTodoOutlineMarker(i);
   // A Project reads as a heading for its Todos: no marker, a larger title, and on the right how many of its
   // Todos are done, or Done / Cancelled once it's finished. Its months are in the line under the title.
   const target=i.type==='Todo'&&!!i.target&&!i.heading;
   let targetInfo='';
   if(target){
     const finished=i.status==='Done'||i.status==='Cancelled',[done,total]=outlineTargetProgress(kids.map(k=>graph?k.item:k));
     targetInfo=finished?`<span class="outlineTargetState">${esc(i.status)}</span>`:total&&!heading?`<span class="outlineTargetInfo"><span class="outlineTargetProgress" aria-label="${done} of ${total} Tasks done">${done}/${total}</span></span>`:'';
   }
   // The line under the title: the date (with the planned dot), Milestone week or Project, before/after signs, then tags.
   // In the columns view (⤢), whatever a shown column already says is left out: When covers the date, week and Project,
   // Scheduled and Due the date of their own kind,
   // Order the signs, Tags the tags; a row with nothing left has no second line.
   // Pinned rows (shortcut) sit above the table without cells, so they keep everything.
   const cols=!shortcut&&outlineColumnsOn()&&typeof ocShown!=='undefined'?ocShown:[],byWhen=cols.includes('when');
   const rowWhen=byWhen?'':outlineNavigationIndicators(i,navigationSessions),ownColumn=/data-outline-navigation="(calendar|due)"/.exec(rowWhen)?.[1];
   const whenHtml=ownColumn&&cols.includes(ownColumn==='due'?'due':'scheduled')?'':rowWhen,signsHtml=cols.includes('order')||typeof orderOutlineSign!=='function'?'':orderOutlineSign(i);
   const metadata=[
     whenHtml,
     !byWhen&&isMilestone(i)?`<span class="outlineMilestone" aria-label="Milestone ${esc(weekLabel(i.milestone.targetWeek))}">${esc(weekLabel(i.milestone.targetWeek))}</span>`:'',
     !byWhen&&target?`<span class="outlineTargetMonths" aria-label="Project ${esc(i.target.startMonth)} to ${esc(i.target.endMonth)}">${esc(outlineTargetMonths(i.target))}</span>`:'',
     signsHtml,
     !i.heading&&tags.length&&outlineTagsShown()&&!cols.includes('tags')?`<span class="tags">${tags.map(tag=>`<span class="outlineTag">#${esc(tag)}</span>`).join('')}</span>`:'',
     heading?`<span class="targetGroupCount" aria-label="${heading.count} items">${heading.count}</span>`:''
   ].filter(Boolean).join('');
   return `<div class="row ${icons?'hasInlineMarker':''} ${i.heading?'headingRow':''} ${target?'targetRow targetHeadingRow':''} ${followsInactive?'inactiveNoteRow':''} ${current?'currentItem':''} ${grouped?'grouped-row':''} ${outlineDayFilter&&!scheduledGroupingDates(i).includes(outlineDayFilter)&&calendarDatedDay(i)!==outlineDayFilter?'day-context-row':''} ${heading?'targetGroupRow':''} ${current||(graph&&multiLocations.size?multiLocations.has(location.id):multiSelected.size>1&&multiSelected.has(i.id))?'sel':''} ${i.type==='Todo'?statusClass(i.status||'Todo'):''}" data-id="${esc(i.id)}" data-location="${esc(location?.id||i.id)}" data-item-type="${i.type}" draggable="true" tabindex="-1" role="treeitem" aria-level="${visualDepth+1}" aria-selected="${current?'true':'false'}" data-indent="${indent}" data-hierarchy-depth="${visualDepth}" ${groupArrow||showArrow?`aria-expanded="${heading?!heading.collapsed:!collapsed}"`:''}>${groupArrow?`<button type="button" class="targetGroupToggle outlineChevron" data-group-toggle="${esc(heading.key)}" aria-label="${heading.collapsed?'Expand':'Collapse'} Project group" aria-expanded="${!heading.collapsed}">${disclosureIcon(!heading.collapsed)}</button>`:!shortcut&&(!grouped||hierarchy)?(i.heading?`<button type="button" tabindex="-1" class="outlineChevron headingToggle" data-heading-toggle="${esc(i.id)}" aria-label="${collapsed?'Expand':'Collapse'} section" aria-expanded="${!collapsed}">${disclosureIcon(!collapsed)}</button>`:showArrow?disclosureButton(!collapsed,'treeExpand'):'<span class="chevronSpace" aria-hidden="true"></span>'):''}${i.heading||target?'':itemMarker(i,{code:true,outline:true})}${icons}<div class="outlineText"><div class="outlineTitleLine"><span class="title ${cl}">${esc(i.title||'(untitled)')}</span>${targetInfo}</div>${searching?imageSearchResult(i,$("search").value):''}${metadata?`<div class="outlineMetadata">${metadata}</div>`:''}</div>${link}${outlineColumnCells(i)}</div>${heading||(grouped&&!hierarchy)||collapsed?'':ks.map(k=>renderChild(k,i.heading&&!grouped?d:d+1)).join('')}`;
 };
 // Remember how every row was built so one changed row can be rebuilt alone (patchRender).
 const rowArgs=new Map();
 const row=(i,d,opts)=>{rowArgs.set(((opts&&opts.location)||graph?.primary(i))?.id||i.id,[i,d,opts]);return rowRaw(i,d,opts)};
 outlineRowContext={db,row:rowRaw,args:rowArgs,searching,mode:currentGroupBy(),filtersKey:outlineFilterKey()};
 paintPins(row,graph);
 if(dateErr&&!searching){t.innerHTML=`<div class="empty filterError">${esc(dateErr.message)}</div>`;return}
 if(searching){
   t.innerHTML=rankItems(directMatchedItems().filter(inZoomBranch),parseSearchQuery($('search').value).texts,{stable:true}).flatMap(item=>graph?graph.byItem.get(item.id).filter(location=>!branchZoomRoot||graph.chain(location).some(p=>p.id===branchZoomLocation)).map(location=>row(item,0,{grouped:true,location})):row(item,0,{grouped:true})).join('')||outlineEmptyHTML();
   if(!graph)t.querySelectorAll('.row[data-id]').forEach(r=>{const item=itemById(db,r.dataset.id),path=item?headingContextPath(item):'';const line=r.querySelector('.outlineTitleLine');if(path&&line){const c=document.createElement('div');c.className='searchContext';c.textContent=path;line.after(c)}});
   if(db.planner&&!zoomRootItem())DailyMeetingEditor.search(t,$('search').value.trim());
   paintHierarchy(t,hierarchyViews.outline,row,false);t.scrollTop=previousScrollTop;
   return;
 }
 const mode=currentGroupBy();
 if(mode){
   const items=directMatchedItems(),revealed=outlineRevealId===selected?itemById(db,selected):null;if(revealed&&!revealed.archived&&!items.some(i=>i.id===revealed.id))items.push(revealed);
   const groups=graph&&mode==='target'?targetLocationGroups(graph,items):outlineGroups(items,mode);
   const tagTree=mode==='tag'?tagGroupTree(groups):null,shown=tagTree?tagTree.order:groups;
   t.innerHTML=shown.length?shown.map(g=>{
     const collapseKey=mode+"|"+g.key,collapsed=collapsedOutlineGroups.has(collapseKey);
     const node=tagTree?.nodes.get(g.key);if(node&&node.ancestors.some(a=>collapsedOutlineGroups.has(mode+"|"+a)))return '';
     if(graph&&mode==='target'){
       const target=g.location,allowed=g.places;
       const show=(p,depth,heading=null)=>row(p.item,depth,{grouped:true,hierarchy:true,allowed,location:p,heading});
       const closed=collapsed||(target&&(outlineFiltering()?(filterDisclosure.get(target.id)??false):target.collapsed));
       if(target){const head=show(target,0,{key:collapseKey,collapsed:closed,count:allowed.size});const kids=closed?'':graph.siblings(target.id).map(n=>show(n,1)).join('');return `<section class="outlineGroup" data-group-key="${esc(g.key)}">${head}${kids}</section>`}
       const rows=collapsed?'':[...allowed].map(id=>graph.nodes.get(id)).filter(p=>!allowed.has(p.parent)).map(p=>show(p,0)).join('');
       return `<section class="outlineGroup" data-group-key="~notarget">${outlineGroupHead(collapseKey,collapsed,"No Project",allowed.size)}${rows}</section>`;
     }
     const allowed=new Set(g.items.map(i=>i.id)),roots=mode==='target'?g.items.filter(i=>!allowed.has(i.parentId)):g.items;
     if(mode==='target'&&g.target){
       const closed=collapsed||outlineCollapsed(g.target);
       const header=row(g.target,0,{grouped:true,hierarchy:true,allowed,heading:{key:collapseKey,collapsed:closed,count:g.items.length}});
       const descendants=closed?'':childrenOf(db,g.target.id).map(i=>row(i,doneIsVisible(g.target.status)?1:0,{grouped:true,hierarchy:true,allowed})).join('');
       return `<section class="outlineGroup" data-group-key="${esc(g.key)}">${header}${descendants}</section>`;
     }
     const rows=collapsed?'':roots.flatMap(i=>graph&&mode!=='target'?graph.byItem.get(i.id).map(location=>row(i,0,{grouped:true,allowed,location})):row(i,0,{grouped:true,hierarchy:mode==='target',allowed})).join('');
     return `<section class="outlineGroup" data-group-key="${esc(g.key)}"${node?.depth?` style="margin-inline-start:${node.depth*16}px"`:""}>${node?outlineGroupHead(collapseKey,collapsed,node.label,node.total>g.items.length?g.items.length+" · "+node.total:g.items.length,node.depth,node.total>g.items.length?g.items.length+" tagged directly, "+node.total+" including nested tags":""):outlineGroupHead(collapseKey,collapsed,g.label,g.items.length)}${rows}</section>`
   }).join("")+outlineNewLineHTML():outlineEmptyHTML();
   t.querySelectorAll('[data-indent]').forEach(el=>el.style.paddingLeft=Number(el.dataset.indent)+'px');
   paintHierarchy(t,hierarchyViews.outline,row,false);t.scrollTop=previousScrollTop;
   return;
 }
 const roots=zoomRootItem()?[zoomRootItem()]:outlineColumnsSort(activeItems(db).filter(x=>!x.parentId).sort((a,b)=>a.order-b.order));
 t.innerHTML=(graph?(zoomRootItem()?[graph.nodes.get(branchZoomLocation)||graph.primary(zoomRootItem())]:outlineColumnsSort(graph.siblings(null))).map(location=>row(location.item,0,{location})):roots.map(r=>row(r,0))).join("")||outlineEmptyHTML();
 if(roots.length)t.insertAdjacentHTML('beforeend',outlineNewLineHTML());
 t.querySelectorAll('[data-indent]').forEach(el=>el.style.paddingLeft=Number(el.dataset.indent)+'px');
 paintHierarchy(t,hierarchyViews.outline,row,false);applyHeadingSections(t);t.scrollTop=previousScrollTop;
}
function mondayOf(date){
 const d=new Date(date.getFullYear(),date.getMonth(),date.getDate(),12),off=(d.getDay()+6)%7;d.setDate(d.getDate()-off);return d
}

// Single-row updates: when one item changes but the Outline's structure cannot, rebuild just
// that row from the arguments of the last full redraw. Searches, filters, grouping, zoom,
// linked items, pins and any change in the number of rows all fall back to a full redraw.
let outlineRowContext=null;
function outlineFilterKey(){return JSON.stringify([$('search').value,selectedStatusFilters(),orderReadyFilter(),selectedItemTypes(),statusRecurringOnly(),statusNotRecurring(),showDoneItems(),['createdFrom','createdTo','scheduledFrom','scheduledTo'].map(id=>$(id).value),currentGroupBy(),outlineDayFilter,branchZoomRoot,db?.settings?.hideWeekends,db?.settings?.hideRecurring])}
function outlinePatchable({finishingEdit=false}={}){
 const c=outlineRowContext;
 return !!(c&&db&&c.db===db&&!c.searching&&!c.mode&&!db.locations&&!hierarchyViews.outline&&!branchZoomRoot
   &&!$('search').value&&!selectedStatusFilters().length&&!selectedItemTypes().length
   &&c.filtersKey===outlineFilterKey()&&!outlineColumnsOn()&&(finishingEdit||!$('tree').querySelector('.inlineEdit')));
}
function outlineRowDepth(r){return Number(r.dataset.hierarchyDepth)}
function patchOutlineRow(id){
 const rows=$('tree').querySelectorAll(`.row[data-id="${CSS.escape(id)}"]`);if(rows.length!==1)return false;
 const old=rows[0],args=outlineRowContext.args.get(old.dataset.location);if(!args)return false;
 const tpl=document.createElement('template');tpl.innerHTML=outlineRowContext.row(...args);
 const fresh=tpl.content.firstElementChild;if(!fresh||!fresh.matches('.row')||fresh.dataset.id!==id)return false;
 // The row's visible children follow it in the flat list; their number must stay the same.
 let shown=0;for(let r=old.nextElementSibling;r?.matches?.('.row')&&outlineRowDepth(r)>outlineRowDepth(old);r=r.nextElementSibling)shown++;
 if(shown!==tpl.content.querySelectorAll('.row').length-1)return false;
 fresh.style.paddingLeft=fresh.dataset.indent+'px';old.replaceWith(fresh);ocPaintBars(fresh);return true;
}
// The Calendar only shows items with dates, recurrence, a target or a milestone.
function onCalendar(item){return !!(item&&((item.scheduledDates||[]).length||isRecurringTodo(item)||item.target||isMilestone(item)))}
function patchRenderFinish(ids){window.dailyPlanner?.refresh();if(!editorIsOpen()&&ids.some(id=>onCalendar(itemById(db,id))))renderCalendar();renderStatus();refreshInlineTodos();paintOutlineSelection()}
function outlineHasOrderLinks(id){const item=itemById(db,id);return !!item&&typeof orderBeforeItems==='function'&&(orderBeforeItems(item).length>0||orderAfterItems(item).length>0)}
function patchRender(ids,options={}){invalidateInlineHosts();
 if(!outlinePatchable(options))return false;
 const pins=new Set(pinnedIds());if(ids.some(id=>pins.has(id)))return false;
 // A Todo others wait for: their ⧗ and markers change too, so draw the whole Outline.
 if(ids.some(outlineHasOrderLinks))return false;
 for(const id of ids)if(!patchOutlineRow(id))return false;
 patchRenderFinish(ids);return true;
}
// A finished Todo leaving the Outline: remove its row when nothing else can change shape.
function patchRemoveOutlineRow(id){
 if(!outlinePatchable())return false;
 const item=itemById(db,id);if(!item||doneIsVisible(item.status,null,item)||pinnedIds().includes(id)||outlineHasOrderLinks(id))return false;
 const rows=$('tree').querySelectorAll(`.row[data-id="${CSS.escape(id)}"]`);if(rows.length!==1)return false;
 const row=rows[0],d=outlineRowDepth(row),next=row.nextElementSibling;
 if(next?.matches?.('.row')&&outlineRowDepth(next)>d)return false; // it has visible children
 // Keep the parent's arrow valid: another sibling must remain under the same parent.
 const sibling=step=>{for(let r=row[step];r?.matches?.('.row')&&outlineRowDepth(r)>=d;r=r[step])if(outlineRowDepth(r)===d)return true;return false};
 if(d>0&&!sibling('previousElementSibling')&&!sibling('nextElementSibling'))return false;
 outlineRowContext.args.delete(row.dataset.location);row.remove();
 patchRenderFinish([id]);return true;
}
// Selection-only change: repaint the highlight and do the same scroll and focus follow-up
// that a full redraw schedules.
function paintSelectionLikeRedraw(){
 const focusedRow=document.activeElement?.closest?.('.row[data-id]')?.dataset.id;
 // A full redraw replaces the focused row, which drops focus; keep that behaviour.
 if(document.activeElement&&$('tree').contains(document.activeElement))document.activeElement.blur();
 paintOutlineSelection();
 queueMicrotask(()=>{const row=locationRow(selected);if(row){if(!recurrenceViewportHold)row.scrollIntoView({block:'nearest'});if(focusedRow&&focusedRow===selected&&!isTextEntry(document.activeElement))row.focus({preventScroll:true})}});
}
