"use strict";
// Moving dates of several Todos at once, and the question about the Todos that come after one that is moved
// later. Declarations only; loaded before the main script. Order itself still blocks nothing and moves
// nothing (task-order.js): dates of other Todos change only after "Move them too".

// ---- Working days (Monday to Friday) ----
function dmWorkday(ds){const d=new Date(ds+'T12:00:00').getDay();return d!==0&&d!==6}
function dmNextWorkday(ds){do ds=whenShift(ds,1);while(!dmWorkday(ds));return ds}
function dmOnWorkday(ds){return dmWorkday(ds)?ds:dmNextWorkday(ds)}
// The dates moved so that the first one falls on `start`, with the same number of working days between them.
function dmShiftWork(dates,start){
 const out=[start];
 for(let i=1;i<dates.length;i++){let d=dates[i-1],next=out[i-1],steps=0;while(d<dates[i]){d=whenShift(d,1);if(dmWorkday(d))steps++}for(let n=Math.max(1,steps);n>0;n--)next=dmNextWorkday(next);out.push(next)}
 return out;
}

// ---- Several Todos: the Dates menu ----
// What moves: the date the row shows (an overdue Due date, else the next Scheduled date, else the Due date).
// Of several Scheduled dates, the ones after the shown one keep their distance to it; past ones stay.
function dmShownDates(item){
 const scheduled=[...(item.scheduledDates||[])].filter(validDate).sort(),t=today();
 if(item.type==='Todo'){const w=itemWhen(item,t);if(w?.why==='due')return {kind:'due',dates:[w.date],keep:[]}}
 if(!scheduled.length)return null;
 const at=scheduled.findIndex(d=>d>=t),from=at<0?scheduled.length-1:at;
 return {kind:'scheduled',dates:scheduled.slice(from),keep:scheduled.slice(0,from)};
}
function dmCanMove(item){return !item.archived&&!item.heading&&!isRecurringTodo(item)&&(item.type==='Todo'?!['Done','Cancelled'].includes(item.status):!!item.scheduledDates?.length)}
// to: a day every item's date goes to (one without a date is scheduled there); by: d => d moved from its own place.
function moveDatesOf(ids,{to=null,by=null,label}){
 const items=ids.map(id=>itemById(db,id)).filter(Boolean),changes=[];
 for(const item of items){
   if(!dmCanMove(item))continue;
   const shown=dmShownDates(item);
   if(!shown){if(to)changes.push({item,scheduled:[to]});continue}
   const days=to?Math.round((new Date(to+'T12:00:00')-new Date(shown.dates[0]+'T12:00:00'))/864e5):0;
   const moved=shown.dates.map(d=>to?whenShift(d,days):by(d));
   if(moved.join()===shown.dates.join())continue;
   changes.push(shown.kind==='due'?{item,due:moved[0]}:{item,scheduled:[...new Set([...shown.keep,...moved])].sort()});
 }
 const repeating=items.filter(isRecurringTodo).length,left=repeating?` ${repeating} repeating Task${repeating===1?' keeps its':'s keep their'} dates.`:'';
 if(!changes.length){toast((to?'Nothing to move: they are on that day already.':'Nothing to move: these items have no date.')+left);return false}
 if(editorIsOpen())syncModelFromRich();
 const ask=orderDateWatch(changes.map(c=>c.item.id));checkpoint();
 for(const c of changes){if(c.due)c.item.dueDate=c.due;else c.item.scheduledDates=c.scheduled;touch(db,c.item)}
 render();if(editorIsOpen()&&selected)edit(selected);
 const n=changes.length,word=changes.every(c=>c.item.type==='Todo')?'Task':'item';
 toast(`${n} ${word}${n===1?'':'s'} moved ${label}.${left}`);ask();return true;
}
function groupDateChoices(items,x,y){
 const live=items.filter(dmCanMove),out=[],ids=items.map(i=>i.id),t=today();
 if(live.length){
   const monday=whenShift(whenMonday(t),7),month=d=>{const a=new Date(d+'T12:00:00');return iso(addMonthsClamped(a,1,a.getDate()))};
   out.push(['Move to today',()=>moveDatesOf(ids,{to:t,label:'to today'})],['Move to tomorrow',()=>moveDatesOf(ids,{to:whenShift(t,1),label:'to tomorrow'})],
     ['Move to next Monday',()=>moveDatesOf(ids,{to:monday,label:'to '+ocDay(monday)})],
     ['Move to…',()=>pickDateAt(x,y,t,d=>moveDatesOf(ids,{to:d,label:'to '+ocDay(d)}),'Move to')]);
   if(live.some(dmShownDates))out.push('-',['1 day later',()=>moveDatesOf(ids,{by:d=>whenShift(d,1),label:'1 day later'})],['1 week later',()=>moveDatesOf(ids,{by:d=>whenShift(d,7),label:'1 week later'})],['1 month later',()=>moveDatesOf(ids,{by:month,label:'1 month later'})]);
 }
 const last=[];
 if(items.some(canHaveDueDate))last.push(['Set due date…',()=>pickDateAt(x,y,t,d=>setDueDates(ids,d),'Due date')]);
 if(items.some(i=>i.scheduledDates?.length))last.push(['Unschedule all dates',()=>{if(editorIsOpen())syncModelFromRich();checkpoint();for(const i of items)if(i.scheduledDates?.length){i.scheduledDates=[];touch(db,i)}render();if(editorIsOpen()&&selected)edit(selected);toast('Unscheduled')}]);
 if(out.length&&last.length)out.push('-');
 return [...out,...last];
}

// ---- Moved later: the Todos that come after ----
// Call it with the items about to change, and call what it returns once they have changed and the views are
// drawn. When one now ends later and a Todo after it would start before that (the ⚠ of task-order.js), it asks.
function orderDateWatch(ids){
 const end=id=>{const i=itemById(db,id);return i&&orderOpen(i)&&!isRecurringTodo(i)?orderDates(i).at(-1)||'':''};
 const before=new Map([...new Set(ids)].map(id=>[id,end(id)])),owner=db;
 return ()=>{
   const late=()=>{const movers=[...before].filter(([id,was])=>end(id)>was).map(([id])=>id);return movers.length&&orderPush(movers).rows.length?movers:null};
   if(!late())return;
   const undoTo=undoStack.at(-1);
   // Checked again when it opens: the date may have been changed back by then.
   setTimeout(()=>{const movers=db===owner&&undoStack.at(-1)===undoTo&&!document.querySelector('.orderPush')&&late();if(movers)askOrderPush(movers,undoTo)},0);
 };
}
// The Todos after the moved ones that would be too early, and their new dates: scheduled ones start on the next
// working day after what they wait for ends, ones with only a Due date get it on that day. Follows the chain.
// skip: ids that stay where they are.
function orderPush(movers,skip=new Set()){
 const moved=new Map(),causes=new Set(),queue=[...movers],t=today();let guard=0;
 const datesOf=item=>moved.get(item.id)||{scheduled:[...(item.scheduledDates||[])].filter(validDate).sort(),due:dueDateOf(item)||''};
 while(queue.length&&guard++<5000){
   const before=itemById(db,queue.shift());if(!before)continue;
   const own=datesOf(before),end=[...own.scheduled,...(own.due?[own.due]:[])].sort().at(-1);if(!end)continue;
   for(const next of orderBeforeItems(before)){
     if(!orderOpen(next)||isRecurringTodo(next)||next.heading||movers.includes(next.id))continue;
     const now=datesOf(next);let to=null;
     if(now.scheduled.length){
       const at=now.scheduled.findIndex(d=>d>=t),from=at<0?now.scheduled.length-1:at,part=now.scheduled.slice(from);
       if(part[0]>=end)continue;
       to={scheduled:[...now.scheduled.slice(0,from),...dmShiftWork(part,dmNextWorkday(end))],due:now.due};
     }else if(now.due&&now.due<end)to={scheduled:[],due:dmOnWorkday(end)};
     if(!to)continue;
     if(movers.includes(before.id))causes.add(before.id);
     if(skip.has(next.id))continue;
     moved.set(next.id,to);queue.push(next.id);
   }
 }
 const rows=[...moved].map(([id,to])=>{
   const item=itemById(db,id),was=[...(item.scheduledDates||[])].filter(validDate).sort(),at=was.findIndex((d,i)=>d!==to.scheduled[i]);
   return {item,to,due:!was.length,from:was.length?was[at]:dueDateOf(item),day:was.length?to.scheduled[at]:to.due};
 });
 return {rows,causes};
}
function askOrderPush(movers,undoTo){
 const all=orderPush(movers),off=new Set(all.rows.filter(r=>r.due).map(r=>r.item.id)),back=document.activeElement;
 const heads=[...all.causes].map(id=>itemById(db,id)),one=heads.length===1?heads[0]:null;
 const dialog=document.createElement('dialog');dialog.className='orderPush';dialog.setAttribute('aria-labelledby','orderPushTitle');
 const end=one&&orderDates(one).at(-1),due=one&&end===dueDateOf(one)&&!(one.scheduledDates||[]).includes(end);
 dialog.innerHTML=`<form method="dialog"><h3 id="orderPushTitle">Move the Tasks that come after ${one?'it':'them'}?</h3><p>${one?`“${esc(orderChipTitle(one))}” is now ${due?'due':'on'} ${esc(ocDay(end))}. These come after it and would be too early.`:`${heads.length} Tasks you moved have Tasks after them that would now be too early.`}</p>`
   +`<div class="orderPushList">${all.rows.map(r=>`<label><input type="checkbox" data-push="${esc(r.item.id)}"${off.has(r.item.id)?'':' checked'}><span class="orderPushName">${esc(orderChipTitle(r.item))}</span><span class="orderPushDays"></span></label>`).join('')}</div>`
   +`<div class="orderPushButtons"><button type="submit" class="primary" value="move">Move them too</button><button type="submit" value="only">${movers.length===1?'Only this one':'Only these'}</button><button type="submit" class="orderPushCancel" value="cancel">Cancel</button></div></form>`;
 let plan=null;
 const day=d=>ocDay(d,{weekday:false});
 const paint=()=>{
   plan=orderPush(movers,off);const now=new Map(plan.rows.map(r=>[r.item.id,r]));
   for(const box of dialog.querySelectorAll('[data-push]')){
     const r=now.get(box.dataset.push)||(box.checked?null:all.rows.find(x=>x.item.id===box.dataset.push)),out=box.closest('label').querySelector('.orderPushDays');
     const past=r&&!r.due&&r.to.due&&r.to.scheduled.at(-1)>r.to.due;
     out.textContent=r?(r.due?'⚑ due ':'')+day(r.from)+' → '+day(r.day):'can stay';
     if(past){const w=document.createElement('span');w.className='orderPushPast';w.textContent=' · after its ⚑ '+day(r.to.due);out.append(w)}
     box.closest('label').classList.toggle('orderPushOff',!box.checked||!r);
   }
   dialog.querySelector('[value="move"]').disabled=!plan.rows.length;
   orderPushPreview(movers,plan.rows);
 };
 dialog.addEventListener('change',e=>{const box=e.target.closest('[data-push]');if(!box)return;if(box.checked)off.delete(box.dataset.push);else off.add(box.dataset.push);paint()});
 // The app's own keys stay out of the box; Esc is Cancel.
 dialog.addEventListener('keydown',e=>e.stopPropagation());
 dialog.addEventListener('close',()=>{
   const answer=dialog.returnValue||'cancel';orderPushPreviewClear();dialog.remove();
   if(answer==='move'&&plan.rows.length){
     // No checkpoint: it belongs to the move that was just made, so one Undo takes everything back.
     for(const r of plan.rows){if(r.due)r.item.dueDate=r.to.due;else r.item.scheduledDates=r.to.scheduled;touch(db,r.item)}
     render();if(editorIsOpen()&&selected)edit(selected);
     toast(`${plan.rows.length} Task${plan.rows.length===1?'':'s'} after ${movers.length===1?'it':'them'} moved too.`);
   }else if(answer==='cancel'&&undoTo&&undoStack.at(-1)===undoTo){restoreSnapshot(undoStack.pop());toast('Not moved.')}
   if(back?.isConnected&&back!==document.body)back.focus({preventScroll:true});else if(activePane==='outline')focusOutlineItem(selected);
 });
 document.body.append(dialog);dialog.showModal();paint();orderPushPlace(dialog);dialog.querySelector('[value="move"]:not(:disabled),[value="only"]')?.focus();
}
// In the Calendar: the moved Todo is outlined, the others show dashed at their new days and faded at the old ones.
function orderPushPreviewClear(){
 document.querySelectorAll('.pushGhost').forEach(e=>e.remove());
 for(const c of ['pushFrom','pushMoved'])document.querySelectorAll('.'+c).forEach(e=>e.classList.remove(c));
}
function orderPushPreview(movers,rows){
 orderPushPreviewClear();
 const body=$('calendarBody');if(calendarMode!=='weeks'||!body.getClientRects().length)return;
 const chip=(ds,id)=>[...body.querySelectorAll(`.day[data-date="${ds}"] .chip`)].find(c=>!c.classList.contains('pushGhost')&&(c.dataset.calDragItem===id||c.dataset.dueItem===id));
 for(const id of movers){const i=itemById(db,id);for(const d of orderDates(i))chip(d,id)?.classList.add('pushMoved')}
 for(const r of rows){
   const was=r.due?[r.from]:[...(r.item.scheduledDates||[])].filter(validDate).sort(),to=r.due?[r.to.due]:r.to.scheduled;
   for(const d of was)if(!to.includes(d))chip(d,r.item.id)?.classList.add('pushFrom');
   for(const d of to){
     if(was.includes(d))continue;const place=body.querySelector(`.day[data-date="${d}"] .chips`);if(!place)continue;
     const g=document.createElement('div');g.className='chip todo pushGhost';g.setAttribute('aria-hidden','true');
     g.innerHTML=`<span class="cal-code">${itemMarker(r.item,{passive:true})}<span class="calendarItemTitle">${esc(orderChipTitle(r.item))}</span></span>${r.due?'<span class="pushFlag">⚑</span>':''}`;
     place.append(g);
   }
 }
}
// Below the previewed weeks when there is room, so they stay in sight; otherwise in the middle of the window.
function orderPushPlace(dialog){
 const marks=[...document.querySelectorAll('.pushGhost,.pushMoved')].map(e=>e.closest('.weekrow')?.getBoundingClientRect()).filter(Boolean);if(!marks.length)return;
 const body=$('calendarBody').getBoundingClientRect(),h=dialog.offsetHeight,bottom=Math.max(...marks.map(r=>r.bottom)),top=Math.min(...marks.map(r=>r.top));
 const y=bottom+8+h<=innerHeight-8?bottom+8:top-8-h>=8?top-8-h:null;
 dialog.style.margin='0';dialog.style.left=Math.max(8,Math.min(body.left+42,innerWidth-dialog.offsetWidth-8))+'px';
 dialog.style.top=(y??Math.max(8,innerHeight-h-16))+'px';
}
