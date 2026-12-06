"use strict";
// Due dates: one optional deadline per Todo (item.dueDate, YYYY-MM-DD), separate from its scheduled days.
// Repeating Todos have no due date. Declarations only; loaded before the main script runs them.
const DUE_DAY_VISIBLE=3;
const DUE_FLAG_PATH='<path d="M6.5 20.5V4"/><path d="M6.5 4.5h11l-2.6 4 2.6 4H6.5"/>';
let dueSelection=null,dueDraggedId=null;

function canHaveDueDate(item){return !!(item&&item.type==='Todo'&&!item.heading&&!isRecurringTodo(item))}
function dueDateOf(item){return canHaveDueDate(item)&&validDate(item.dueDate)?item.dueDate:null}
function dueDayAfter(ds,n){const d=new Date(ds+'T12:00:00');d.setDate(d.getDate()+n);return iso(d)}
// Flag colour: grey (later), amber (today or tomorrow), red (overdue). Finished Todos show no flag.
function dueState(item){
 const due=dueDateOf(item);if(!due||['Done','Cancelled'].includes(item.status))return null;
 const day=today();return due<day?'overdue':due<=dueDayAfter(day,1)?'soon':'later';
}
function dueLabel(item){
 const due=dueDateOf(item),state=dueState(item);if(!due)return '';
 return (state==='overdue'?'Overdue · ':'')+'Due '+displayDay(due);
}
function dueFlagIcon(){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+DUE_FLAG_PATH+'</svg>'}

// Sets (or, with date null, removes) the due date of several items as one undo step.
function setDueDates(ids,date,{quiet=false}={}){
 if(!db||(date!==null&&!validDate(date)))return false;
 const items=[...new Set(ids)].map(id=>itemById(db,id)).filter(item=>item&&!item.archived);
 const eligible=items.filter(canHaveDueDate),changes=eligible.filter(item=>(item.dueDate||null)!==date);
 if(!changes.length){
   if(!quiet&&items.length&&!eligible.length)toast(items.some(i=>i.type==='Todo')?'Repeating Todos have no due date.':'Only Todos have a due date.');
   return false;
 }
 checkpoint();
 for(const item of changes){if(date)item.dueDate=date;else delete item.dueDate;touch(db,item)}
 if(date===null&&changes.some(i=>i.id===dueSelection))dueSelection=null;
 render();if(editorIsOpen()&&changes.some(i=>i.id===selected))renderDueField(itemById(db,selected));
 if(!quiet)toast(date?`Due ${displayDay(date)}${changes.length>1?` · ${changes.length} Todos`:''}`:'Due date removed');
 return true;
}

// Side panel field, next to Scheduled.
function renderDueField(item){
 const box=$('dueDateBox');if(!box)return;
 const show=canHaveDueDate(item);box.classList.toggle('hidden',!show);
 const text=box.querySelector('.dayFirstText');if(text)text.placeholder='Add date';
 if(show&&document.activeElement!==text)$('dueInput').value=dueDateOf(item)||'';
}
function initDueField(){
 const input=$('dueInput');if(!input)return;
 input.onchange=()=>{
   const item=itemById(db,selected);if(!canHaveDueDate(item))return;
   const value=input.value;if(value&&!validDate(value))return;
   setDueDates([item.id],value||null,{quiet:true});
 };
}

// Library setting: the Calendar's Due strip shows in weeks with due items, always, or never.
function dueStripMode(){const m=db?.settings?.dueStrip;return m==='always'||m==='never'?m:'auto'}
function setDueStripMode(mode){
 if(!db)return;mode=['always','never'].includes(mode)?mode:'auto';if(dueStripMode()===mode)return;
 checkpoint();db.settings=db.settings||{};if(mode==='auto')delete db.settings.dueStrip;else db.settings.dueStrip=mode;markDirty();renderCalendar();
}

// Due Todos by day in [from,to], following the Calendar's filters.
function dueEntriesForRange(from,to){
 const state=calendarSharedFilterState(),map=new Map();
 for(const item of activeItems(db)){
   const due=dueDateOf(item);if(!due||due<from||due>to)continue;
   if(!calendarItemMatchesType(item,state)||!calendarStatusMatches(item,item.status,state))continue;
   if(!map.has(due))map.set(due,[]);map.get(due).push(item);
 }
 for(const list of map.values())list.sort((a,b)=>itemCode(db,a).localeCompare(itemCode(db,b),undefined,{numeric:true}));
 return map;
}
function dueChipHTML(item,ds){
 const label=`${item.title||'(untitled)'} · Due ${displayDay(ds)}`;
 return `<div class="chip todo dueChip ${statusClass(item.status)} ${selected===item.id?'selected':''}" draggable="true" data-due-item="${esc(item.id)}" data-due-date="${ds}" role="button" tabindex="-1" aria-pressed="${item.id===dueSelection}" aria-label="${esc(label)}"><span class="cal-code" data-cal-type="Todo">${itemMarker(item,{outline:true})}<span class="calendarItemTitle">${esc(item.title||'(untitled)')}</span></span></div>`;
}
// The strip under a week's days: a flag in the week-number column, then one box per day.
function dueStripHTML(days,dueByDay,expanded){
 const mode=dueStripMode();if(mode==='never')return '';
 const lists=days.map(d=>inCalendarRangeDate(d)?dueByDay.get(iso(d))||[]:null);
 if(mode==='auto'&&!lists.some(list=>list?.length))return '';
 let h=`<div class="dueFlag" title="Due">${dueFlagIcon()}</div>`;
 days.forEach((d,index)=>{
   const list=lists[index],weekend=d.getDay()===0||d.getDay()===6;
   if(!list){h+=`<div class="dueCell ${weekend?'weekendCell':''}" aria-disabled="true"></div>`;return}
   const ds=iso(d),shown=expanded?list:list.slice(0,DUE_DAY_VISIBLE);
   h+=`<div class="dueCell ${weekend?'weekendCell':''}" data-due-day="${ds}" aria-label="Due ${displayDay(ds)}">${shown.map(item=>dueChipHTML(item,ds)).join('')}${list.length>shown.length?'<span class="hiddenDayItems" aria-label="'+(list.length-shown.length)+' more due">···</span>':''}</div>`;
 });
 return h;
}
function dueOverflow(days,dueByDay){return dueStripMode()!=='never'&&days.some(d=>(dueByDay.get(iso(d))||[]).length>DUE_DAY_VISIBLE)}

// Clicking a due item highlights its scheduled days, as clicking a Milestone highlights its items.
function paintDueSelection(){
 const current=dueSelection&&itemById(db,dueSelection);
 if(!current||current.archived||!dueDateOf(current))dueSelection=null;
 const body=$('calendarBody');if(!body)return;
 body.querySelectorAll('[data-due-item]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.dueItem===dueSelection)));
 body.querySelectorAll('.chip[data-cal-drag-item]').forEach(chip=>{
   const related=!!dueSelection&&chip.dataset.calDragItem===dueSelection;
   chip.classList.toggle('due-related',related);chip.classList.toggle('due-unrelated',!!dueSelection&&!related);
 });
}
function selectDueItem(id){
 dueSelection=dueSelection===id?null:id;
 if(dueSelection&&milestoneSelection){milestoneSelection=null;paintMilestoneSelection()}
 selectAndReveal(id);paintDueSelection();
}
// Outline flag: show the item's due day in the Calendar and highlight it there.
function showItemDue(item){
 const due=dueDateOf(item);if(!due)return;
 if(editorIsOpen())flushPendingInputs();
 dueSelection=item.id;milestoneSelection=null;calendarSelectionDate=due;
 if(dueStripMode()==='never')toast('The Due strip is off in Settings → Calendar.');
 jumpToDate(due);focusPane('calendar');
 requestAnimationFrame(()=>{
   const chip=$('calendarBody').querySelector(`[data-due-item="${CSS.escape(item.id)}"][data-due-date="${due}"]`);
   const row=chip?.closest('.weekrow')||$('calendarBody').querySelector(`.day[data-date="${due}"]`)?.closest('.weekrow');
   row?.scrollIntoView({block:'center'});paintDueSelection();flashNavigationElement(chip);
 });
}

// A Todo dropped on a week number becomes a Milestone in that week (a Target stops being one).
function makeMilestonesInWeek(ids,weekMonday){
 const week=isoWeekKey(weekMonday);if(!db||!validMilestone({targetWeek:week}))return false;
 const items=[...new Set(ids)].map(id=>itemById(db,id)).filter(item=>item&&!item.archived);
 const todos=items.filter(item=>item.type==='Todo'&&!item.heading),changes=todos.filter(item=>item.milestone?.targetWeek!==week||item.target);
 if(!changes.length){if(items.length&&!todos.length)toast('Only Todos can be Milestones.');return false}
 checkpoint();
 for(const item of changes){item.milestone={targetWeek:week};item.target=null;touch(db,item)}
 selected=changes[0].id;render();
 if(editorIsOpen()&&changes.some(i=>i.id===selected))renderPlanControls(itemById(db,selected));
 toast(`${changes.length===1?'Milestone':changes.length+' Milestones'} in ${weekLabel(week)}`);
 return true;
}

// Drag state shared by native drags (Outline rows, Calendar chips, due items).
function draggedCalendarIds(){
 if(dueDraggedId)return [dueDraggedId];
 if(calendarDraggedItemId)return [calendarDraggedItemId];
 if(draggedItemId)return draggedItemIds.length?[...draggedItemIds]:[draggedItemId];
 return [];
}
function clearDueDrag(){dueDraggedId=null;document.querySelectorAll('#calendarBody .drop-target').forEach(x=>x.classList.remove('drop-target'))}
function bindDueStripInteractions(w){
 w.querySelectorAll('[data-due-item]').forEach(chip=>{
   const id=chip.dataset.dueItem;
   bindCalendarTooltip(chip,()=>chip.getAttribute('aria-label'));
   chip.onclick=ev=>{if(ev.target.closest('.itemMarker'))return;ev.stopPropagation();selectDueItem(id)};
   chip.ondblclick=ev=>{if(ev.target.closest('.itemMarker'))return;ev.preventDefault();ev.stopPropagation();openSelectedInFullEditor(id)};
   chip.oncontextmenu=ev=>{if(!ev.defaultPrevented)itemMenu(ev,itemById(db,id),{inCalendar:true,removeDate:false})};
   chip.onkeydown=ev=>{if(ev.key==='Escape'&&dueSelection){ev.preventDefault();ev.stopPropagation();dueSelection=null;paintDueSelection();return}if(ev.key===' '||ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();ev.stopPropagation();if(ev.key==='Enter')openSelectedInFullEditor(id);else selectDueItem(id)}else itemKeys(ev,chip,id)};
   chip.ondragstart=ev=>{
     ev.stopPropagation();dueDraggedId=id;draggedItemId=id;draggedItemIds=[];chip.classList.add('dragging-calendar');
     if(ev.dataTransfer){ev.dataTransfer.effectAllowed='all';ev.dataTransfer.setData('application/x-ytnh-due-item',id);ev.dataTransfer.setData('text/plain',id)}
   };
   chip.ondragend=()=>{chip.classList.remove('dragging-calendar');draggedItemId=null;clearDueDrag()};
 });
 const accept=ev=>dueDraggedId||calendarDraggedItemId||draggedItemId;
 w.querySelectorAll('.dueCell[data-due-day]').forEach(cell=>{
   cell.ondragenter=cell.ondragover=ev=>{if(!accept(ev))return;ev.preventDefault();ev.stopPropagation();if(ev.dataTransfer)ev.dataTransfer.dropEffect='move';cell.classList.add('drop-target')};
   cell.ondragleave=ev=>{if(!cell.contains(ev.relatedTarget))cell.classList.remove('drop-target')};
   cell.ondrop=ev=>{
     if(!accept(ev))return;ev.preventDefault();ev.stopPropagation();cell.classList.remove('drop-target');
     const ids=draggedCalendarIds();clearDueDrag();draggedItemId=null;draggedItemIds=[];calendarDraggedItemId=null;calendarDraggedFromDate=null;
     if(ids.length)setDueDates(ids,cell.dataset.dueDay);
   };
 });
 w.querySelectorAll('.weekrow[data-week]>.weeknum').forEach(box=>{
   const week=box.parentElement.dataset.week;
   box.ondragenter=box.ondragover=ev=>{if(milestoneDraggedId||!accept(ev))return;ev.preventDefault();ev.stopPropagation();if(ev.dataTransfer)ev.dataTransfer.dropEffect='move';box.classList.add('drop-target')};
   box.ondragleave=ev=>{if(!box.contains(ev.relatedTarget))box.classList.remove('drop-target')};
   box.ondrop=ev=>{
     if(milestoneDraggedId||!accept(ev))return;ev.preventDefault();ev.stopPropagation();box.classList.remove('drop-target');
     const ids=draggedCalendarIds();clearDueDrag();draggedItemId=null;draggedItemIds=[];calendarDraggedItemId=null;calendarDraggedFromDate=null;
     if(ids.length)makeMilestonesInWeek(ids,week);
   };
 });
 // Clicking a Milestone replaces a due selection, and the other way round.
 w.querySelectorAll('[data-milestone-id]').forEach(b=>b.addEventListener('click',()=>{if(dueSelection){dueSelection=null;paintDueSelection()}}));
 paintDueSelection();
}
