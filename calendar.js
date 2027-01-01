"use strict";
// Calendar: item statuses from the calendar, postponing, and drawing weeks and years.
// Declarations only; loaded before the main script.
let calendarSingleClickTimer=null;
let calendarDraggedItemId=null;
let calendarDraggedFromDate=null;

function setOccurrenceCalendarStatus(item,date,status){
 if(!item||item.type!=="Todo"||!date)return;
 checkpoint();
 setOccurrenceStatus(item,date,status);
 renderCalendar();
}

function unfinishedForDay(day){
 const active=status=>status==='Todo'||status==='Waiting for';
 return activeItems(db).filter(item=>item.type==='Todo'&&active(item.status)).flatMap(item=>{
   const explicit=item.scheduledDates.includes(day),occurs=isRecurringTodo(item)&&occurrenceDates(item,day,day).length>0;
   const origins=occurs
     ?occurrenceOrigins(item,day).filter(origin=>active(item.occurrenceStates[origin]||'Todo')):[];
   return (origins.length||explicit&&!occurs)?[{item,explicit,origins}]:[];
 });
}
// Where unfinished Tasks of a day go: the next day the Calendar shows, and never a day that has passed.
function nextPlanningDay(day){
 const weekend=ds=>[0,6].includes(new Date(ds+'T12:00:00').getDay());
 let next=whenShift(day,1);if(next<today())next=today();while(weekendsHidden()&&weekend(next))next=whenShift(next,1);return next;
}
function postponeUnfinished(day,entries,dest=nextPlanningDay(day)){
 if(!entries.length)return;
 const ask=orderDateWatch(entries.map(e=>e.item.id));checkpoint();
 for(const {item,explicit,origins} of entries){
   if(explicit)item.scheduledDates=[...new Set(item.scheduledDates.map(d=>d===day?dest:d))].sort();
   if(origins.length){item.occurrencePostponements??={};for(const origin of origins)item.occurrencePostponements[origin]=dest}
   touch(db,item);
 }
 render();ask();
}
function planningDayName(ds){const t=today(),name=ocDay(ds);return ds===t?'today ('+name+')':ds===whenShift(t,1)?'tomorrow ('+name+')':name}
function offerPostponement(day=today()){
 const entries=unfinishedForDay(day),dest=nextPlanningDay(day),from=planningDayName(day),to=planningDayName(dest);
 if(!entries.length)return toast('No unfinished Tasks on '+from+'.');
 const repeating=entries.filter(e=>e.origins.length).length,n=entries.length;
 modal('Move unfinished Tasks?',`Move ${n} unfinished Task${n===1?'':'s'} from ${from} to ${to}?${repeating?` ${repeating===n?(n===1?'It repeats: only this time moves.':'They repeat: only this time moves.'):repeating+' of them repeat'+(repeating===1?'s':'')+': only this time moves.'}`:''}`,'Move',()=>{
   postponeUnfinished(day,unfinishedForDay(day),dest);toast(`${n} Task${n===1?'':'s'} moved to ${to}.`);
 });
}
// Right-click on the Calendar: new items on a day, due on a day or as a week's Milestone, plus the day's tools.
// New items go at the end of the Outline (inside the zoomed branch when zoomed) and start with their title.
function createFromCalendar(type,setup,message){
 if(!db)return;selected=branchZoomRoot||null;selectedLocation=null;
 quickCreateRoot(type,{setup,message});
}
function shortDay(ds){return new Date(ds+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short'})}
function calendarMenuChoices(target){
 const week=target.closest('.weekrow[data-week]>.weeknum'),day=target.closest('.day[data-date]:not(.out-of-range)');
 const dueNew=ds=>['New Task due '+shortDay(ds),()=>createFromCalendar('Todo',i=>{i.dueDate=ds},'Task created, due '+displayDay(ds))];
 if(week){
   const key=week.parentElement.dataset.week,label=weekLabel(isoWeekKey(key)),toggle=week.querySelector('[data-expand-week]');
   return [['New Milestone in '+label.replace(/ \d{4}$/,''),()=>createFromCalendar('Todo',i=>{i.milestone={targetWeek:isoWeekKey(key)}},'Milestone created for '+label)],
     ...(toggle?[[toggle.title,()=>toggle.click()]]:[])];
 }
 if(day){
   const ds=day.dataset.date;
   return [['New Task on '+shortDay(ds),()=>createFromCalendar('Todo',i=>{i.scheduledDates=[ds]},'Task created on '+displayDay(ds))],
     ['New Note on '+shortDay(ds),()=>createFromCalendar('Note',i=>{i.scheduledDates=[ds]},'Note created on '+displayDay(ds))],
     dueNew(ds),'-',
     ['Show this day in Outline',()=>filterOutlineDay(ds)],['Move unfinished to '+shortDay(nextPlanningDay(ds))+'…',()=>offerPostponement(ds)]];
 }
 return [['Move today’s unfinished to '+shortDay(nextPlanningDay(today()))+'…',()=>offerPostponement()]];
}
function initCalendarPlanningMenu(){
 $('calendarBody').addEventListener('contextmenu',e=>{
   if(!db||calendarMode!=='weeks'||e.defaultPrevented)return;
   e.preventDefault();DailyPlanner.popup(e.clientX,e.clientY,calendarMenuChoices(e.target),$('calendarBody'));
 });
}
function scheduleDroppedItems(ids,date,{add=false}={}){
 if(!db||!validDate(date))return false;
 const changes=[...new Set(ids)].map(id=>itemById(db,id)).filter(item=>item&&!item.archived).map(item=>{
   const dates=add?[...new Set([...(item.scheduledDates||[]),date])].sort():[date];
   return {item,dates};
 }).filter(({item,dates})=>JSON.stringify(item.scheduledDates||[])!==JSON.stringify(dates));
 if(!changes.length)return false;
 const ask=orderDateWatch(changes.map(c=>c.item.id));checkpoint();
 for(const {item,dates} of changes){item.scheduledDates=dates;touch(db,item)}
 render();showCalendar();
 toast(`${add?'Added date for':'Scheduled'} ${changes.length} item${changes.length===1?'':'s'} on ${date}`);ask();
 return true;
}
function moveScheduledDate(item,fromDate,toDate,{add=false}={}){
 if(!item||fromDate===toDate||!(item.scheduledDates||[]).includes(fromDate))return false;
 return scheduleDroppedItems([item.id],toDate,{add});
}

function bindCalendarTooltip(element,label){
 let timer;
 const hide=()=>{clearTimeout(timer);document.getElementById('calendarTooltip')?.remove();element.removeAttribute('aria-describedby')};
 element.onmouseenter=()=>{hide();timer=setTimeout(()=>{
   const message=element.isConnected&&label();if(!message)return;
   const tip=document.createElement('div');tip.id='calendarTooltip';tip.className='calendarTooltip';tip.role='tooltip';tip.textContent=message;document.body.append(tip);element.setAttribute('aria-describedby',tip.id);
   const r=element.getBoundingClientRect();tip.style.left=Math.max(8,Math.min(r.left,innerWidth-tip.offsetWidth-8))+'px';tip.style.top=Math.max(8,Math.min(r.bottom+6,innerHeight-tip.offsetHeight-8))+'px';
 },1000)};
 element.onmouseleave=hide;element.onmousedown=hide;element.onblur=hide;
}
function datedNoteHint(el){toast(`Not scheduled: shown by its ${el.dataset.calDated==='created'?'created':'modified'} date. Drag it to a day to schedule it.`)}
function bindCalendarInteractions(w){
 w.querySelectorAll('.chip[data-cal-drag-item]').forEach(chip=>bindCalendarTooltip(chip,()=>itemById(db,chip.dataset.calDragItem)?.title||''));
 w.querySelectorAll("[data-cal-item]").forEach(el=>{
   // Title: select and reveal; the marker (handled app-wide) is the only way to change status.
   el.onclick=ev=>{ev.stopPropagation();selectAndReveal(el.dataset.calItem)};

   el.ondblclick=ev=>{
     ev.preventDefault();ev.stopPropagation();
     if(calendarSingleClickTimer){clearTimeout(calendarSingleClickTimer);calendarSingleClickTimer=null}
     const item=itemById(db,el.dataset.calItem);if(!item)return;
     openSelectedInFullEditor(item.id);
   };

   // #55: a middle-click on an item in the Calendar removes that date (Undo brings it back).
   el.onmousedown=ev=>{if(ev.button===1)ev.preventDefault()};
   el.onauxclick=ev=>{if(ev.button!==1)return;ev.preventDefault();ev.stopPropagation();if(ev.target.closest('.itemMarker'))return;if(el.dataset.calDated){datedNoteHint(el);return}unscheduleExplicit(itemById(db,el.dataset.calItem),el.dataset.calDate)};
   el.oncontextmenu=ev=>itemMenu(ev,itemById(db,el.dataset.calItem),{date:el.dataset.calDate,inCalendar:true,removeDate:!el.dataset.calDated});
   // Keyboard, as in the Outline: Up/Down select the day's items (and show them in the Outline), Space marks
   // a Todo done, Enter opens, the menu key shows the item menu and Escape returns to the day.
   el.onkeydown=ev=>{
     if(ev.ctrlKey||ev.metaKey||ev.altKey)return;
     const items=[...el.closest('.day').querySelectorAll('[data-cal-item]')],index=items.indexOf(el);
     if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){const next=items[index+(ev.key==='ArrowDown'?1:-1)];if(next)focusCalendarItem(next.dataset.calItem,next.dataset.calDate,{reveal:true})}
     else if(ev.key===' '){const marker=el.querySelector('.itemMarker');if(marker&&el.dataset.calType==='Todo'){markerAction(marker);focusCalendarItem(el.dataset.calItem,el.dataset.calDate)}}
     else if(ev.key==='Escape'){activePane='calendar';$('calendarBody').focus({preventScroll:true})}
     else if((ev.key==='Delete'||ev.key==='Backspace')&&el.dataset.calDated)datedNoteHint(el);
     else if(ev.key==='Delete'||ev.key==='Backspace'){const date=el.dataset.calDate;if(unscheduleExplicit(itemById(db,el.dataset.calItem),date)!==false){activePane='calendar';focusCalendarItem(null,date)||$('calendarBody').focus({preventScroll:true})}}
     else{itemKeys(ev,el,el.dataset.calItem,{date:el.dataset.calDate});return}
     ev.preventDefault();ev.stopPropagation();
   };
   el.onfocus=()=>{activePane='calendar'};
 });

 w.querySelectorAll("[data-occ-item]").forEach(e=>e.onclick=ev=>{
   ev.stopPropagation();
   const i=itemById(db,e.dataset.occItem);
   if(i)openOccurrenceStatus(i,e.dataset.occ)
 });

 w.querySelectorAll('.chip[data-cal-drag-item]').forEach(chip=>chip.oncontextmenu=ev=>itemMenu(ev,itemById(db,chip.dataset.calDragItem),{date:chip.dataset.calDragDate,inCalendar:true,removeDate:!chip.dataset.calDated}));
 // Calendar item drag source: only explicit scheduled dates can be moved.
 w.querySelectorAll('.chip[draggable="true"][data-cal-drag-item]').forEach(chip=>{
   chip.ondragstart=ev=>{
     const id=chip.dataset.calDragItem,from=chip.dataset.calDragDate;
     if(!id||!from)return;
     // #57: a Note shown by its created/modified date isn't scheduled; dropping it on a day schedules it.
     if(chip.dataset.calDated){draggedItemId=id;draggedItemIds=[];chip.classList.add("dragging-calendar");if(ev.dataTransfer){ev.dataTransfer.effectAllowed="all";ev.dataTransfer.setData("text/plain",id)}return}
     calendarDraggedItemId=id;calendarDraggedFromDate=from;
     chip.classList.add("dragging-calendar");
     if(ev.dataTransfer){
       ev.dataTransfer.effectAllowed="all";
       ev.dataTransfer.setData("application/x-local-calendar-item",JSON.stringify({id,from}));
       ev.dataTransfer.setData("text/plain",id);
     }
   };
   chip.ondragend=()=>{
     chip.classList.remove("dragging-calendar");if(chip.dataset.calDated)draggedItemId=null;
     calendarDraggedItemId=null;calendarDraggedFromDate=null;
     document.querySelectorAll(".day.drop-target").forEach(x=>x.classList.remove("drop-target"));
   };
 });

 // A click selects a day; a double-click (or Enter) filters the Outline to it. While the filter is on,
 // it follows the selected day.
 w.querySelectorAll("[data-date]").forEach(e=>{
   e.onclick=ev=>{
     if(ev.target.closest("[data-cal-item],[data-occ-item],[data-expand-week]"))return;
     if((ev.ctrlKey||ev.metaKey)&&(selected||multiSelected.size)){calendarCursorDate=e.dataset.date;window.dailyPlanner?.follow(e.dataset.date);scheduleOn(e.dataset.date,{stayCalendar:true})}
     else selectCalendarDay(e.dataset.date);
   };
   e.ondblclick=ev=>{if(ev.target.closest("[data-cal-item],[data-occ-item],[data-expand-week]"))return;ev.preventDefault();filterOutlineDay(e.dataset.date)};
 });

 w.querySelectorAll(".day[data-date]").forEach(day=>{
   day.ondragenter=ev=>{
     if(draggedItemId||calendarDraggedItemId){ev.preventDefault();if(ev.dataTransfer)ev.dataTransfer.dropEffect=calendarDropAddsDate(ev)?"copy":"move";day.classList.add("drop-target")}
   };
   day.ondragover=ev=>{
     if(draggedItemId||calendarDraggedItemId){
       ev.preventDefault();
       if(ev.dataTransfer)ev.dataTransfer.dropEffect=calendarDropAddsDate(ev)?"copy":"move";
       day.classList.add("drop-target")
     }
   };
   day.ondragleave=ev=>{
     if(!day.contains(ev.relatedTarget))day.classList.remove("drop-target")
   };
   day.ondrop=ev=>{
     ev.preventDefault();ev.stopPropagation();day.classList.remove("drop-target");
     const targetDate=day.dataset.date;
     if(calendarDropSetsDue(ev)){
       const ids=draggedCalendarIds();clearDueDrag();draggedItemId=null;draggedItemIds=[];calendarDraggedItemId=null;calendarDraggedFromDate=null;
       if(ids.length)setDueDates(ids,targetDate);
       return;
     }
     // A due Todo dragged to another day moves its due date there.
     if(dueDraggedId){const id=dueDraggedId;clearDueDrag();draggedItemId=null;selected=id;setDueDates([id],targetDate);return}

     if(calendarDraggedItemId&&calendarDraggedFromDate){
       const item=itemById(db,calendarDraggedItemId);
       moveScheduledDate(item,calendarDraggedFromDate,targetDate,{add:calendarDropAddsDate(ev)});
       calendarDraggedItemId=null;calendarDraggedFromDate=null;
       return;
     }

     const id=draggedItemId||(ev.dataTransfer&&ev.dataTransfer.getData("text/plain"));
     if(!id)return;
     selected=id;scheduleDroppedItems(draggedItemIds.length?draggedItemIds:[id],targetDate,{add:calendarDropAddsDate(ev)});draggedItemId=null;draggedItemIds=[]
   };
 })
}
// Drawn while the editor covers the Calendar there is nothing to scroll: it happens when the Calendar is shown.
let centerWeekWhenShown=false;
function centerCurrentWeekRow({now=false}={}){
 const row=$("calendarBody")?.querySelector(".weekrow.current-week");
 centerWeekWhenShown=!!row&&!row.getClientRects().length;
 if(!row||centerWeekWhenShown)return;
 // Calm pass: last week is the first row, so the eye lands on now and what's next (not five past weeks).
 const center=()=>{const body=$("calendarBody"),prev=row.previousElementSibling?.classList.contains("weekrow")?row.previousElementSibling:row,head=body.querySelector(".weekheader");
   const delta=prev.getBoundingClientRect().top-(head?head.getBoundingClientRect().bottom:body.getBoundingClientRect().top);
   // Short rows: the drawn weeks can end before last week reaches the top. Room is added below the last week.
   const short=body.scrollTop+delta-(body.scrollHeight-body.clientHeight);
   // (kept on #calendarBody, so it lasts when the weeks are drawn again)
   if(short>0)body.style.setProperty('--week-tail',((parseFloat(body.style.getPropertyValue('--week-tail'))||0)+Math.ceil(short))+'px');
   body.scrollTop+=delta};
 if(now)center();else requestAnimationFrame(center);
}

// A collapsed week shows at most this many items per day; the rest appear when the week is expanded.
const CALENDAR_DAY_VISIBLE=5;

// "Weekends hidden · 2 items · Show" in the Calendar's head, only when hidden days hold something from today on.
function paintWeekendHint(classes,count){
 const b=$('weekendHint');if(!b)return;
 const on=!!classes?.contains('hide-weekends')&&count>0;b.hidden=!on;$('calendarControls').classList.toggle('weekendHintOn',on);if(!on)return;
 const day=classes.contains('today-sat')?'Sundays':classes.contains('today-sun')?'Saturdays':'Weekends';
 b.innerHTML=`<span class="hintLong">${day} hidden · ${count} ${count===1?'item':'items'}</span><span class="hintShort">${count} hidden</span> · <strong>Show</strong>`;b.title=`${day} are hidden and hold ${count} ${count===1?'item':'items'} from today on. Click to show weekends.`;
}
function renderWeekCalendar(w){
 const state=calendarSharedFilterState(),milestonesByWeek=new Map();
 for(const item of activeItems(db))if(isMilestone(item)&&calendarItemMatchesType(item,state)&&calendarStatusMatches(item,item.status,state)){
   const key=item.milestone.targetWeek;if(!milestonesByWeek.has(key))milestonesByWeek.set(key,[]);milestonesByWeek.get(key).push(item);
 }
 const days=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"],anchor=clampCalendarDate(weekAnchor),start=weekWindowStart(anchor);
 const lastDay=new Date(start);lastDay.setDate(start.getDate()+21*7-1);const dueByDay=dueStripMode()==='never'?new Map():dueEntriesForRange(iso(start),iso(lastDay));
 const inWindow=today()>=iso(start)&&today()<=iso(lastDay),hiddenItems=new Set();
 const hides=ds=>isWeekendDateString(ds)&&!(inWindow&&!weekendDayHidden(new Date(ds+'T12:00:00')));
 let h=`<div class="weekview ${weekendsHidden()&&!(selected&&calendarSelectionDate&&hides(calendarSelectionDate))&&!(calendarNavigationReveal?.owner===db&&calendarNavigationReveal.date===calendarCursorDate&&hides(calendarCursorDate))?"hide-weekends"+(inWindow&&[0,6].includes(new Date().getDay())?" today-"+(new Date().getDay()?"sat":"sun"):""):""}"><div class="weekheader"><div>Week</div>${days.map(x=>`<div>${x}</div>`).join("")}</div>`;
 for(let widx=0;widx<21;widx++){
   const mon=new Date(start);mon.setDate(start.getDate()+widx*7);const key=iso(mon),expanded=expandedWeeks.has(key),dayData=[];
   let total=0;
   for(let j=0;j<7;j++){const d=new Date(mon);d.setDate(mon.getDate()+j);const entries=inCalendarRangeDate(d)?dayEntriesWithDue(iso(d),dueByDay):[];dayData.push({d,entries});total+=entries.length;if((j>4)&&weekendsHidden()&&(!inWindow||weekendDayHidden(d))&&iso(d)>=today())for(const x of entries)hiddenItems.add((x.item||x).id)}
   const overflow=dayData.some(x=>x.entries.length>CALENDAR_DAY_VISIBLE);
   const milestoneWeek=isoWeekKey(key),milestones=milestonesByWeek.get(milestoneWeek)||[];
   const currentWeekKey=iso(mondayOf(new Date()));h+=`<div class="weekrow ${milestones.length?"has-milestones":""} ${expanded?"expanded":""} ${key===currentWeekKey?"current-week":""}" data-week="${key}"><div class="weeknum weekcontrol"><strong>${isoWeek(mon)}</strong><span class="weekMore">${isoWeek(mon)===1?`<small class="weekYear">${new Date(mon.getFullYear(),mon.getMonth(),mon.getDate()+3).getFullYear()}</small>`:""}${overflow?`<button data-expand-week="${key}" aria-label="${expanded?"Collapse":"Expand"} busy week" title="${expanded?"Show fewer items":"Show all items this week"}">${expanded?"−":"+"}</button>`:""}</span></div>`;
   dayData.forEach(({d,entries},idx)=>{
     const shown=expanded?entries:entries.slice(0,CALENDAR_DAY_VISIBLE),hidden=entries.length-shown.length;
     h+=calendarDayHTML(d,{entries:shown,limit:Infinity,hiddenCount:hidden,weekKey:key,showMonth:widx===0}) // the month only where it changes (and on the first row)
   });
   h+=milestoneStripHTML(milestoneWeek,milestones)+"</div>"
 }
 w.innerHTML=h+"</div>";
 paintWeekendHint(w.querySelector('.weekview').classList,hiddenItems.size);
 $("weeksEarlier").disabled=anchor<=CAL_MIN_DATE;
 $("weeksLater").disabled=anchor>=CAL_MAX_DATE;
 $("weeksEarlier").onclick=()=>{const d=new Date(anchor);d.setDate(d.getDate()-10*7);weekAnchor=clampCalendarDate(d);calendarCursorDate=iso(weekAnchor);$("jumpDate").value=calendarCursorDate;renderCalendar()};
 $("weeksLater").onclick=()=>{const d=new Date(anchor);d.setDate(d.getDate()+10*7);weekAnchor=clampCalendarDate(d);calendarCursorDate=iso(weekAnchor);$("jumpDate").value=calendarCursorDate;renderCalendar()};
 w.querySelectorAll("[data-expand-week]").forEach(b=>b.onclick=ev=>{ev.stopPropagation();const k=b.dataset.expandWeek;expandedWeeks.has(k)?expandedWeeks.delete(k):expandedWeeks.add(k);renderCalendar()});
 bindCalendarInteractions(w);bindMilestoneInteractions(w);bindDueStripInteractions(w)
}
function assignTargetLanes(items){
 const lanes=new Map(),ends=[];
 const sorted=items.filter(i=>i.type==='Todo'&&i.target).sort((a,b)=>
   a.target.startMonth.localeCompare(b.target.startMonth)||a.target.endMonth.localeCompare(b.target.endMonth)||a.id.localeCompare(b.id));
 for(const item of sorted){
   let lane=ends.findIndex(end=>end<item.target.startMonth);
   if(lane<0)lane=ends.length;
   ends[lane]=item.target.endMonth;
   lanes.set(item.id,lane);
 }
 return lanes;
}
function targetSegmentsForYear(items,year,laneMap=assignTargetLanes(items)){
 const start=String(year).padStart(4,'0')+'-01',end=String(year).padStart(4,'0')+'-12';
 const segments=[];
 let lanes=1;
 for(const item of items){
   const target=item.target;
   if(!laneMap.has(item.id)||target.startMonth>end||target.endMonth<start)continue;
   const fromPrevious=target.startMonth<start,intoNext=target.endMonth>end,lane=laneMap.get(item.id);
   segments.push({item,lane,fromPrevious,intoNext,start:fromPrevious?1:Number(target.startMonth.slice(5)),end:intoNext?12:Number(target.endMonth.slice(5))});
   lanes=Math.max(lanes,lane+1);
 }
 segments.sort((a,b)=>a.start-b.start||a.lane-b.lane||a.item.id.localeCompare(b.item.id));
 return {segments,lanes};
}
function yearsFilteredTargets(){
 // Calendar's item-level predicate deliberately excludes scheduled-date ranges.
 const state=calendarSharedFilterState();return activeItems(db).filter(i=>i.type==='Todo'&&i.target&&calendarItemMatchesType(i,state)&&calendarStatusMatches(i,i.status,state));
}
function setYearsPage(year){yearsPageStart=Math.max(1,Math.min(9995,year));renderCalendar();focusPane('calendar')}
// Milestones are small diamonds along the bar's lower edge, at their week (filled when done).
function barMilestonesHTML(list,year,start,end){
 return list.map(m=>{
   const d=new Date(milestoneMonday(m.milestone.targetWeek)+'T12:00:00');d.setDate(d.getDate()+3);if(d.getFullYear()!==year)return '';
   const at=(d.getMonth()+(d.getDate()-1)/new Date(year,d.getMonth()+1,0).getDate()-(start-1))/(end-start+1);
   return at<0||at>1?'':`<i class="barMilestone${m.status==='Done'?' done':''}" data-at="${at.toFixed(4)}" title="${esc((m.title||'(untitled)')+' · '+weekLabel(m.milestone.targetWeek)+(m.status==='Done'?' · Done':''))}"></i>`;
 }).join('');
}
function renderYearsCalendar(w){
 const targets=yearsFilteredTargets().filter(i=>i.target.startMonth<=String(yearsPageStart+4).padStart(4,'0')+'-12'&&i.target.endMonth>=String(yearsPageStart).padStart(4,'0')+'-01');
 const laneMap=assignTargetLanes(targets),counts=new Map(targets.map(item=>[item.id,projectProgress(item)])),months=Array.from({length:12},(_,m)=>shortMonthName(new Date(2026,m,1)));
 w.innerHTML=`<div class="yearsScroll"><div class="yearsGrid"><div class="yearsMonths"><span>Year</span><div>${months.map(m=>`<span>${esc(m)}</span>`).join('')}</div></div>${Array.from({length:5},(_,offset)=>{
   const year=yearsPageStart+offset,{segments,lanes}=targetSegmentsForYear(targets,year,laneMap);
   return `<section class="targetYear" data-year="${year}"><h3>${year}</h3><div class="targetLanes" data-lanes="${lanes}">${segments.map(({item,start,end,lane,fromPrevious,intoNext})=>{
     const count=counts.get(item.id),overdue=targetOverdue(item),label=`${item.title||'(untitled)'} · ${outlineTargetRange(item.target)}${overdue?' · Late project':''}${count.total?` · ${count.done} of ${count.total} Tasks done`:''}${count.milestones.length?` · ${count.milestones.filter(x=>x.status==='Done').length} of ${count.milestones.length} milestones done`:''}`;
     return `<button type="button" class="targetBar ${fromPrevious?'continues-in':''} ${intoNext?'continues-out':''} ${statusClass(item.status)} ${overdue?'targetOverdue':''}" data-target-id="${esc(item.id)}" data-selected="${selected===item.id||multiSelected.has(item.id)}" data-start-month="${start}" data-end-month="${end}" data-lane="${lane}" aria-label="${esc(label)}" title="${esc(label)}">${itemMarker(item,{nested:true})}<span>${overdue?'⚑ ':''}${esc(item.title||'(untitled)')}</span>${count.total?`<span class="projectCount" aria-hidden="true">${count.done}/${count.total}</span>`:''}${barMilestonesHTML(count.milestones,year,start,end)}</button>`;
   }).join('')}</div></section>`;
 }).join('')}</div></div>`;
 // CSSOM preserves dynamic layout under the desktop Content Security Policy.
 w.querySelectorAll('.targetLanes').forEach(el=>{el.style.gridTemplateRows=`repeat(${Number(el.dataset.lanes)},32px)`});
 w.querySelectorAll('.barMilestone').forEach(el=>{el.style.left=Number(el.dataset.at)*100+'%'});
 w.querySelectorAll('.targetBar').forEach(el=>{el.style.gridColumn=`${Number(el.dataset.startMonth)} / ${Number(el.dataset.endMonth)+1}`;el.style.gridRow=String(Number(el.dataset.lane)+1)});
 $('yearsPrevious').onclick=()=>setYearsPage(yearsPageStart-1);$('yearsNext').onclick=()=>setYearsPage(yearsPageStart+1); // #37: one year per click; Page Up/Down move five
 w.querySelectorAll('[data-target-id]').forEach(button=>{button.onclick=e=>{e.stopPropagation();selectAndReveal(button.dataset.targetId)};button.ondblclick=()=>openSelectedInFullEditor(button.dataset.targetId);button.oncontextmenu=e=>itemMenu(e,itemById(db,button.dataset.targetId));button.onkeydown=e=>{itemKeys(e,button,button.dataset.targetId)}});
}
function updateCalendarModeControls(){
 if(calendarMode!=='weeks')paintWeekendHint(null,0);
 if(calendarMode!=='board')delete $('calendarBody').dataset.boardShown;
 for(const [id,mode] of [['weekMode','weeks'],['yearsMode','years'],['boardMode','board']])$(id).classList.toggle('primary',calendarMode===mode);if($('boardFocusToggle'))$('boardFocusToggle').hidden=calendarMode!=='board';
 $('weeksNavigation').classList.toggle('hidden',calendarMode!=='weeks');$('today').classList.toggle('hidden',calendarMode==='board');$('yearsNavigation').classList.toggle('hidden',calendarMode!=='years');
 $('yearsPrevious').disabled=yearsPageStart<=1;$('yearsNext').disabled=yearsPageStart>=9995;
 $('jumpDate').classList.toggle('hidden',calendarMode!=='weeks');{const label=calendarMode==='years'?'This year':'Today';$('today').setAttribute('aria-label',label);$('today').title=label+(IS_MAC?' (⌥⇧T)':' (Alt+Shift+T)')}
 $('calendarPeriodTitle').disabled=calendarMode!=='weeks';
}
let renderedCalendarMode=null;
function renderCalendar(){
 const pane=$("calendarBody");
 if(calendarMode!=='board'&&typeof boardFocus!=='undefined'&&boardFocus)setBoardFocus(false);if(calendarMode!=='board'&&typeof renderBoardPanel==='function')renderBoardPanel();
 if(renderedCalendarMode&&renderedCalendarMode!==calendarMode){pane.classList.remove('viewEnter');void pane.offsetWidth;pane.classList.add('viewEnter')}
 // Back to the Calendar from the Board or Projects: it opens with last week as the first row, as at start.
 const entering=calendarMode==='weeks'&&renderedCalendarMode!==calendarMode;
 renderedCalendarMode=calendarMode;
 // The Daily Planner stays open from view to view (not in the board's Focus Mode, which gives the board the window).
 if(!editorIsOpen()&&!boardFocus)window.dailyPlanner?.resume();
 window.dailyPlanner?.follow(calendarCursorDate);
 const top=pane.scrollTop,left=pane.scrollLeft;
 try{renderCalendarContents()}finally{pane.scrollTop=top;pane.scrollLeft=left}
 // A board opened just now starts at its top left corner (board-view.js marks it).
 if(pane.dataset.boardScrollReset){delete pane.dataset.boardScrollReset;pane.scrollTop=0;pane.scrollLeft=0}
 if(entering)centerCurrentWeekRow();
 updateCalendarPeriodTitle();
}
// Header title (42): the month in view ("November 2026"), or the five-year range in Projects.
function updateCalendarPeriodTitle(){
 const el=$('calendarPeriodTitle');if(!el)return;
 if(calendarMode==='years'){el.textContent=yearsPageStart+' – '+(yearsPageStart+4);return}
 if(calendarMode==='board'){el.textContent=boardViewItem()?.title||'Top level';return}
 const pane=$('calendarBody'),line=pane.getBoundingClientRect().top+pane.clientHeight/3;
 // While this week is at the top part of the pane (as when the Calendar opens), the month is today's.
 const now=pane.querySelector('.weekrow.current-week')?.getBoundingClientRect();
 if(now&&now.top<line&&now.bottom>pane.getBoundingClientRect().top+30){el.textContent=new Date().toLocaleDateString('en-GB',{month:'long',year:'numeric'});return}
 const row=[...pane.querySelectorAll('.weekrow[data-week]')].find(r=>r.getBoundingClientRect().bottom>line);
 if(!row){el.textContent='';return}
 const thursday=new Date(row.dataset.week+'T12:00:00');thursday.setDate(thursday.getDate()+3);
 el.textContent=thursday.toLocaleDateString('en-GB',{month:'long',year:'numeric'});
}

// Moves keyboard focus to an item on a day (the first one when no item is given).
function focusCalendarItem(id,date,{reveal=false}={}){
 const day=$('calendarBody').querySelector(`.day[data-date="${date}"]`);if(!day)return false;
 const el=(id&&day.querySelector(`[data-cal-item="${CSS.escape(id)}"]`))||day.querySelector('[data-cal-item]');
 if(!el)return false;
 if(reveal){selectAndReveal(el.dataset.calItem);return focusCalendarItem(el.dataset.calItem,date)}
 el.focus({preventScroll:true});el.scrollIntoView({block:'nearest'});return true;
}
