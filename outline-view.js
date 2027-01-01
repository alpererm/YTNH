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
// The statuses "Show inactive" hides. Setting one shows the same effect: the Task stays for two seconds, then fades.
const INACTIVE_STATUSES=['Done','Cancelled','On hold'];
function fadesOut(item,status){return INACTIVE_STATUSES.includes(status)&&!showDoneItems()&&!(status==='Done'&&isRecurringTodo(item))}
function doneIsVisible(status,_statuses,item){return !INACTIVE_STATUSES.includes(status)||showDoneItems()||!!(item&&completionGrace.has(item.id))}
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
// Planned: a Task with a date (Scheduled, Due, a Milestone week, or repeating). Unplanned: an open Task without any.
// Only the Outline follows it, so the Calendar you plan in stays complete.
// Asked for every row, so the two boxes are looked up once.
let planFilterBoxes=null;
function planFilter(){planFilterBoxes??=[...document.querySelectorAll('[data-plan-filter]')];return planFilterBoxes.find(c=>c.checked)?.dataset.planFilter||''}
function passesPlanFilter(item){
 const want=planFilter();if(!want)return true;if(item.type!=='Todo'||item.heading||item.target)return false;
 const planned=!!((item.scheduledDates||[]).some(validDate)||dueDateOf(item)||item.milestone||isRecurringTodo(item));
 return want==='planned'?planned:!planned&&!['Done','Cancelled'].includes(item.status);
}
function setPlanFilter(value){
 document.querySelectorAll('[data-plan-filter]').forEach(c=>c.checked=c.dataset.planFilter===value);
 outlineRevealId=null;updateStatusFilterLabel();renderTree();
}
function statusFilterActive({display=true}={}){
 return !!(selectedStatusFilters().length||orderReadyFilter()||planFilter()||statusRecurringOnly()||selectedItemTypes().length||outlineDayFilter||statusNotRecurring()||(display&&displayFilterActive()));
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
 if(!orderPassesFilter(item)||!passesPlanFilter(item))return false;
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
 if(planFilter())add('plan',planFilter()==='planned'?'Planned':'Unplanned',()=>setPlanFilter(''));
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
function headingFilterActive(){return !!(selectedStatusFilters().length||planFilter()||statusRecurringOnly()||statusNotRecurring()||selectedItemTypes().length||outlineDayFilter||$('createdFrom').value||$('createdTo').value||$('scheduledFrom').value||$('scheduledTo').value)}
function headingContextPath(item){
 const parts=[];let cur=item;const seen=new Set();
 while(cur&&!seen.has(cur.id)){seen.add(cur.id);const parent=itemById(db,cur.parentId);if(parent)parts.unshift(parent.title||'(untitled)');cur=parent}
 return parts.join(' › ');
}
const GROUP_BY_VALUES=["","when","created","scheduled","due","type","tag","status","target"];
// What is folded in the Outline: sections, areas and groups (items keep their own fold in the library). Remembered on this computer.
const OUTLINE_FOLDS_KEY='ytnh-outline-folds';
class RememberedFolds extends Set{
 constructor(){super();this.reload()}
 // As last left: also when a library opens.
 reload(){super.clear();let saved=null;try{saved=JSON.parse(localStorage.getItem(OUTLINE_FOLDS_KEY))}catch{}if(Array.isArray(saved))for(const k of saved)if(typeof k==='string')super.add(k)}
 // At most 500, oldest first out: groups of dates and tags that are long gone don't pile up.
 save(){try{localStorage.setItem(OUTLINE_FOLDS_KEY,JSON.stringify([...this].slice(-500)))}catch{}}
 add(k){if(!this.has(k)){super.add(k);this.save?.()}return this}
 delete(k){const had=super.delete(k);if(had)this.save();return had}
 clear(){super.clear();this.save()}
}
const collapsedOutlineGroups=new RememberedFolds();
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
// Late (planned before today, or past Due), Today, This week (to Sunday), Later, No date, Done this week,
// Done earlier, Cancelled; Notes last.
const WHEN_GROUPS=[['1-overdue','Late'],['2-today','Today'],['3-week','This week'],['4-later','Later'],['5-none','No date'],['6-done','Done this week'],['7-done','Done earlier'],['8-cancelled','Cancelled'],['9-notes','Notes']];
function whenGroupOf(item,t=today()){
 if(item.type!=='Todo'||item.heading)return '9-notes';
 if(item.status==='Cancelled')return '8-cancelled';
 const w=itemWhen(item,t);
 if(item.status==='Done')return w&&w.date>=whenMonday(t)?'6-done':'7-done';
 // On hold is waiting on purpose: a passed date doesn't make it late.
 if(w&&(w.date<t||(w.due&&w.due<t)))return item.status==='On hold'?'4-later':'1-overdue';
 if(!w)return '5-none';
 if(w.date===t)return '2-today';
 return w.date<=whenShift(whenMonday(t),6)?'3-week':'4-later';
}
let outlineLateIds=[]; // what the Late group holds now, for its menu
function whenOutlineGroups(items){
 const t=today(),by=new Map();
 for(const i of items){const k=whenGroupOf(i,t);if(!by.has(k))by.set(k,[]);by.get(k).push(i)}
 outlineLateIds=(by.get('1-overdue')||[]).map(i=>i.id);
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
function outlineNewLineHTML(){return !$('search').value.trim()?'<div class="outlineNewLine" role="treeitem" aria-level="1" aria-selected="false"><button type="button" data-outline-new="" aria-haspopup="menu">+ New…</button></div>':''}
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
 return `<button type="button" role="treeitem" aria-level="${depth+1}" aria-selected="false" class="outlineGroupHead" data-group-toggle="${esc(key)}" aria-expanded="${collapsed?"false":"true"}" style="--group-depth:${depth}"><span class="groupHeadLabel"><span class="groupChevron" aria-hidden="true">${disclosureIcon(!collapsed)}</span><span class="groupHeadTitle">${esc(label)}</span></span><span class="groupHeadCount"${countTitle?` title="${esc(countTitle)}"`:''}>${esc(String(count))}</span></button>`;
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
// A search or a filter opens everything until you fold it there. Hidden weekends or repeating items are how the
// Outline normally looks, so your own folds, kept with the library, still count.
function outlineFiltering(){return !!($("search").value||statusFilterActive({display:false})||["createdFrom","createdTo","scheduledFrom","scheduledTo"].some(id=>$(id).value))}
function outlineCollapsed(item){if(item.id===branchZoomRoot)return branchZoomCollapsed;return outlineFiltering()?(filterDisclosure.get(item.id)??false):!!item.collapsed}
function setOutlineCollapsed(item,value){if(item.id===branchZoomRoot){branchZoomCollapsed=value;return}item.collapsed=value;if(outlineFiltering())filterDisclosure.set(item.id,value)}
function renderTree(){
 renderOutlineTree();
 // HTML style attributes are rejected by the packaged nonce-based CSP.
 paintRowDepths($('pinnedOutline'));
}
function paintRowDepths(container){
 container.querySelectorAll('[data-hierarchy-depth]').forEach(row=>{
   const depth=Number(row.dataset.hierarchyDepth)||0,level=String(depth+1+(row.closest('.outlineAreaGroup,.outlineRecurringGroup')?2:row.closest('.outlineSection')?1:0));
   row.style.setProperty('--hierarchy-depth',depth);if(row.getAttribute('aria-level')!==level)row.setAttribute('aria-level',level); // below the heading it stands under
 });
 container.querySelectorAll('[data-pin-depth]').forEach(row=>row.style.setProperty('--pin-depth',Number(row.dataset.pinDepth)||0));
}
// The scroll position comes back last, after every style: it makes the browser lay out all rows, and once is enough.
function restoreOutlineScroll(t,scrollTop){paintRowDepths(t);t.scrollTop=scrollTop}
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
// Convert to parent: its items are already its children; they now show indented.
function convertHeadingToParent(h){
 checkpoint();delete h.heading;settleUnderHeadings(db);setOutlineCollapsed(h,false);touch(db,h);
 selected=h.id;render();toast('Heading converted to a parent item');
}
// Convert to Note: its items stay where they were, at the heading's level below it.
function convertHeadingToNote(h){
 checkpoint();const id=h.id;
 try{unwrapHeadingChildren(h)}catch(error){restoreSnapshot(undoStack.pop());toast('“'+(itemById(db,id)?.title||'(untitled)')+'” stays a heading: '+error.message,6000);return}
 delete h.heading;settleUnderHeadings(db);touch(db,h);render();toast('Heading converted to a Note');
}
function unwrapHeadingChildren(h){
 const kids=childrenOf(db,h.id);if(!kids.length)return;
 const at=childrenOf(db,h.parentId||null).findIndex(x=>x.id===h.id)+1;
 delete h.heading;kids.forEach((x,n)=>moveItem(db,x.id,h.parentId||null,at+n));
}
// ---- Outline sections: PROJECTS (every item marked as a Project, nested ones too), RECURRING (repeating Tasks by
// how often they repeat) and OTHER (everything else, headings included, in its usual order). ----
var outlineSectionCtx=null;
const OUTLINE_TASKS_KEY='ytnh-outline-tasks-hidden',OUTLINE_SECTIONS_KEY='ytnh-outline-sections';
function outlineSectionsOn(){try{return localStorage.getItem(OUTLINE_SECTIONS_KEY)!=='off'}catch{return true}}
function outlineTasksHidden(){try{return localStorage.getItem(OUTLINE_TASKS_KEY)!=='shown'}catch{return true}}
// Hidden Tasks: every Task inside a Project, and elsewhere the ones written in a note (they are shown there). A filter
// that looks for Tasks shows them all the same; search, groups and a zoomed branch never hide any.
function outlineTaskFilterActive(){return !!(selectedStatusFilters().length||orderReadyFilter()||planFilter()||statusRecurringOnly()||selectedItemTypes().includes('todos')||outlineDayFilter||$('scheduledFrom').value||$('scheduledTo').value)}
function outlineTasksButtonWorks(){return !!db&&outlineSectionsOn()&&!currentGroupBy()&&!branchZoomRoot&&!$('search').value.trim()&&!outlineTaskFilterActive()}
function outlineHidesTask(i){
 const c=outlineSectionCtx;
 if(!c?.hideTasks||i.type!=='Todo'||i.target||i.heading||c.forceId===i.id||outlineRevealId===i.id&&selected===i.id)return false;
 if(c.inProjects)return true;
 // Outside Projects a Task with text or items of its own stays: nothing else would show those.
 const hosts=new Set(inlineTodoHosts(i.id).map(h=>h.source));if(!hosts.size||(i.content||'').trim()||childrenOf(db,i.id).some(k=>!k.archived))return false;
 // Only below the note it is written in: one you keep elsewhere and mention in a note stays where you put it.
 for(let p=i.parentId,seen=new Set();p&&!seen.has(p);seen.add(p),p=itemById(db,p)?.parentId)if(hosts.has(p))return true;
 return false;
}
// Used by the button in the Outline's head, its shortcut, Quick Open and the menu of Projects.
function toggleOutlineTasks(){
 if(!db)return;
 if(!outlineTasksButtonWorks())return toast(branchZoomRoot?'A zoomed branch shows all its Tasks.':'Filters, groups and search show all Tasks.');
 setOutlineTasksHidden(!outlineTasksHidden());keepOutlineScroll(renderTree);toast(outlineTasksHidden()?'Tasks in notes and Projects are hidden':'Showing all Tasks');
}
function paintOutlineTasksButton(){
 const b=$('outlineTasksButton');if(!b)return;const hidden=outlineTasksHidden(),works=outlineTasksButtonWorks();
 b.setAttribute('aria-pressed',String(!hidden));b.dataset.active=String(!hidden&&works);b.setAttribute('aria-disabled',String(!works));b.classList.toggle('tasksHidden',hidden&&works);
 b.setAttribute('aria-label',!db||works?(hidden?'Show':'Hide')+' Tasks in notes and Projects':branchZoomRoot?'A zoomed branch shows all its Tasks':'Filters, groups and search show all Tasks');
}
function setOutlineTasksHidden(hide){try{localStorage.setItem(OUTLINE_TASKS_KEY,hide?'hidden':'shown')}catch{}}
function isOutlineProject(i){return !!i&&i.type==='Todo'&&!!i.target&&!i.heading&&!i.archived}
function outlineCountableTask(x){return !!x&&x.type==='Todo'&&!x.heading&&!x.target&&!isMilestone(x)&&!isRecurringTodo(x)&&!x.archived&&!['Done','Cancelled'].includes(x.status)}
function outlineOpenCounts(hide){
 const m=new Map(),add=(host,id)=>{let set=m.get(host);if(!set)m.set(host,set=new Set());set.add(id)};
 for(const src of activeItems(db)){
   if(src.content?.includes('data-inline-todo'))for(const ref of inlineTodoRecords(src.content))if(ref.id!==src.id&&outlineCountableTask(itemById(db,ref.id)))add(src.id,ref.id);
   if(hide&&src.parentId&&outlineCountableTask(src)&&nearestOutlineProject(src))add(src.parentId,src.id);
 }
 return m;
}
// A root item with Tasks below it (at any depth, or written in its text) counts them like a Project: 1/3. Headings
// aren't a level of their own, so an item under a root heading is a root item too. null: no count.
function outlineRootItem(i){for(let p=i.parentId&&itemById(db,i.parentId),seen=new Set();p&&!seen.has(p.id);seen.add(p.id),p=p.parentId&&itemById(db,p.parentId))if(!p.heading)return false;return true}
function outlineRootTasks(i){
 if(!i||i.heading||isOutlineProject(i)||!outlineRootItem(i))return null;
 const all=new Map(projectContents(i).map(x=>[x.id,x]));
 if(i.content?.includes('data-inline-todo'))for(const ref of inlineTodoRecords(i.content)){const x=itemById(db,ref.id);if(x&&!x.archived&&x.id!==i.id)all.set(x.id,x)}
 const tasks=ocTodos([...all.values()]);return tasks.length?tasks:null;
}
function outlineRowProgress(i){
 if(isOutlineProject(i))return projectProgress(i);
 const tasks=outlineRootTasks(i),[done,total]=outlineTargetProgress(tasks||[]),kept=tasks?archivedDone(i.id):0;return {done:done+kept,total:total+kept};
}
// The ticked and all checklist lines in an item's own text, shown under its title at every level.
const outlineCheckCache=new WeakMap();
function outlineCheckCount(i){
 const text=i.content||'';if(!text.includes('- ['))return null;
 let c=outlineCheckCache.get(i);if(c?.text!==text){const lines=text.split('\n'),all=checkLineNumbers(text);c={text,total:all.length,done:all.filter(n=>/^[ \t]*- \[[xX]\]/.test(lines[n])).length};outlineCheckCache.set(i,c)}
 return c.total?c:null;
}
function outlineCheckHTML(i){
 const c=!i.heading&&outlineCheckCount(i);
 return c?`<span class="outlineChecks" role="img" aria-label="${c.done} of ${c.total} checklist items ticked"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12.5 2.8 2.8L16 9.5"/></svg>${c.done}/${c.total}</span>`:'';
}
// While you type or tick in the editor only this part of the row changes.
function paintOutlineChecks(i){
 const html=outlineCheckHTML(i);
 for(const r of document.querySelectorAll(`:is(#tree,#pinnedOutline) .row[data-id="${CSS.escape(i.id)}"]`)){
   const old=r.querySelector('.outlineChecks');if((old?.outerHTML||'')===html||old&&html&&old.textContent===`${outlineCheckCount(i).done}/${outlineCheckCount(i).total}`)continue;
   if(old){const line=old.parentElement;if(html)old.outerHTML=html;else{old.remove();if(!line.childNodes.length)line.remove()}continue}
   let line=r.querySelector('.outlineMetadata');if(!line){const text=r.querySelector('.outlineText');if(!text)continue;line=document.createElement('div');line.className='outlineMetadata';text.append(line)}
   const before=line.querySelector(':scope > .tags,:scope > .targetGroupCount');if(before)before.insertAdjacentHTML('beforebegin',html);else line.insertAdjacentHTML('beforeend',html);
 }
}
function outlineLateBadge(tasks){
 const late=tasks.filter(x=>!['Done','Cancelled'].includes(x.status)&&whenGroupOf(x)==='1-overdue').length;
 return late?`<span class="outlineOpenCount late" aria-label="${late} late Task${late===1?'':'s'} below">${late} late</span>`:'';
}
function outlineCountBadge(i){
 const c=outlineSectionCtx;if(!c||i.heading)return '';
 if(c.locId&&c.locId===i.id){const where=outlineLocationText(i),keep=c.locId;c.locId=null;const rest=outlineCountBadge(i);c.locId=keep;return (where?`<span class="osLoc" title="${esc(where)}">${esc(where)}</span>`:'')+rest}
 if(isOutlineProject(i)){
   if(['Done','Cancelled'].includes(i.status))return '';
   return outlineLateBadge(ocTodos(projectContents(i)));
 }
 const own=outlineRootTasks(i);
 if(own)return ['Done','Cancelled'].includes(i.status)?'':outlineLateBadge(own);
 const ids=c.counts.get(i.id);if(!ids?.size)return '';
 const late=[...ids].filter(id=>whenGroupOf(itemById(db,id))==='1-overdue').length,n=ids.size;
 const title=`${n} open Task${n===1?'':'s'} ${c.hideTasks?'written here or inside':'written here'}${late?' · '+late+' late':''}`;
 return `<span class="outlineOpenCount${late?' late':''}" title="${esc(title)}" aria-label="${esc(title)}">${n}${late?' · '+late+'!':''}</span>`;
}
function outlineSectionHead(key,label,count,{overview=false,depth=0,inverted=false,extra=''}={}){
 const closed=inverted?!collapsedOutlineGroups.has(key):collapsedOutlineGroups.has(key);
 return `<div class="outlineSectionHead outlineGroupHeader${depth?' sub':''}" data-section="${esc(key)}" role="treeitem" aria-level="${depth?2:1}" aria-selected="false" aria-expanded="${!closed}" aria-label="${esc(label)}"><button type="button" class="osChevron" data-group-toggle="${esc(key)}" aria-expanded="${!closed}" aria-label="${closed?'Expand':'Collapse'} ${esc(label)}">${disclosureIcon(!closed)}</button>`
  +(overview?`<button type="button" class="osTitle osLink" data-projects-overview data-tip="All projects’ Tasks in one list" data-shortcut="Alt+6">${esc(label)}</button>`:`<button type="button" class="osTitle" data-group-toggle="${esc(key)}" tabindex="-1">${esc(label)}</button>`)
  +`<span class="osCount">${count}</span>`+extra+`</div>`;
}
// Opens the section (and area or repeat group) of the Outline that shows this item, so that going to an item always
// finds its row. An item belongs to the Projects around it, else to Meetings, an Area or Recurring by itself or by the
// nearest item above it that is listed there, else to Other.
function openOutlineSectionOf(item){
 if(!item||zoomRootItem()||currentGroupBy()||!outlineSectionsOn())return;
 const open=k=>collapsedOutlineGroups.delete(k);
 if(isOutlineProject(item)||nearestOutlineProject(item)){open('sec|projects');return}
 const roots=areaRoots(),under=(t,r)=>t===r||t.startsWith(r+'/');
 for(let i=item,seen=new Set();i&&!seen.has(i.id);seen.add(i.id),i=itemById(db,i.parentId)){
   const tags=itemOwnTagsSafe(i);
   if(tags.some(t=>under(t,'meetings'))){open('sec|meetings');return}
   const tag=tags.find(t=>roots.some(r=>under(t,r)));
   if(tag){
     const parts=tag.split('/'),root=roots.find(r=>under(tag,r));open('sec|areas');
     for(let n=root.split('/').length;n<=parts.length;n++)open('area|'+parts.slice(0,n).join('/'));
     return;
   }
   if(isRecurringTodo(i)){collapsedOutlineGroups.add('sec|recurring-open');open('rec|'+i.recurrence.frequency);return}
 }
 open('sec|other');
}
function outlineProjectList(){
 const out=[],seen=new Set(),walk=list=>{for(const x of list){if(seen.has(x.id))continue;seen.add(x.id);if(isOutlineProject(x))out.push(x);walk(childrenOf(db,x.id))}};
 walk(activeItems(db).filter(x=>!x.parentId).sort((a,b)=>a.order-b.order));
 for(const x of activeItems(db))if(isOutlineProject(x)&&!seen.has(x.id))out.push(x); // under an archived item, or only linked
 return out;
}
const RECURRING_GROUPS=[['daily','Daily'],['weekdays','Weekdays'],['weekly','Weekly'],['monthly','Monthly'],['yearly','Yearly']];
// ---- MEETINGS (notes tagged #meetings) and AREAS (the tags you choose, nested tags as nested groups) ----
const AREA_ROOTS_KEY='ytnh-area-roots';
// Meetings and Areas list items from anywhere, so their order is a choice of the library, not a move of the items.
const SECTION_SORTS={areas:['title','title-desc','newest','oldest','changed'],meetings:['newest','oldest','title','changed']};
function outlineSectionSort(section){const v=db?.settings?.outlineSort?.[section],list=SECTION_SORTS[section];return list.includes(v)?v:list[0]}
function setOutlineSectionSort(section,key){
 if(outlineSectionSort(section)===key)return;checkpoint();(db.settings=db.settings||{}).outlineSort={...db.settings.outlineSort,[section]:key};db.updatedAt=now();markDirty();keepOutlineScroll(renderTree);
}
// A top-level item made from a group's menu: it doesn't follow the selected item, and goes to the top of its group.
function newInOutlineSection(type,options={}){selected=null;selectedLocation=null;quickCreateRoot(type,options)}
// Projects and Other hold top-level items: these are the ones their Sort puts in order.
function outlineSectionNodes(section){
 const g=new OutlineLocations(db),claimed=outlineSectionCtx?.claimed||new Set();
 return g.siblings(null).filter(n=>section==='projects'?isOutlineProject(n.item):!isOutlineProject(n.item)&&!claimed.has(n.item.id));
}
// Right-click on a group's heading (Projects, Areas and each area, Meetings, Other, Recurring).
function outlineSectionMenu(head,x,y){
 const key=head.dataset.section,recurring=key==='sec|recurring-open',shut=recurring?!collapsedOutlineGroups.has(key):collapsedOutlineGroups.has(key);
 const redraw=()=>keepOutlineScroll(renderTree),fold=(k,on)=>{(k==='sec|recurring-open'?!on:on)?collapsedOutlineGroups.add(k):collapsedOutlineGroups.delete(k)};
 const once=section=>outlineSectionNodes(section).length>1?[['Sort',SORT_CHOICES.map(([k,label])=>[label,()=>sortOutlineNodes(outlineSectionNodes(section),k)])]]:[];
 const kept=section=>[['Sort',SECTION_SORTS[section].map(k=>[(outlineSectionSort(section)===k?'✓ ':'   ')+SORT_LABELS[k],()=>setOutlineSectionSort(section,k)])]];
 const actions=[];
 if(key==='sec|projects')actions.push(['New Project',()=>newInOutlineSection('Todo',{plan:'target'})],['Open Project tasks',()=>ProjectTasks.show(),{hint:shortcutText('Alt+6')}],...once('projects'),...(outlineTasksButtonWorks()?[[(outlineTasksHidden()?'Show':'Hide')+' Tasks in notes and Projects',toggleOutlineTasks,{hint:shortcutText('Alt+Shift+I')}]]:[]));
 else if(key==='sec|areas')actions.push(['Choose area tags…',()=>areasMenu($('tree').querySelector('[data-areas-edit]')||head)],...kept('areas'));
 else if(key.startsWith('area|')){
   const tag=key.slice(5),setup=i=>{i.explicitTags=normalizeTagList([tag])};
   actions.push(['New Note here',()=>newInOutlineSection('Note',{setup})],['New Task here',()=>newInOutlineSection('Todo',{setup})],...kept('areas'),['Copy tag',()=>copyPlainText('#'+tag)]);
   if(areaRoots().includes(tag))actions.push(['Remove from Areas',()=>{setAreaRoots(areaRoots().filter(t=>t!==tag));redraw();toast('#'+tag+' is no longer an area; its items keep the tag')}]);
 }
 else if(key==='sec|meetings')actions.push(['New meeting note',()=>newInOutlineSection('Note',{setup:i=>{i.explicitTags=normalizeTagList(['meetings'])}})],...kept('meetings'));
 else if(key==='sec|other')actions.push(['New Note',()=>newInOutlineSection('Note'),{hint:shortcutText(NEW_ITEM_KEYS.Note)}],['New Task',()=>newInOutlineSection('Todo'),{hint:shortcutText(NEW_ITEM_KEYS.Todo)}],['New heading',()=>newInOutlineSection('Note',{heading:true})],...once('other'));
 // Fold: this group, the groups inside it, or all of them.
 const inner=[...head.closest('.outlineAreaGroup,.outlineSection').querySelectorAll('.outlineSectionHead')].map(h=>h.dataset.section).filter(k=>k!==key),all=['sec|projects','sec|areas','sec|meetings','sec|other','sec|recurring-open'];
 if(actions.length)actions.push('-');
 actions.push([shut?'Unfold':'Fold',()=>{fold(key,!shut);redraw()}]);
 if(!shut&&inner.length){const open=inner.some(k=>!collapsedOutlineGroups.has(k));actions.push([open?'Fold the groups inside':'Unfold the groups inside',()=>{inner.forEach(k=>fold(k,open));redraw()}])}
 if(!key.startsWith('area|')&&!key.startsWith('rec|'))actions.push(['Fold all other groups',()=>{for(const k of all)fold(k,k!==key);redraw()}],['Unfold all groups',()=>{for(const k of all)fold(k,false);redraw()}]);
 DailyPlanner.popup(x,y,actions,head.querySelector('.osChevron'));
}
// The chosen tags belong to the library, so every computer shows the same Areas. They used to be kept in the browser:
// a library that has such tags and no choice of its own takes them over, and saves them with its next change.
function areaRoots(){
 const clean=v=>Array.isArray(v)?[...new Set(v.filter(t=>typeof t==='string').map(normalizeTag).filter(Boolean))]:[];
 if(!db)return [];if(Array.isArray(db.settings?.areaRoots))return clean(db.settings.areaRoots);
 let old=[];try{old=clean(JSON.parse(localStorage.getItem(AREA_ROOTS_KEY)))}catch{}
 if(old.length&&activeItems(db).some(i=>itemOwnTagsSafe(i).some(t=>old.some(r=>t===r||t.startsWith(r+'/')))))(db.settings=db.settings||{}).areaRoots=old;
 return old;
}
function setAreaRoots(list){
 const next=[...new Set(list.map(normalizeTag).filter(Boolean))];checkpoint();(db.settings=db.settings||{}).areaRoots=next;db.updatedAt=now();markDirty();
}
function itemOwnTagsSafe(i){try{return ownTags(i)}catch{return normalizeTagList(i.explicitTags||[])}}
// Where an item really lives, shown in grey next to it in Meetings and Areas.
function outlineLocationText(i){if(isOutlineProject(i))return '';const p=nearestOutlineProject(i);return p?(p.title||'(untitled)'):''}
function nearestOutlineProject(i){for(let p=itemById(db,i.parentId),seen=new Set();p&&!seen.has(p.id);seen.add(p.id),p=itemById(db,p.parentId))if(isOutlineProject(p))return p;return null}
// A tagged item is drawn with everything under it. One outside the Projects leaves Other for its Meetings/Areas place;
// one inside a Project stays there too, so its project is named next to it.
function sectionRow(row,i,depth=0){const c=outlineSectionCtx;if(isOutlineProject(i))return row(i,depth,{grouped:true});c.locId=c.claimed.has(i.id)?null:i.id;c.forceId=i.id;try{return row(i,depth)}finally{c.locId=null;c.forceId=null}}
function outlineSectionsHTML(row,roots,filtering,match,graph){
 const shown=i=>{if(!match)return true;if(match.locations)return !!graph?.byItem.get(i.id)?.some(l=>match.locations.has(l.id));return !filtering||match.has(i.id)};
 const live=i=>shown(i)&&(i.type!=='Todo'||doneIsVisible(i.status,null,i));
 // PROJECTS
 const projects=outlineProjectList();
 const pClosed=collapsedOutlineGroups.has('sec|projects');
 let html=`<section class="outlineSection" data-section-key="projects">${outlineSectionHead('sec|projects','Projects',projects.filter(p=>!['Done','Cancelled'].includes(p.status)).length,{overview:true})}${pClosed?'':(outlineSectionCtx.inProjects=true,(()=>{try{return projects.map(p=>row(p,0)).join('')}finally{outlineSectionCtx.inProjects=false}})())||'<div class="outlineSectionEmpty">Mark an item as a Project and it shows here.</div>'}</section>`;
 const items=activeItems(db),tagsOf=new Map(items.map(i=>[i.id,itemOwnTagsSafe(i)]));
 const rootsList=areaRoots(),isMeeting=i=>tagsOf.get(i.id).some(t=>t==='meetings'||t.startsWith('meetings/')),inArea=i=>tagsOf.get(i.id).some(t=>rootsList.some(r=>t===r||t.startsWith(r+'/')));
 outlineSectionCtx.claimed=new Set(items.filter(i=>!isOutlineProject(i)&&!nearestOutlineProject(i)&&(isMeeting(i)||inArea(i)||isRecurringTodo(i))).map(i=>i.id));
 // MEETINGS (drawn below Areas): no time groups, newest first
 const meetings=items.filter(i=>live(i)&&isMeeting(i)).sort(sortKeyCompare(outlineSectionSort('meetings')));
 const mClosed=collapsedOutlineGroups.has('sec|meetings');
 const meetingsHTML=`<section class="outlineSection" data-section-key="meetings">${outlineSectionHead('sec|meetings','Meetings',meetings.length)}${mClosed?'':meetings.map(i=>sectionRow(row,i)).join('')||'<div class="outlineSectionEmpty">Tag a note #meetings, or right-click a meeting in the Daily Planner.</div>'}</section>`;
 // AREAS
 const aClosed=collapsedOutlineGroups.has('sec|areas'),areaSort=sortKeyCompare(outlineSectionSort('areas'));
 const tree=new Map(),node=path=>{let n=tree.get(path);if(!n)tree.set(path,n={path,items:[],kids:new Set()});return n};
 const all=new Set();
 for(const i of items){if(!live(i))continue;for(const t of tagsOf.get(i.id)){const root=rootsList.find(r=>t===r||t.startsWith(r+'/'));if(!root)continue;all.add(i.id);
   const parts=t.split('/');for(let k=root.split('/').length;k<=parts.length;k++){const p=parts.slice(0,k).join('/');node(p);if(k>root.split('/').length)node(parts.slice(0,k-1).join('/')).kids.add(p)}
   node(t).items.push(i)}}
 const subtreeCount=path=>{const ids=new Set(),walk=p=>{const n=tree.get(p);if(!n)return;n.items.forEach(i=>ids.add(i.id));n.kids.forEach(walk)};walk(path);return ids.size};
 const label=path=>{const last=path.split('/').pop();const own=[...items].find(i=>i.type==='Note'&&normalizeTag(i.title||'')===last);return own?.title||last.replace(/-/g,' ').replace(/^./,c=>c.toUpperCase())};
 const drawNode=(path,depth)=>{const n=tree.get(path);if(!n)return '';const key='area|'+path,closed=collapsedOutlineGroups.has(key),name=label(path);
   let h=`<div class="outlineAreaGroup osDepth${Math.min(depth,5)}">${outlineSectionHead(key,name,subtreeCount(path),{depth:1})}`;
   if(!closed){
     const last=path.split('/').pop(),seen=new Set(),list=[...n.items].filter(i=>!seen.has(i.id)&&seen.add(i.id));
     // A note named like its group (the organisation or person itself) comes first.
     list.sort((a,b)=>(normalizeTag(b.title||'')===last)-(normalizeTag(a.title||'')===last)||areaSort(a,b));
     h+=list.map(i=>{const r=sectionRow(row,i,depth);return normalizeTag(i.title||'')===last&&i.type==='Note'?r.replace('class="row ','class="row areaEntityRow '):r}).join('');
     h+=[...n.kids].sort((a,b)=>label(a).localeCompare(label(b))).map(k=>drawNode(k,depth+1)).join('');
   }
   return h+'</div>'};
 const edit=`<button type="button" class="osEdit" data-areas-edit data-tip="Choose the tags shown in Areas" aria-label="Choose the tags shown in Areas">⋯</button>`;
 html+=`<section class="outlineSection" data-section-key="areas">${outlineSectionHead('sec|areas','Areas',all.size,{extra:edit})}`;
 if(!aClosed)html+=rootsList.length?rootsList.map(r=>tree.has(r)?drawNode(r,0):`<div class="outlineSectionEmpty">#${esc(r)}: nothing tagged yet.</div>`).join(''):'<div class="outlineSectionEmpty">Choose tags with ⋯ (for example #stakeholders). Nested tags such as #stakeholders/customers/akzo become nested groups.</div>';
 html+='</section>'+meetingsHTML;
 // OTHER
 const oClosed=collapsedOutlineGroups.has('sec|other');
 let otherRows='',otherCount=0;
 if(graph){const locs=graph.siblings(null).filter(l=>!isOutlineProject(l.item)&&!outlineSectionCtx.claimed.has(l.item.id));otherCount=locs.filter(l=>!match?.locations||match.locations.has(l.id)).length;if(!oClosed)otherRows=locs.map(l=>row(l.item,0,{location:l})).join('')}
 else{const others=roots.filter(r=>!isOutlineProject(r)&&!outlineSectionCtx.claimed.has(r.id));otherCount=others.filter(shown).length;if(!oClosed)otherRows=others.map(r=>row(r,0)).join('')}
 html+=`<section class="outlineSection" data-section-key="other">${outlineSectionHead('sec|other','Other',otherCount)}${otherRows}</section>`;
 // RECURRING: last, closed until you open it
 const rec=items.filter(i=>isRecurringTodo(i)&&shown(i)&&doneIsVisible(i.status,null,i));
 if(rec.length){
   const rOpen=collapsedOutlineGroups.has('sec|recurring-open');
   html+=`<section class="outlineSection" data-section-key="recurring">${outlineSectionHead('sec|recurring-open','Recurring',rec.length,{inverted:true})}`;
   if(rOpen)for(const [f,lab] of RECURRING_GROUPS){
     const list=rec.filter(i=>i.recurrence.frequency===f).sort((a,b)=>(a.recurrence.interval||1)-(b.recurrence.interval||1)||String(a.title||'').localeCompare(String(b.title||'')));if(!list.length)continue;
     const key='rec|'+f,closed=collapsedOutlineGroups.has(key);
     html+=`<div class="outlineRecurringGroup">${outlineSectionHead(key,lab,list.length,{depth:1})}${closed?'':list.map(i=>sectionRow(row,i,0)).join('')}</div>`;
   }
   html+='</section>';
 }
 return html;
}
function renderOutlineTree(){outlineSectionCtx=null;invalidateInlineHosts();orderInvalidate();const navigationSessions=upcomingItemSessions();locationIndex=null;queueMicrotask(updateOutlinePaneMarker);refreshInlineTodos();paintTargetSelection();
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
   const kids=graph?graph.siblings(location.id):childrenOf(db,i.id),ks=kids;
   const renderChild=(child,depth)=>outlineSectionCtx&&!grouped&&(isOutlineProject(graph?child.item:child)||outlineSectionCtx.claimed?.has((graph?child.item:child).id))?'':row(graph?child.item:child,depth,{grouped,hierarchy,allowed,location:graph?child:undefined});
   if(!shortcut&&i.type==='Todo'&&!doneIsVisible(i.status,null,i))return heading?'':ks.map(k=>renderChild(k,d)).join('');
   if(!shortcut&&!grouped&&outlineHidesTask(i))return ks.map(k=>renderChild(k,d)).join('');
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
   const inOutline=k=>!outlineHidesTask(k.item||k)||(graph?graph.siblings(k.id):childrenOf(db,k.id)).some(inOutline);
   const showArrow=hasDisclosureChild(!grouped&&outlineSectionCtx?.hideTasks?shownKids.filter(inOutline):shownKids),groupArrow=heading&&(!ks.length||showArrow);
   const icons=inlineTodoOutlineMarker(i);
   // A Project reads as a heading for its Todos: no marker, a larger title, and on the right how many of its
   // Todos are done, or Done / Cancelled once it's finished. Its months are in the line under the title.
   const target=i.type==='Todo'&&!!i.target&&!i.heading;
   let targetInfo='';
   if(target){
     const finished=i.status==='Done'||i.status==='Cancelled',{done,total}=projectProgress(i);
     targetInfo=finished?`<span class="outlineTargetState">${esc(i.status)}</span>`:total&&!heading?`<span class="outlineTargetInfo"><span class="outlineTargetProgress" aria-label="${done} of ${total} Tasks done">${done}/${total}</span></span>`:'';
   }else if(!heading){
     const {done,total}=outlineRowProgress(i);
     if(total)targetInfo=`<span class="outlineTargetInfo"><span class="outlineTargetProgress" aria-label="${done} of ${total} Tasks done">${done}/${total}</span></span>`;
   }
   // The line under the title: the date (with the planned dot), Milestone week or Project, before/after signs, then tags.
   const whenHtml=outlineNavigationIndicators(i,navigationSessions),signsHtml=typeof orderOutlineSign!=='function'?'':orderOutlineSign(i);
   const metadata=[
     whenHtml,
     isMilestone(i)?`<span class="outlineMilestone" aria-label="Milestone ${esc(weekLabel(i.milestone.targetWeek))}">${esc(weekLabel(i.milestone.targetWeek))}</span>`:'',
     target?`<span class="outlineTargetMonths" aria-label="Project ${esc(i.target.startMonth)} to ${esc(i.target.endMonth)}">${esc(outlineTargetMonths(i.target))}</span>`:'',
     signsHtml,
     outlineCheckHTML(i),
     !i.heading&&tags.length&&outlineTagsShown()?`<span class="tags">${tags.map(tag=>`<span class="outlineTag">#${esc(tag)}</span>`).join('')}</span>`:'',
     heading?`<span class="targetGroupCount" aria-label="${heading.count} items">${heading.count}</span>`:''
   ].filter(Boolean).join('');
   return `<div class="row ${icons?'hasInlineMarker':''} ${i.heading?'headingRow':''} ${target?'targetRow targetHeadingRow':''} ${followsInactive?'inactiveNoteRow':''} ${current?'currentItem':''} ${grouped?'grouped-row':''} ${outlineDayFilter&&!scheduledGroupingDates(i).includes(outlineDayFilter)&&calendarDatedDay(i)!==outlineDayFilter?'day-context-row':''} ${heading?'targetGroupRow':''} ${current||(graph&&multiLocations.size?multiLocations.has(location.id):multiSelected.size>1&&multiSelected.has(i.id))?'sel':''} ${i.type==='Todo'?statusClass(i.status||'Todo'):''}" data-id="${esc(i.id)}" data-location="${esc(location?.id||i.id)}" data-item-type="${i.type}" draggable="true" tabindex="-1" role="treeitem" aria-level="${visualDepth+1}" aria-selected="${current?'true':'false'}" data-indent="${indent}" data-hierarchy-depth="${visualDepth}" ${groupArrow||showArrow?`aria-expanded="${heading?!heading.collapsed:!collapsed}"`:''}>${groupArrow?`<button type="button" class="targetGroupToggle outlineChevron" data-group-toggle="${esc(heading.key)}" aria-label="${heading.collapsed?'Expand':'Collapse'} Project group" aria-expanded="${!heading.collapsed}">${disclosureIcon(!heading.collapsed)}</button>`:!shortcut&&(!grouped||hierarchy)?(i.heading?`<button type="button" tabindex="-1" class="outlineChevron headingToggle" data-heading-toggle="${esc(i.id)}" aria-label="${collapsed?'Expand':'Collapse'} section" aria-expanded="${!collapsed}">${disclosureIcon(!collapsed)}</button>`:showArrow?disclosureButton(!collapsed,'treeExpand'):'<span class="chevronSpace" aria-hidden="true"></span>'):''}${i.heading||target?'':itemMarker(i,{code:true,outline:true})}${icons}<div class="outlineText"><div class="outlineTitleLine"><span class="title ${cl}">${esc(i.title||'(untitled)')}</span>${targetInfo}${outlineCountBadge(i)}</div>${searching?imageSearchResult(i,$("search").value):''}${metadata?`<div class="outlineMetadata">${metadata}</div>`:''}</div>${link}</div>${heading||(grouped&&!hierarchy)||collapsed?'':ks.map(k=>renderChild(k,i.heading&&!grouped?d:d+1)).join('')}`;
 };
 // Remember how every row was built so one changed row can be rebuilt alone (patchRender).
 const rowArgs=new Map();
 const row=(i,d,opts)=>{rowArgs.set(((opts&&opts.location)||graph?.primary(i))?.id||i.id,[i,d,opts]);return rowRaw(i,d,opts)};
 outlineRowContext={db,row:rowRaw,args:rowArgs,searching,mode:currentGroupBy(),filtersKey:outlineFilterKey()};
 paintPins(row,graph);
 if(dateErr&&!searching){t.innerHTML=`<div class="empty filterError">${esc(dateErr.message)}</div>`;paintRowDepths(t);return}
 if(searching){
   t.innerHTML=rankItems(directMatchedItems().filter(inZoomBranch),parseSearchQuery($('search').value).texts,{stable:true}).flatMap(item=>graph?graph.byItem.get(item.id).filter(location=>!branchZoomRoot||graph.chain(location).some(p=>p.id===branchZoomLocation)).map(location=>row(item,0,{grouped:true,location})):row(item,0,{grouped:true})).join('')||outlineEmptyHTML();
   if(!graph)t.querySelectorAll('.row[data-id]').forEach(r=>{const item=itemById(db,r.dataset.id),path=item?headingContextPath(item):'';const line=r.querySelector('.outlineTitleLine');if(path&&line){const c=document.createElement('div');c.className='searchContext';c.textContent=path;line.after(c)}});
   if(db.planner&&!zoomRootItem())DailyMeetingEditor.search(t,$('search').value.trim());
   paintHierarchy(t,hierarchyViews.outline,row,false);restoreOutlineScroll(t,previousScrollTop);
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
   }).join("")+outlineNewLineHTML():outlineEmptyHTML()+outlineNewLineHTML();
   t.querySelectorAll('[data-indent]').forEach(el=>el.style.paddingLeft=Number(el.dataset.indent)+'px');
   paintHierarchy(t,hierarchyViews.outline,row,false);restoreOutlineScroll(t,previousScrollTop);
   return;
 }
 const roots=zoomRootItem()?[zoomRootItem()]:activeItems(db).filter(x=>!x.parentId).sort((a,b)=>a.order-b.order);
 const useSections=!zoomRootItem()&&outlineSectionsOn()&&!!activeItems(db).length; // an empty library shows its start buttons
 if(useSections){const hideTasks=outlineTasksHidden()&&!outlineTaskFilterActive();outlineSectionCtx={hideTasks,counts:outlineOpenCounts(hideTasks)};t.innerHTML=outlineSectionsHTML(row,roots,filtering,match,graph)}
 else t.innerHTML=(graph?(zoomRootItem()?[graph.nodes.get(branchZoomLocation)||graph.primary(zoomRootItem())]:graph.siblings(null)).map(location=>row(location.item,0,{location})):roots.map(r=>row(r,0))).join("")||outlineEmptyHTML();
 t.insertAdjacentHTML('beforeend',outlineNewLineHTML());
 t.querySelectorAll('[data-indent]').forEach(el=>el.style.paddingLeft=Number(el.dataset.indent)+'px');
 paintHierarchy(t,hierarchyViews.outline,row,false);applyHeadingSections(t);restoreOutlineScroll(t,previousScrollTop);
}
function mondayOf(date){
 const d=new Date(date.getFullYear(),date.getMonth(),date.getDate(),12),off=(d.getDay()+6)%7;d.setDate(d.getDate()-off);return d
}

// Single-row updates: when one item changes but the Outline's structure cannot, rebuild just
// that row from the arguments of the last full redraw. Searches, filters, grouping, zoom,
// linked items, pins and any change in the number of rows all fall back to a full redraw.
let outlineRowContext=null;
function outlineFilterKey(){return JSON.stringify([$('search').value,selectedStatusFilters(),orderReadyFilter(),planFilter(),outlineTasksHidden(),selectedItemTypes(),statusRecurringOnly(),statusNotRecurring(),showDoneItems(),['createdFrom','createdTo','scheduledFrom','scheduledTo'].map(id=>$(id).value),currentGroupBy(),outlineDayFilter,branchZoomRoot,db?.settings?.hideWeekends,db?.settings?.hideRecurring])}
function outlinePatchable({finishingEdit=false}={}){
 const c=outlineRowContext;
 return !!(c&&db&&c.db===db&&!c.searching&&!c.mode&&!db.locations&&!hierarchyViews.outline&&!branchZoomRoot
   &&!$('search').value&&!selectedStatusFilters().length&&!selectedItemTypes().length
   &&c.filtersKey===outlineFilterKey()&&(finishingEdit||!$('tree').querySelector('.inlineEdit')));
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
 fresh.style.paddingLeft=fresh.dataset.indent+'px';fresh.style.setProperty('--hierarchy-depth',outlineRowDepth(fresh)||0);fresh.setAttribute('aria-level',old.getAttribute('aria-level'));old.replaceWith(fresh);return true;
}
// The Calendar only shows items with dates, recurrence, a target or a milestone.
function onCalendar(item){return !!(item&&((item.scheduledDates||[]).length||isRecurringTodo(item)||item.target||isMilestone(item)))}
// A Task's change also changes the count on the Projects around it, whose rows aren't drawn again.
function paintProjectCounts(){
 for(const el of $('tree').querySelectorAll('.outlineTargetProgress')){const item=itemById(db,el.closest('.row')?.dataset.id);if(!item)continue;
   const {done,total}=outlineRowProgress(item),info=el.parentElement;el.textContent=done+'/'+total;el.setAttribute('aria-label',`${done} of ${total} Tasks done`);info.hidden=!total;
   if(!outlineSectionsOn()||currentGroupBy())continue;
   info.parentElement.querySelector('.outlineOpenCount.late')?.remove();
   info.insertAdjacentHTML('afterend',outlineLateBadge(isOutlineProject(item)?ocTodos(projectContents(item)):outlineRootTasks(item)||[]))}
}
function patchRenderFinish(ids){withLookups(paintProjectCounts);window.dailyPlanner?.refresh();if(!editorIsOpen()&&ids.some(id=>onCalendar(itemById(db,id))))renderCalendar();renderStatus();refreshInlineTodos();paintOutlineSelection()}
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
