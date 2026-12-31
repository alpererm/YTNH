"use strict";
// Pane layout, splitter, focus between panes and date arithmetic helpers.
// Declarations only; loaded before the main script.
function focusPane(name){
 activePane=name;
 if(name==="outline")focusOutlineItem(selected);
 else $("calendarBody").focus({preventScroll:true});
}
function initSplitter(){
 const sp=$("splitter");if(!sp)return;
 let resizedPct=null;

 const finishResize=()=>{
   if(!resizingSplit)return;
   resizingSplit=false;
   document.body.classList.remove("resizing");
   if(!db||resizedPct===null)return;
   // Persist the same CSS percentage shown during dragging, not splitter geometry.
   db.settings=db.settings||{};
   db.settings.outlinePanePct=resizedPct;
   markDirty();
 };

 sp.onpointerdown=e=>{
   e.preventDefault();
   resizingSplit=true;resizedPct=null;
   document.body.classList.add("resizing");
 };

 window.addEventListener("pointermove",e=>{
   if(!resizingSplit)return;
   const rect=$("layout").getBoundingClientRect();
   const minPct=Math.min(40,200/rect.width*100),maxPct=Math.max(minPct,100-Math.max(320,rect.width*.12)/rect.width*100);
   const pct=Math.max(minPct,Math.min(maxPct,((e.clientX-rect.left)/rect.width)*100));
   resizedPct=pct;
   $("layout").style.setProperty("--outline-pct",pct+"%");
 });

 window.addEventListener("pointerup",finishResize);
 window.addEventListener("pointercancel",finishResize);
 window.addEventListener("blur",finishResize);
 sp.onclick=()=>finishResize();
}

function editorIsOpen(){return !$("editor").classList.contains("hidden")}
function closeRightEditor(){
  if(!editorIsOpen())return false;
  if(appearance.defaultView==='editor'&&!focusLayout){focusOutlineItem(selected);return true;}
  // Editor-first: Esc in Focus Mode returns to the normal editor layout, never to the Calendar or Projects.
  if(appearance.defaultView==='editor'&&focusLayout){
    const writing=$('editor').contains(document.activeElement);setEditorFocus(false);
    if(!editorIsOpen()&&selected)edit(selected,{keepSearch:true});
    $('layout').dataset.view='editor';activePane='editor';
    if(writing||!$('editor').contains(document.activeElement))$(!$('content').classList.contains('hidden')?'content':'richEditor').focus({preventScroll:true});
    return true;
  }
  syncModelFromRich?.();
  completeSearchAction(selected);showCalendar();
  $("layout").dataset.view="outline";
  setTimeout(()=>focusOutlineItem(selected),0);
  return true;
}
function listNavigationMode(){
  const a=document.activeElement;
  if(isTextEntry(a))return false;
  return true;
}
let outlineCreation=null;
function newOutlineDraft(){
 return {owner:db,location:selectedLocation,before:snapshot(),previous:selected,undo:undoStack.slice(),redo:redoStack.slice(),editorOpen:editorIsOpen()};
}
// `after`: the item to place it after, instead of the selected one (the selection itself stays: the editor may be open).
function quickCreateRoot(type,{heading=false,plan=null,setup=null,message=null,after=null}={}){
  if(!db)return;
  const draft=newOutlineDraft();checkpoint();
  let sibling=itemById(db,after||selected);
  // With a heading selected, a new item becomes its first item, and a new heading goes after it. With an
  // item under a heading selected, a new heading starts a section there: the items below move into it.
  let first=null,split=null;
  // The Outline's groups (Projects, Areas, Meetings, Other) don't follow one order of top-level items, so a new
  // one goes to the top, where you see it, instead of after the selected one.
  const atTop=!heading&&!after&&!branchZoomRoot&&!sibling?.heading&&!sibling?.parentId&&outlineSectionsOn()&&!currentGroupBy();
  if(sibling?.heading&&!heading&&sibling.id!==branchZoomRoot)first=sibling;
  else if(heading&&itemById(db,sibling?.parentId)?.heading&&sibling.parentId!==branchZoomRoot){const h=itemById(db,sibling.parentId),kids=childrenOf(db,h.id);split=kids.slice(kids.findIndex(x=>x.id===sibling.id)+1);sibling=h}
  const parentId=first?first.id:sibling?.id===branchZoomRoot?branchZoomRoot:sibling?.parentId||null;
  const graph=db.locations&&new OutlineLocations(db),spot=!first&&graph&&graph.selected(sibling);
  const localParent=first?graph&&graph.selected(first):spot&&(spot.item.id===branchZoomRoot?spot:graph.nodes.get(spot.parent));
  const i=createItem(db,type,graph?localParent?.item.id||null:parentId,localParent?.id);
  if(heading)i.heading=true;
  if(plan==='milestone')i.milestone={targetWeek:isoWeekKey(today())};
  if(plan==='target'){const m=today().slice(0,7);i.target={startMonth:m,endMonth:m}}
  setup?.(i);
  if(atTop)placeNewItemFirst(db,i);
  else if(spot&&spot.item.id!==branchZoomRoot){const after=new OutlineLocations(db);after.move(after.primary(i),spot.parent,graph.siblings(spot.parent).indexOf(spot)+1);after.commit(false)}
  else if(!graph&&!first&&sibling&&sibling.id!==branchZoomRoot){const siblings=childrenOf(db,parentId).filter(x=>x.id!==i.id);moveItem(db,i.id,parentId,siblings.findIndex(x=>x.id===sibling.id)+1)}
  // Nothing selected (or zoomed in with the branch itself selected, or a heading): the top of the level.
  // A new heading goes at the end instead, so it doesn't take in everything below it.
  else if(!heading)placeNewItemFirst(db,i);
  if(split?.length)split.forEach((x,n)=>moveItem(db,x.id,i.id,n));
  outlineCreation={...draft,id:i.id};selected=i.id;completeSearchAction(i.id);
  const inEditor=!heading&&(draft.editorOpen||appearance.defaultView==='editor');
  if(heading)renderTree();else if(inEditor)edit(i.id);else showCalendar();revealOutlineItem(i.id);
  if(inEditor)beginNewItemTitle(i.id);else startInlineEdit(i.id);
  toast(message||(heading?'Heading created':plan==='milestone'?`Milestone created for ${weekLabel(i.milestone.targetWeek)}; change the week under Plan as`:plan==='target'?'Project created for this month; change its months under Plan as':`${typeLabel(type)} created`));
}


let calendarNavigationReveal=null;
function relevantCalendarDate(item){
 const dates=scheduledGroupingDates(item).filter(validDate).sort();
 return dates.find(d=>d>=today())||dates.at(-1)||null;
}
function upcomingItemSessions(){const now=new Date();return PlannerModel.upcoming(db,today(),now.getHours()*60+now.getMinutes())}
function plannerBlockLabel(block){return displayDay(block.date)+' · '+DailyPlanner.clock(block.start)+'–'+DailyPlanner.clock(block.start+block.duration)}
function itemPlannerBlocks(item,sessions){
 const blocks=[...(sessions.get(item.id)||[])].sort((a,b)=>a.date.localeCompare(b.date)||a.start-b.start);
 return isRecurringTodo(item)?blocks.slice(0,1):blocks;
}
// Outline rows show one date, the When date (calm rows, option A): a passed Due date first, else the next
// Scheduled date (or the next repeat), else the Due date, else the first planned session. Red when late, amber
// when due today or tomorrow, ⚑ for a Due date, a dot when a planned session is coming. Hover lists everything
// (Planned, Scheduled, Due, order, the note it is written in); a click shows that date in Calendar, Due or
// Daily Planner, as the icons did. data-outline-navigation keeps the old kinds: calendar, repeat, due, clock.
function outlineRowDay(ds){
 const t=today(),d=new Date(ds+'T12:00:00');
 if(ds===t)return 'Today';if(ds===whenShift(t,1))return 'Tomorrow';if(ds===whenShift(t,-1))return 'Yesterday';
 if(ds>t&&ds<=whenShift(t,6))return OC_WEEKDAYS[d.getDay()];
 const far=Math.abs(d-new Date(t+'T12:00:00'))>300*864e5;
 return d.getDate()+' '+OC_MONTHS[d.getMonth()]+(far?' '+d.getFullYear():'');
}
function outlineNavigationDetails(item,{sched,due,blocks,recurring}){
 const lines=[],t=today(),open=item.type==='Todo'&&!['Done','Cancelled'].includes(item.status);
 if(blocks.length)lines.push('Planned: '+blocks.slice(0,4).map(plannerBlockLabel).join(', ')+(blocks.length>4?' +'+(blocks.length-4)+' more':''));
 if(recurring){const next=relevantCalendarDate(item);if(next)lines.push('Repeats · next '+displayDay(next))}
 else if(sched.length)lines.push('Scheduled: '+sched.slice(0,8).map(displayDay).join(', ')+(sched.length>8?' +'+(sched.length-8)+' more':''));
 if(due)lines.push('Due: '+displayDay(due)+(open&&due<t?' · overdue':''));
 if(typeof orderAfterItems==='function'&&!item.heading){
   const before=orderAfterItems(item),next=orderBeforeItems(item),warn=orderWarning(item);
   if(before.length)lines.push('Before this: '+before.map(orderChipTitle).join(', '));
   if(warn)lines.push(warn);
   if(next.length)lines.push('After this: '+next.map(orderChipTitle).join(', '));
 }
 if(item.type==='Todo'&&typeof inlineTodoHosts==='function'){const hosts=[...new Set(inlineTodoHosts(item.id).map(h=>itemById(db,h.source)?.title||'(untitled)'))];if(hosts.length)lines.push('Written in: '+hosts.join(', '))}
 return lines.join('\n');
}
function outlineNavigationIndicators(item,sessions){
 if(item.heading)return '';
 const recurring=isRecurringTodo(item),blocks=itemPlannerBlocks(item,sessions),t=today();
 const sched=recurring?[]:[...new Set(scheduledGroupingDates(item).filter(validDate))].sort();
 const due=dueDateOf(item),open=item.type==='Todo'&&!['Done','Cancelled'].includes(item.status),dueShown=!!dueState(item);
 let kind=null,date=null;
 if(recurring){date=relevantCalendarDate(item);if(date)kind='repeat'}
 else if(open&&due&&due<t){kind='due';date=due}
 else if(sched.length){kind='calendar';date=sched.find(d=>d>=t)||sched.at(-1)}
 else if(dueShown){kind='due';date=due}
 if(!kind&&blocks.length){kind='clock';date=blocks[0].date}
 if(!kind)return '';
 // Overdue: a passed Due date, or an unfinished Todo whose Scheduled dates are all in the past.
 const late=open&&((due&&due<t)||(kind==='calendar'&&sched.at(-1)<t));
 const soon=!late&&dueState(item)==='soon';
 const text=(kind==='repeat'?'↻ ':kind==='due'?'⚑ ':'')+outlineRowDay(date)+(kind==='clock'?' '+DailyPlanner.clock(blocks[0].start):'');
 // The dot is its own small button: a click opens the Daily Planner (cycling through the sessions), as the clock did.
 const sessionList=(recurring?'Next: ':'')+blocks.map(plannerBlockLabel).join('\n');
 const dot=blocks.length&&kind!=='clock'?'<button type="button" tabindex="-1" class="whenPlanned" data-outline-navigation="clock" data-navigation-item="'+esc(item.id)+'" data-tip="'+esc(sessionList)+'" aria-label="'+esc((recurring?'Next planned session ':'Planned sessions ')+blocks.map(plannerBlockLabel).join(', ')+' · Show in Daily Planner')+'"></button>':'';
 const details=outlineNavigationDetails(item,{sched,due,blocks,recurring});
 const cls=['outlineWhen',late?'whenLate':soon?'whenSoon':'',kind==='due'?'due-'+(dueState(item)||'later'):'',kind==='calendar'&&late?'overdue':''].filter(Boolean).join(' ');
 const target=kind==='clock'?'Daily Planner':kind==='due'?'Calendar (Due)':'Calendar';
 return '<span class="outlineNavigation"><button type="button" tabindex="-1" class="'+cls+'" data-outline-navigation="'+kind+'" data-navigation-item="'+esc(item.id)+'" data-tip="'+esc(details)+'" aria-label="'+esc((late?'Overdue · ':'')+details.replace(/\n/g,' · ')+' · Show in '+target)+'">'+esc(text)+'</button>'+dot+'</span>';
}
function flashNavigationElement(element){if(!element)return;element.classList.add('navigationFlash');setTimeout(()=>element.classList.remove('navigationFlash'),2200)}
function showItemInCalendar(item){
 const date=relevantCalendarDate(item);if(!date)return;
 if(editorIsOpen())flushPendingInputs();
 calendarNavigationReveal={owner:db,id:item.id,date};calendarSelectionDate=date;
 expandedWeeks.add(iso(mondayOf(new Date(date+'T12:00:00'))));jumpToDate(date);focusPane('calendar');
 requestAnimationFrame(()=>{const day=$('calendarBody').querySelector('.day[data-date="'+date+'"]');day?.closest('.weekrow')?.scrollIntoView({block:'center'});flashNavigationElement(day?.querySelector('[data-cal-drag-item="'+CSS.escape(item.id)+'"]'))});
}
const plannerIconCycle=new Map();
function showItemInPlanner(item){
 const blocks=itemPlannerBlocks(item,upcomingItemSessions());if(!blocks.length){renderTree();return}
 const key=b=>b.date+'@'+b.start,last=plannerIconCycle.get(item.id),at=blocks.findIndex(b=>key(b)===last);
 const block=blocks[isRecurringTodo(item)||at<0?0:(at+1)%blocks.length];plannerIconCycle.set(item.id,key(block));
 const pinned=window.dailyPlanner?.pinnedDate?.();
 if(pinned&&pinned!==block.date){toast('Planner date is pinned.');return}
 if(editorIsOpen())flushPendingInputs();showCalendar();window.dailyPlanner.showSession(block);
}

let calendarSelectionDate=null;
function navigateSelected(delta){
 historyQuietSelection=true;try{navigateSelectedNow(delta)}finally{historyQuietSelection=false}
}
function navigateSelectedNow(delta){
 if(db?.locations){multiLocations.clear();multiSelected.clear();const rows=[...$('tree').querySelectorAll('.row[data-id]:not(.sectionHidden)')];if(!rows.length)return;const i=rows.indexOf(locationRow(selected)),row=rows[Math.max(0,Math.min(rows.length-1,i<0?0:i+delta))];locationGroup=row.closest('[data-group-key]')?.dataset.groupKey;selectedLocation=row.dataset.location;selected=row.dataset.id;paintOutlineSelection();if(editorIsOpen()||appearance.defaultView==='editor')edit(selected,{keepSearch:true});focusOutlineItem(selected);return}
  const ids=visibleOutlineIds();if(!ids.length)return;let idx=selected?ids.indexOf(selected):-1;if(idx<0)idx=0;else idx=Math.max(0,Math.min(ids.length-1,idx+delta));selected=ids[idx];renderTree();if(editorIsOpen()||appearance.defaultView==='editor')edit(selected,{keepSearch:true});focusOutlineItem(selected);
}
function commitTitleTags(item,value){
 const tags=inlineTags({title:value,content:""});if(!tags.length)return value;
 item.explicitTags=[...new Set([...normalizeTagList(item.explicitTags),...tags])];
 const title=outsideCode(value,part=>part.replace(/(^|[\s(,;])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gu,(whole,prefix,tag)=>tags.includes(normalizeTag(tag))?prefix:whole)).replace(/ {2,}/g,' ').trim()||'Untitled '+item.type;
 if(selected===item.id&&editorIsOpen()){
   renderTagField(item);
 }
 return title;
}
function startInlineEdit(id,{resume=false}={}){
  if(document.activeElement===$("editorTitle"))document.activeElement.blur();
  const existing=$("tree").querySelector(".inlineEdit");
  if(existing){existing.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));if(existing.dataset.itemId===id)return}
  const row=locationRow(id),i=itemById(db,id);if(!row||!i)return;const title=row.querySelector(".title");if(!title)return;const draft=outlineCreation?.owner===db&&outlineCreation.id===id?outlineCreation:null;if(!draft&&!resume)checkpoint();const old=i.title,input=document.createElement("input");input.className="inlineEdit";input.dataset.itemId=id;input.value=old;input.spellcheck=appearance.spellcheck;input.lang=appearance.language;title.replaceWith(input);input.focus();input.select();let finished=false;
  bindTagAutocomplete(input);bindDateAutocomplete(input);
  const finish=(save,commitTags=false)=>{if(finished)return;finished=true;
    if(draft&&outlineCreation===draft){
      outlineCreation=null;
      if(!save){
        selectedLocation=draft.location;selected=draft.previous;undoStack=draft.undo;redoStack=draft.redo;
        restoreSnapshot(draft.before);
        if(draft.editorOpen&&selected)edit(selected);else showCalendar();
        renderTree();focusOutlineItem(selected);return;
      }
    }
    const tagsBefore=JSON.stringify(i.explicitTags||[]);let marked=false;if(save){const typed=applyTypedTitleMarks(i,input.value.trim());marked=typed!==input.value.trim();i.title=(commitTags?commitTitleTags(i,typed):typed)||i.title;touch(db,i)}else i.title=old;syncVisibleTitle(i);if(save)completeSearchAction(i.id);if(marked||!(tagsBefore===JSON.stringify(i.explicitTags||[])&&!/#/.test(i.title)&&patchRender([i.id],{finishingEdit:true})))renderTree();if(commitTags)focusOutlineItem(i.id);};
  input.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();e.stopPropagation();finish(true,true)}else if(e.key==="Escape"){e.preventDefault();e.stopPropagation();finish(false)}});input.addEventListener("blur",()=>{if(!input.dateRefreshing)finish(true)});
}
function unscheduleExplicit(item,date=null){
 if(!item)return false;
 clearTimeout(codeSingleClickTimer);clearTimeout(calendarSingleClickTimer);
 const before=item.scheduledDates||[],next=date?before.filter(d=>d!==date):[];
 if(next.length===before.length){toast(isRecurringTodo(item)?'No explicit date to remove; recurrence is unchanged.':'This item has no scheduled date.');return false}
 checkpoint();selected=item.id;item.scheduledDates=next;touch(db,item);
 completeSearchAction(item.id);render();if(editorIsOpen())edit(item.id);focusOutlineItem(item.id);
 toast(isRecurringTodo(item)?'Explicit date removed; recurrence is unchanged.':'Unscheduled');return true;
}
function jumpToDate(ds){
  if(calendarMode==='years'&&validDate(ds))calendarMode='weeks';
  if(!validDate(ds))return;const [y,m,d]=ds.split("-").map(Number);if(y<2026||y>2150)return toast("Calendar range is 2026–2150.");weekAnchor=new Date(y,m-1,d||1,12);calendarCursorDate=ds;$("jumpDate").value=ds;setView("calendar");
}

function isoWeek(date){const d=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));const day=d.getUTCDay()||7;d.setUTCDate(d.getUTCDate()+4-day);const y0=new Date(Date.UTC(d.getUTCFullYear(),0,1));return Math.ceil((((d-y0)/86400000)+1)/7)}

function parseCodeReference(database,code){
 const ids=referenceCandidates(database,code);return ids.length===1?itemById(database,ids[0])||null:null;
}
function addMonthsClamped(date,months,day){
  const d=new Date(date.getFullYear(),date.getMonth()+months,1,12);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));return d;
}
function dateSerial(d){return Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000)}
function weekdaysInclusive(start,end){
  const total=dateSerial(end)-dateSerial(start)+1;if(total<=0)return 0;
  const full=Math.floor(total/7),rem=total%7;let count=full*5,dow=start.getDay();
  for(let k=0;k<rem;k++){const day=(dow+k)%7;if(day!==0&&day!==6)count++}
  return count;
}

// One click model everywhere: a single click on an item's title selects it and reveals it in the
// Outline (and switches the editor when it is open); a double-click opens its editor. Status only
// changes through the item's marker, never by clicking the title.
function selectAndReveal(id){
 const item=itemById(db,id);if(!item)return;
 if($('layout').classList.contains('editor-focus'))setEditorFocus(false); // #59: the Outline is hidden in Focus Mode
 clearTimeout(calendarSingleClickTimer);calendarSingleClickTimer=null;
 if(item.archived){selected=id;toast('This item is archived. Restore it from ☰ → Archive… to see it in the Outline.');return}
 revealOutlineItem(id,{flash:true});
 if(editorIsOpen())edit(id);
 document.querySelectorAll('#calendarBody .chip[data-cal-drag-item]').forEach(c=>c.classList.toggle('selected',c.dataset.calDragItem===id));
 multiSelected.clear();paintTargetSelection();
}

// The one item menu, shown on right-click (or the menu key) wherever an item appears.
// date: the day the item was clicked on (its occurrence for repeating Todos, and the date "Remove this date" removes).
// Status row for a Todo's menu, in the order people reach for them.
const STATUS_ICON_PATHS={'Todo':'<circle cx="12" cy="12" r="7"/>','Done':'<path d="m5 12.5 4.5 4.5L19 7.5"/>','Waiting for':'<circle cx="12" cy="12" r="8"/><path d="M12 8v4.2l2.8 1.8"/>','On hold':'<path d="M9.5 6v12M14.5 6v12"/>','Cancelled':'<path d="m7 7 10 10M17 7 7 17"/>'};
const STATUS_ICONS=Object.fromEntries(Object.entries(STATUS_ICON_PATHS).map(([k,p])=>[k,'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>']));
function statusMenuRow(current,apply){return {label:'Status',row:['Todo','Done','Waiting for','On hold','Cancelled'].map(status=>({svg:STATUS_ICONS[status],label:status,shortcut:status==='Done'&&current!=='Done'||status==='Todo'&&current==='Done'?'Mod+Enter':'',on:current===status,act:()=>apply(status)}))}}
// "New" choices beside an Outline row: below it, inside it, or planned as a Milestone or Project.
function newItemChoices(id){
 const at=fn=>()=>{selected=id;selectedLocation=locationRow(id)?.dataset.location||selectedLocation;fn()};
 return [['Note below',at(()=>quickCreateRoot('Note')),{hint:shortcutText(NEW_ITEM_KEYS.Note)}],['Task below',at(()=>quickCreateRoot('Todo')),{hint:shortcutText(NEW_ITEM_KEYS.Todo)}],['Heading below',at(()=>quickCreateRoot('Note',{heading:true}))],'-',
   ['Child Note',at(()=>createChildByShortcut('Note',$('tree'))),{hint:shortcutText('Mod+Alt+N')}],['Child Task',at(()=>createChildByShortcut('Todo',$('tree'))),{hint:shortcutText('Mod+Alt+T')}],'-',
   ['Milestone…',at(()=>quickCreateRoot('Todo',{plan:'milestone'}))],['Project…',at(()=>quickCreateRoot('Todo',{plan:'target'}))]];
}
// One date picker at the menu's place, for the Dates submenu and the Calendar's own menus.
function pickDateAt(x,y,value,onPick,label='Choose date'){datePickerPopup({value,anchorRect:()=>({left:x,right:x,top:y,bottom:y}),label,onPick})}
function itemMenu(e,item,{date=null,row=null,inOutline=false,inCalendar=false,removeDate=true,extra=[],returnFocus=document.activeElement}={}){
 if(!item)return;e?.preventDefault?.();e?.stopPropagation?.();
 const x=e?.clientX??0,y=e?.clientY??0;
 DailyPlanner.popup(x,y,itemMenuActions(item,{date,row,inOutline,inCalendar,removeDate,extra,x,y}),returnFocus);
}
// The item menu's choices, shared by the right-click menu and Quick Open's Tab actions. x and y place date pickers.
function itemMenuActions(item,{date=null,row=null,inOutline=false,inCalendar=false,removeDate=true,extra=[],x=0,y=0}={}){
 const live=!item.archived,actions=[];
 if(item.type==='Todo'&&live&&!item.heading){
   const current=date&&isRecurringTodo(item)?occurrenceStatus(item,date):item.status;
   actions.push(statusMenuRow(current,status=>applyTodoStatus(item,status,{date,row})),'-');
 }
 actions.push(['Open',()=>live?openSelectedInFullEditor(item.id):toast('Restore this archived item to edit it.'),{hint:menuKeys('Shift+Enter')}]);
 if(live&&item.type==='Todo'&&!item.heading&&inlineTodoHosts(item.id).length)actions.push(['Show in note',()=>showInlineTodoInEditor(item.id),{hint:shortcutText('Alt+I')}]);
 const show=[];
 if(!inOutline&&live)show.push(['Outline',()=>selectAndReveal(item.id),{hint:menuKeys('Mod+Left')}]);
 if(live&&!inCalendar&&relevantCalendarDate(item))show.push(['Calendar',()=>{selected=item.id;showItemInCalendar(item)},{hint:menuKeys('Mod+Right')}]);
 if(live&&itemPlannerBlocks(item,upcomingItemSessions()).length)show.push(['Daily Planner',()=>{selected=item.id;showItemInPlanner(item)}]);
 if(show.length===1)actions.push(['Show in '+show[0][0],show[0][1],show[0][2]]);else if(show.length)actions.push(['Show in',show]);
 if(live&&inOutline)actions.push(['New',newItemChoices(item.id)]);
 if(live&&inOutline){const place=row?.dataset.location||new OutlineLocations(db).primary(item)?.id;if(place&&new OutlineLocations(db).siblings(place).length>1)actions.push(['Sort children',sortChoicesFor(place)])}
 const dates=item.scheduledDates||[],dateChoices=[];
 if(live&&canHaveDueDate(item)){
   dateChoices.push([item.dueDate?'Change due date…':'Set due date…',()=>pickDateAt(x,y,item.dueDate||today(),d=>setDueDates([item.id],d),'Due date')]);
   if(item.dueDate)dateChoices.push(['Remove due date',()=>setDueDates([item.id],null)]);
 }
 if(live&&!item.heading)dateChoices.push(['Schedule on…',()=>pickDateAt(x,y,date||today(),d=>{if(dates.includes(d))return toast('Already scheduled on '+displayDay(d)+'.');const ask=orderDateWatch([item.id]);checkpoint();item.scheduledDates=[...dates,d].sort();touch(db,item);render();if(editorIsOpen()&&selected===item.id)edit(item.id);toast('Scheduled on '+displayDay(d));ask()},'Schedule on')]);
 if(live&&removeDate&&date&&dates.includes(date))dateChoices.push(['Remove this date',()=>unscheduleExplicit(item,date),{hint:inCalendar?menuKeys('Delete'):''}]);
 if(live&&dates.length&&!(removeDate&&date&&dates.length===1&&dates[0]===date))dateChoices.push(['Unschedule all dates',()=>unscheduleExplicit(item)]);
 if(dateChoices.length)actions.push(['Dates',dateChoices]);
 if(live&&typeof orderMenuActions==='function')actions.push(...orderMenuActions(item));
 actions.push('-');
 if(live){const ids=pinnedIds(),pinned=ids.includes(item.id);actions.push([pinned?'Unpin':'Pin to top',()=>savePins(pinned?ids.filter(id=>id!==item.id):[...ids,item.id])])}
 if(live)actions.push(['Move to…',()=>moveItemTo(item.id)]);
 actions.push(['Copy link',()=>copyPlainText(`[[${refToken(item.id)}]]`)]);
 if(live&&typeof boardFields==='function'&&boardFields().length)actions.push(['Board fields…',()=>openBoardValuesDialog(item)]);
 actions.push(...extra);
 // Every item action lives here, the same in every view; destructive ones last.
 if(live)actions.push('-',['Archive…',()=>askAboutItem(item.id,'archive')],['Delete…',()=>askAboutItem(item.id,'delete'),{danger:true,hint:inOutline?menuKeys('Delete'):''}]);
 return actions;
}

// Sort children ▸ (and Sort top level ▸ on an empty part of the Outline): reorders one level once, keeping
// headings in place and sorting each heading's section on its own. Undo puts the old order back, and the new
// order is ordinary manual order you can keep changing.
const SORT_CHOICES=[['title','Title A–Z'],['title-desc','Title Z–A'],['due','Due date'],['scheduled','Scheduled date'],['created','Date created'],['changed','Last changed'],['status','Status']];
const SORT_LABELS={...Object.fromEntries(SORT_CHOICES),newest:'Newest first',oldest:'Oldest first'};
const STATUS_SORT=['Todo','Waiting for','On hold','Done','Cancelled'];
function sortKeyCompare(key){
 const title=(a,b)=>String(a.title||'').localeCompare(String(b.title||''),undefined,{numeric:true,sensitivity:'base'});
 const dated=(get,a,b)=>{const x=get(a),y=get(b);return x&&y?x.localeCompare(y)||title(a,b):x?-1:y?1:title(a,b)};
 const firstDate=i=>{const ds=(scheduledGroupingDates?.(i)||i.scheduledDates||[]).filter(validDate).sort();return ds.find(d=>d>=today())||ds.at(-1)||''};
 return {
   title,'title-desc':(a,b)=>title(b,a),
   due:(a,b)=>dated(i=>canHaveDueDate(i)&&validDate(i.dueDate)?i.dueDate:'',a,b),
   scheduled:(a,b)=>dated(firstDate,a,b),
   newest:(a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')),oldest:(a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')),
   created:(a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))||title(a,b),
   changed:(a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))||title(a,b),
   status:(a,b)=>{const r=i=>i.type==='Todo'?STATUS_SORT.indexOf(i.status):STATUS_SORT.length;return r(a)-r(b)||title(a,b)}
 }[key];
}
function sortOutlineLevel(parentLocation,key){
 if(!db)return;if(currentGroupBy()){toast('Set Group by to None to see the sorted order.')}
 const g=new OutlineLocations(db);sortOutlineNodes(g.siblings(parentLocation),key,parentLocation&&g.nodes.get(parentLocation)?.item);
}
// Sorts these rows among themselves: together they keep the places they have now.
function sortOutlineNodes(list,key,parent=null){
 const nodes=list.slice().sort((a,b)=>a.order-b.order);
 if(nodes.length<2){toast('Nothing to sort here.');return}
 const compare=sortKeyCompare(key),slots=nodes.map(n=>n.order),sorted=[];
 // Headings stay where they are (their items are sorted with Sort section); the other items are sorted.
 let run=[];const flush=()=>{sorted.push(...run.sort((a,b)=>compare(a.item,b.item)));run=[]};
 for(const n of nodes){if(n.item.heading){flush();sorted.push(n)}else run.push(n)}flush();
 if(sorted.every((n,i)=>n===nodes[i])){toast('Already in that order.');return}
 checkpoint();
 sorted.forEach((n,i)=>{if(n.primary)n.item.order=slots[i];else db.locations[n.id].order=slots[i]});
 if(parent)touch(db,parent);else{db.updatedAt=now();markDirty()}
 render();toast('Sorted by '+(SORT_CHOICES.find(([k])=>k===key)?.[1]||key).replace(/^\w/,c=>c.toLowerCase()));
}
function sortChoicesFor(parentLocation){return SORT_CHOICES.map(([key,label])=>[label,()=>sortOutlineLevel(parentLocation,key)])}

// Right-click on a row that is part of a multiple selection acts on every selected item.
function outlineGroupMenu(e,ids,returnFocus=document.activeElement){
 const roots=ids.filter(id=>!ids.some(other=>other!==id&&isDescendant(db,id,other))),items=ids.map(id=>itemById(db,id)).filter(i=>i&&!i.archived);
 if(items.length<2)return false;e?.preventDefault?.();e?.stopPropagation?.();
 const n=items.length,actions=[],todos=items.filter(i=>i.type==='Todo');
 const setAll=status=>{if(editorIsOpen())syncModelFromRich();checkpoint();for(const i of todos)setItemCompletionStatus(i,status);multiSelected.clear();for(const i of todos)if(fadesOut(i,status))startCompletionGrace(i,{stay:true,keep:true,draw:false});else cancelCompletionGrace(i.id);render();for(const i of todos)if(completionGrace.has(i.id))markJustCompleted(i.id);if(status==='Done')playCompletionSound();if(editorIsOpen()&&selected)edit(selected)};
 if(todos.length){const shared=todos.every(i=>i.status===todos[0].status)?todos[0].status:null,row=statusMenuRow(shared,setAll);row.label=`Status of ${todos.length} Tasks`;actions.push(row,'-')}
 const dateChoices=groupDateChoices(items,e?.clientX??0,e?.clientY??0);if(dateChoices.length)actions.push(['Dates',dateChoices]);
 const pins=pinnedIds(),allPinned=items.every(i=>pins.includes(i.id));
 actions.push([allPinned?`Unpin ${n} items`:`Pin ${n} items to top`,()=>savePins(allPinned?pins.filter(id=>!ids.includes(id)):[...pins,...items.map(i=>i.id).filter(id=>!pins.includes(id))])]);
 actions.push([`Move ${n} items to…`,()=>moveItemsTo(roots)]);
 actions.push('-',[`Archive ${n} items…`,()=>modal(`Archive ${n} items?`,'Archive the selected items and all their descendants?','Archive',()=>{checkpoint();let done=0;for(const id of roots)if(archiveSubtree(db,id,true)!==false)done++;selected=null;multiSelected.clear();completeSearchAction(null);render();showCalendar();if(done<roots.length)toast('Some items were not archived.')})]);
 actions.push([`Delete ${n} items…`,()=>deleteOutlineSelection(),{danger:true,hint:menuKeys('Delete')}]);
 DailyPlanner.popup(e?.clientX??0,e?.clientY??0,actions,returnFocus);
 return true;
}
function moveItemsTo(ids){
 const items=ids.map(id=>itemById(db,id)).filter(i=>i&&!i.archived);if(!items.length)return;
 chooseReference(false,(target,meta)=>{
   if(!meta?.created)checkpoint();const codes=codeMapBefore(activeItems(db).map(i=>i.id));
   try{for(const item of items){moveItem(db,item.id,target.id);touch(db,item)}}catch(error){toast(error.message)}
   rememberChangedCodes(codes);multiSelected=new Set(items.map(i=>i.id));selected=items[0].id;revealOutlineItem(selected);paintOutlineSelection();renderCalendar();toast(`Moved ${items.length} items under “${target.title||'(untitled)'}”`);
 },{title:'Move to…',prompt:`Choose the new parent for ${items.length} items.`,allowCreate:true,filter:i=>!items.some(x=>i.id===x.id||isDescendant(db,i.id,x.id))});
}

// Keyboard for an item shown outside the Outline: Enter or Shift+Enter opens it, the menu key (or Shift+F10)
// shows the item menu. Returns true when the key was handled.
function itemKeys(e,node,id,{date=null}={}){
 if(e.ctrlKey||e.metaKey||e.altKey)return false;
 const item=itemById(db,id);if(!item)return false;
 if(e.key==='Enter'){openSelectedInFullEditor(id)}
 else if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){const r=node.getBoundingClientRect();itemMenu({clientX:r.x,clientY:r.bottom},item,{date,returnFocus:node})}
 else return false;
 e.preventDefault();e.stopPropagation();return true;
}

// Backlinks open on a single click (they are a list of places to go), remember the current place for Back,
// and show the item in the Outline.
function openBacklink(id){
 syncModelFromRich?.();rememberEditorLocation();selected=id;edit(id);setView('editor');revealOutlineItem(id,{flash:true});
}

// "Parent › Grandchild" path of an item's ancestors, shown under titles in pickers and lists.
function itemPathText(item){
 const names=[],seen=new Set();
 for(let p=item?.parentId&&itemById(db,item.parentId);p&&!seen.has(p.id);p=p.parentId&&itemById(db,p.parentId)){seen.add(p.id);names.unshift(p.title||'(untitled)')}
 return names.join(' › ');
}

// Move an item under another parent, chosen from the item picker.
function moveItemTo(id){
 const item=itemById(db,id);if(!item||item.archived)return;
 chooseReference(false,(target,meta)=>{
   if(!meta?.created)checkpoint();const codes=codeMapBefore(activeItems(db).map(i=>i.id));moveItem(db,id,target.id);rememberChangedCodes(codes);
   touch(db,item);revealOutlineItem(id);if(editorIsOpen())edit(id);renderCalendar();toast('Moved under “'+(target.title||'(untitled)')+'”');
 },{title:'Move to…',prompt:'Choose the new parent for “'+(item.title||'(untitled)')+'”.',allowCreate:true,filter:i=>i.id!==id&&!isDescendant(db,i.id,id)});
}

// One date format for dates shown as text: 24/11/2026 (date inputs keep the system's own picker format).
function displayDate(isoDate){const d=new Date(String(isoDate).slice(0,10)+'T12:00:00');return isNaN(d)?String(isoDate||''):d.toLocaleDateString('en-GB')}

// #52: with the editor open (or in Editor-first mode) a new item starts in the editor's title, its
// "Untitled …" text selected so typing replaces it. Esc before typing removes the new item again.
function beginNewItemTitle(id){
 edit(id);setView('editor');const title=$('editorTitle');title.focus({preventScroll:true});title.select();
 const typed=()=>{if(outlineCreation?.id===id)outlineCreation=null;title.removeEventListener('input',typed)};
 title.addEventListener('input',typed);
}
function cancelOutlineCreation(){
 const draft=outlineCreation;if(!draft||draft.owner!==db)return false;
 outlineCreation=null;selectedLocation=draft.location;selected=draft.previous;undoStack=draft.undo;redoStack=draft.redo;
 restoreSnapshot(draft.before);if(draft.editorOpen&&selected)edit(selected);else showCalendar();renderTree();focusOutlineItem(selected);return true;
}
