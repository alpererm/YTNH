// Task order: one Todo finishes before the next starts. Stored as "comes before" links on the earlier item
// (item.precedes = [ids]), the same link an arrow is on the Board, so drawing an arrow there and setting the
// order here are one and the same. A Todo waits while a Todo it comes after is still open (not Done or
// Cancelled); then it is Ready to start. Nothing is blocked and no dates move by themselves: a waiting Todo
// can still be scheduled and marked done (that only warns), and dates that clash are marked ⚠.

// Who comes before each item: built once per library (and after every order change), read by every view.
let orderIndexDb=null,orderIndexMap=null;
function orderInvalidate(){orderIndexMap=null}
function orderIndex(){
 if(orderIndexDb!==db||!orderIndexMap){
   orderIndexDb=db;orderIndexMap=new Map();
   for(const x of db?.items||[])for(const to of x.precedes||[]){if(to===x.id)continue;let list=orderIndexMap.get(to);if(!list)orderIndexMap.set(to,list=[]);list.push(x.id)}
 }
 return orderIndexMap;
}
function orderLive(id){const x=itemById(db,id);return x&&!x.archived?x:null}
// The items this one comes after (they come before it) and the ones it comes before.
function orderAfterItems(item){return item&&db?(orderIndex().get(item.id)||[]).map(orderLive).filter(Boolean):[]}
function orderBeforeItems(item){return item&&db?[...new Set(item.precedes||[])].filter(id=>id!==item.id).map(orderLive).filter(Boolean):[]}
function orderOpen(item){return item?.type==='Todo'&&!['Done','Cancelled'].includes(item.status)}
// The open Todos this open Todo still waits for (Notes never make anything wait).
function orderWaitsFor(item){return orderOpen(item)&&!isRecurringTodo(item)?orderAfterItems(item).filter(orderOpen):[]}
function orderReady(item){return orderOpen(item)&&!isRecurringTodo(item)&&orderAfterItems(item).some(x=>x.type==='Todo')&&!orderWaitsFor(item).length}
// Planned dates: an item starts at its first Scheduled date (or its Due date) and ends at its last one.
function orderDates(item){return [...(item.scheduledDates||[]),...(item.dueDate?[item.dueDate]:[])].filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort()}
// The Todos it waits for that are planned to end after it is scheduled or due (marked ⚠).
function orderClashes(item){
 const own=orderDates(item);if(!own.length)return [];
 return orderWaitsFor(item).filter(x=>{const end=orderDates(x).at(-1);return end&&own[0]<end});
}
// The open Todos it waits for that are late: past their Due date, or past their last Scheduled date.
function orderLate(x){const d=orderDates(x),t=today();return !!((dueDateOf(x)&&dueDateOf(x)<t)||(d.length&&d.at(-1)<t))}
function orderHeldUp(item){return orderWaitsFor(item).filter(orderLate)}
// Red ⚠: held up by a late Todo, or planned before what it waits for ends. The reason, for tooltips.
function orderWarning(item){
 const late=orderHeldUp(item),clash=orderClashes(item).filter(x=>!late.includes(x));
 const parts=[...late.map(x=>{const due=dueDateOf(x);return '⚠ held up: '+orderChipTitle(x)+(due&&due<today()?' was due '+displayDay(due):' was planned for '+displayDay(orderDates(x).at(-1)))}),
   ...(clash.length?['⚠ planned before '+clash.map(orderChipTitle).join(', ')+' ends']:[])];
 return parts.join('\n');
}
// Would linking from → to make a loop (to already comes, directly or not, before from)?
// direct: a link to → from that is about to be replaced doesn't count, only longer ways round.
function orderMakesLoop(from,to,direct=false){
 const seen=new Set(),stack=[to];
 while(stack.length){const id=stack.pop();if(id===from)return true;if(seen.has(id))continue;seen.add(id);stack.push(...(itemById(db,id)?.precedes||[]).filter(x=>!(direct&&id===to&&x===from)))}
 return false;
}
// One Undo step each. "from comes before to"; a link the other way round is replaced.
function orderChange(from,to,fn){
 const a=itemById(db,from),b=itemById(db,to);if(!a||!b||from===to)return false;
 if(editorIsOpen())syncModelFromRich();
 checkpoint();fn(a,b);
 for(const x of [a,b])if(Array.isArray(x.precedes)&&!x.precedes.length)delete x.precedes;
 touch(db,a);touch(db,b);orderInvalidate();render();
 if(editorIsOpen()&&selected)renderBoardFieldsSection(itemById(db,selected));
 return true;
}
function orderLink(from,to){
 if(from===to)return toast('An item can’t come before itself.'),false;
 if((itemById(db,from)?.precedes||[]).includes(to))return toast('That order is already set.'),false;
 // A link the other way round is replaced; any longer way round would make a loop.
 const reverse=(itemById(db,to)?.precedes||[]).includes(from);
 if(orderMakesLoop(from,to,reverse))return toast('That would make a loop: “'+(itemById(db,to)?.title||'(untitled)')+'” already comes before “'+(itemById(db,from)?.title||'(untitled)')+'”.'),false;
 return orderChange(from,to,(a,b)=>{a.precedes=[...(a.precedes||[]),to];b.precedes=(b.precedes||[]).filter(x=>x!==from)});
}
// For marks applied while an item is typed or made (< and >): no Undo step or render of its own, since the
// caller makes one for the whole change. A link the other way round is replaced; a longer loop is refused.
function orderLinkRaw(from,to){
 const a=itemById(db,from),b=itemById(db,to);if(!a||!b||from===to||(a.precedes||[]).includes(to))return false;
 const reverse=(b.precedes||[]).includes(from);
 if(orderMakesLoop(from,to,reverse)){toast('That would make a loop: “'+(b.title||'(untitled)')+'” already comes before “'+(a.title||'(untitled)')+'”.');return false}
 a.precedes=[...(a.precedes||[]),to];if(reverse){b.precedes=b.precedes.filter(x=>x!==from);if(!b.precedes.length)delete b.precedes}
 touch(db,a);touch(db,b);orderInvalidate();return true;
}
// What < and > offer: Todos, Milestones and Projects (all Todos), never Notes, headings or the item itself.
function orderCandidates(ownId=null){return activeItems(db).filter(i=>i.type==='Todo'&&!i.heading&&!i.archived&&i.id!==ownId)}
function orderKindOf(i){return i?.milestone?'Milestone':i?.target?'Project':'Todo'}
// A new Todo, Milestone (this week) or Project (this month) made from a < or > mark, beside the item it's linked to.
function makeOrderItem(title,kind='Todo',parentId=null){
 const it=createItem(db,'Todo',parentId&&itemById(db,parentId)?parentId:null);it.title=String(title||'').trim()||'(untitled)';
 if(kind==='Milestone')it.milestone={targetWeek:isoWeekKey(today())};
 if(kind==='Project'){const m=today().slice(0,7);it.target={startMonth:m,endMonth:m}}
 if(!it.parentId)placeNewItemFirst(db,it);
 touch(db,it);return it;
}
function orderUnlink(from,to){return orderChange(from,to,a=>{a.precedes=(a.precedes||[]).filter(x=>x!==to)})}
function orderReverse(from,to){
 if(orderMakesLoop(to,from,true))return toast('That would make a loop: “'+(itemById(db,from)?.title||'(untitled)')+'” also comes before “'+(itemById(db,to)?.title||'(untitled)')+'” through other items.'),false;
 return orderChange(from,to,(a,b)=>{a.precedes=(a.precedes||[]).filter(x=>x!==to);b.precedes=[...new Set([...(b.precedes||[]),from])]})}

// Pickers, in the style of Quick Open: What comes before this (it waits for the chosen item) and after this.
function chooseOrder(id,after=true){
 const item=itemById(db,id);if(!item||item.archived)return;
 const name='“'+(item.title||'(untitled)')+'”';
 chooseReference(false,target=>{
   const ok=after?orderLink(target.id,id):orderLink(id,target.id);
   if(ok)toast(after?name+' now comes after “'+(target.title||'(untitled)')+'”':name+' now comes before “'+(target.title||'(untitled)')+'”');
 },{title:after?'What comes before this':'What comes after this',prompt:after?'Choose what '+name+' waits for: it starts when that is done.':'Choose what waits for '+name+': it starts when '+name+' is done.',filter:x=>x.id!==id&&!x.heading&&x.type==='Todo',allowCreate:true,createOrder:['Todo','Milestone','Project'],
   // A new one goes beside the item it's linked to.
   created:target=>{if(item.parentId&&target.parentId!==item.parentId){try{moveItem(db,target.id,item.parentId)}catch{}}}});
}

// ---- Outline: chips under the title ----
// ← before (what it comes after; dashed while it still waits, red ⚠ when its dates come before what it waits
// for ends) and → next. One item: the chip names it. Several: "← 2 before" or "→ 3 next". A click opens a small
// menu of them, also for one. Hovering shows the full titles. Finished Todos before it are left out.
function orderStillBefore(item){return orderAfterItems(item).filter(x=>x.type!=='Todo'||orderOpen(x))}
function orderChipTitle(x){return x.title||'(untitled)'}
function orderChip(item,list,kind,{cls='',lead='',tip=''}={}){
 const arrow=kind==='before'?'←':'→',one=list.length===1;
 const text=one?orderChipTitle(list[0]):list.length+(kind==='before'?' before':' next');
 const full=(tip?tip+' · ':'')+(one?orderChipTitle(list[0]):(kind==='before'?'Before this: ':'After this: ')+list.map(orderChipTitle).join(', '));
 const target=`data-order-menu="${kind}" data-order-of="${esc(item.id)}" aria-haspopup="menu"`;
 return `<button type="button" tabindex="-1" class="orderChip ${kind==='before'?'orderBefore':'orderNext'}${cls}" ${target} data-tip="${esc(full)}" aria-label="${esc((kind==='before'?'Before this: ':'After this: ')+list.map(orderChipTitle).join(', '))}"><span class="orderChipText">${lead}${arrow} ${esc(text)}</span></button>`;
}
function orderOutlineChips(item){
 if(!db||item.heading)return '';
 const out=[],before=orderStillBefore(item),waits=orderWaitsFor(item),next=orderBeforeItems(item);
 if(before.length){
   const warn=orderWarning(item);
   out.push(orderChip(item,before,'before',{cls:(waits.length?' orderWaits':'')+(warn?' orderClash':''),lead:warn?'⚠ ':'',
     tip:warn?warn.replace(/\n/g,' · '):waits.length&&waits.length<before.length?'Still waits for '+waits.map(orderChipTitle).join(', '):''}));
 }
 if(next.length)out.push(orderChip(item,next,'next'));
 return out.join('');
}
// ---- Outline rows: a small sign after the title instead of chips ----
// ⧗ while it waits (red ⚠ when held up by a late Todo or when the dates clash), →N when Todos wait for it.
// A click opens the same small list as the chips, also for one item. Hover names them.
function orderSignButton(item,list,kind,{cls='',text,tip}){
 const target=`data-order-menu="${kind}" data-order-of="${esc(item.id)}" aria-haspopup="menu"`;
 return `<button type="button" tabindex="-1" class="orderSign ${kind==='before'?'orderBefore':'orderNext'}${cls}" ${target} data-tip="${esc(tip)}" aria-label="${esc(tip.replace(/\n/g,' · '))}">${text}</button>`;
}
function orderOutlineSign(item){
 if(!db||item.heading)return '';
 const out=[],waits=orderWaitsFor(item),next=orderBeforeItems(item);
 if(waits.length){
   const warn=orderWarning(item);
   out.push(orderSignButton(item,orderStillBefore(item),'before',{cls:warn?' orderClash':' orderWaits',text:warn?'⚠':'⧗',
     tip:(warn?warn+'\n':'')+'Waits for '+waits.map(orderChipTitle).join(', ')}));
 }
 if(next.length)out.push(orderSignButton(item,next,'next',{text:'→'+next.length,tip:'After this: '+next.map(orderChipTitle).join(', ')}));
 return out.length?`<span class="orderSigns">${out.join('')}</span>`:'';
}
// The menu of a "← 2 before" or "→ 3 next" chip: each item with its marker; a click selects it.
function orderChipMenu(chip){
 document.querySelector('.orderMenu')?.dismiss?.();
 const item=itemById(db,chip.dataset.orderOf);if(!item)return;
 const kind=chip.dataset.orderMenu,list=kind==='before'?orderStillBefore(item):orderBeforeItems(item);
 const menu=document.createElement('div');menu.className='orderMenu';menu.setAttribute('role','menu');menu.setAttribute('aria-label',kind==='before'?'Before this':'After this');
 menu.innerHTML=`<div class="orderMenuHead">${kind==='before'?'Before this':'After this'}</div>`+list.map(x=>`<button type="button" role="menuitem" data-order-pick="${esc(x.id)}" data-tip="${esc(orderChipTitle(x)+(orderWaitsFor(item).includes(x)?' · not done yet':''))}">${itemMarker(x,{passive:true})}<span>${esc(orderChipTitle(x))}</span></button>`).join('');
 const buttons=()=>[...menu.querySelectorAll('[data-order-pick]')];
 const close=()=>{menu.remove();hideFormatTooltip();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true)};
 const outside=e=>{if(!menu.contains(e.target)&&!chip.contains(e.target))close()};
 const key=e=>{
   if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();chip.closest('.row')?.focus({preventScroll:true});return}
   const list=buttons(),i=list.indexOf(document.activeElement);
   if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();list[i<0?0:Math.max(0,Math.min(list.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus()}
   else if((e.key==='Enter'||e.key===' ')&&i>=0){e.preventDefault();e.stopImmediatePropagation();list[i].click()}
   else if(e.key==='Tab')close();
 };
 menu.dismiss=close;
 menu.onclick=e=>{const b=e.target.closest('[data-order-pick]');if(!b)return;close();selectAndReveal(b.dataset.orderPick)};
 document.body.append(menu);
 const r=chip.getBoundingClientRect();
 menu.style.left=Math.max(4,Math.min(r.left,innerWidth-menu.offsetWidth-6))+'px';
 menu.style.top=(r.bottom+3+menu.offsetHeight<=innerHeight-4?r.bottom+3:Math.max(4,r.top-menu.offsetHeight-3))+'px';
 buttons()[0]?.focus({preventScroll:true});
 document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key,true);
}
// Chips and their menus anywhere (Outline, pinned items, columns): the menu opens before the row takes the
// click, and hovering a chip or a menu item shows its full text.
document.addEventListener('click',e=>{
 const chip=e.target.closest?.('[data-order-menu]');if(!chip)return;
 e.preventDefault();e.stopPropagation();
 if(document.querySelector('.orderMenu')?.dataset.for===chip.dataset.orderOf+chip.dataset.orderMenu){document.querySelector('.orderMenu').dismiss();return}
 orderChipMenu(chip);const m=document.querySelector('.orderMenu');if(m)m.dataset.for=chip.dataset.orderOf+chip.dataset.orderMenu;
},true);
document.addEventListener('dblclick',e=>{if(e.target.closest?.('[data-order-menu]')){e.preventDefault();e.stopPropagation()}},true);
const ORDER_TIPS='.orderChip[data-tip],.orderSign[data-tip],.orderMenu [data-tip],.bvArrowItem[data-tip]';
document.addEventListener('mouseover',e=>{
 const el=e.target.closest?.(ORDER_TIPS);if(!el||el.contains(e.relatedTarget))return;
 showFormatTooltip(el,el.closest('.orderMenu')?700:900); // slow enough not to pop up while the mouse passes by
});
document.addEventListener('mouseout',e=>{const el=e.target.closest?.(ORDER_TIPS);if(el&&!el.contains(e.relatedTarget))hideFormatTooltip()});
// The Filters panel's Ready to start: hides Todos that still wait.
function orderReadyFilter(){return !!$('filterReady')?.checked}
function orderPassesFilter(item){return !orderReadyFilter()||!orderWaitsFor(item).length}
// How many Todos Ready to start hides: those that wait and that the other filters would show.
function orderHiddenCount(){
 const box=$('filterReady');if(!box?.checked||!db)return 0;
 box.checked=false;
 try{return activeItems(db).filter(i=>i.type==='Todo'&&!i.heading&&orderWaitsFor(i).length&&itemPassesDisplayFilters(i)).length}finally{box.checked=true}
}

// ---- Editor Properties: Before this / After this (was Waits for / Then, with ✕ and + Comes after… ----
function orderPropertiesEditor(item){
 if(!item||item.heading)return null;
 const after=orderAfterItems(item),before=orderBeforeItems(item);
 if(item.type!=='Todo'&&!after.length&&!before.length)return null;
 const box=document.createElement('div');box.className='bvArrowList orderList';
 // Nothing set yet: one link instead of two empty lists.
 if(!after.length&&!before.length){
   if(item.archived)return null;
   box.classList.add('orderNone');box.innerHTML='<button type="button" class="link small" data-order-new aria-haspopup="menu" data-tip="What comes before or after this Task">+ Order</button>';
   const b=box.firstChild;b.onclick=()=>{const r=b.getBoundingClientRect();DailyPlanner.popup(r.left,r.bottom+4,orderMenuActions(item),b)};
   return box;
 }
 // The word above, its Todos below it over the full width.
 const row=(label,other,from,to)=>{
   const waiting=label==='Before this'&&orderOpen(other)&&orderOpen(item);
   return `<div class="bvArrowRow${waiting?' orderOpenRow':''}" data-order-word="${label}"><button type="button" class="bvArrowItem" data-open-item="${esc(other.id)}" data-tip="${esc(orderChipTitle(other))}">${itemMarker(other,{passive:true})}<span>${esc(other.title||'(untitled)')}</span></button><button type="button" class="bvArrowRemove" data-unlink="${esc(from+'\u0001'+to)}" aria-label="Remove this order" title="Remove this order">✕</button></div>`;
 };
 const group=(label,side,rows,add)=>`<div class="orderBlock" data-order-group="${side}"><div class="orderWord">${label}</div>${rows}<button type="button" class="link small" data-order-add="${side}" aria-label="${side==='after'?'Add a Task before this':'Add a Task after this'}">${add}</button></div>`;
 box.innerHTML=group('Before this','after',after.map(o=>row('Before this',o,o.id,item.id)).join(''),'+ Add')
   +group('After this','before',before.map(o=>row('After this',o,item.id,o.id)).join(''),'+ Add');
 box.onclick=e=>{
   const open=e.target.closest('[data-open-item]');if(open){openSelectedInFullEditor(open.dataset.openItem);return}
   const un=e.target.closest('[data-unlink]');if(un){const [a,b]=un.dataset.unlink.split('\u0001');orderUnlink(a,b);return}
   const add=e.target.closest('[data-order-add]');if(add)chooseOrder(item.id,add.dataset.orderAdd==='after');
 };
 return box;
}

// ---- Item menu: What comes before this… / after this… / Remove order ▸ ----
function orderMenuActions(item){
 if(!item||item.archived||item.heading||item.type!=='Todo')return [];
 const out=[['What comes before this…',()=>chooseOrder(item.id,true),{hint:shortcutText('Mod+Alt+A')}],['What comes after this…',()=>chooseOrder(item.id,false)]];
 const links=[...orderAfterItems(item).map(o=>['Before this: “'+orderChipTitle(o)+'”',()=>orderUnlink(o.id,item.id)]),...orderBeforeItems(item).map(o=>['After this: “'+orderChipTitle(o)+'”',()=>orderUnlink(item.id,o.id)])];
 if(links.length)out.push(['Remove order',links]);
 return out;
}

// Marking a Todo done while it still waits: done anyway, with a word about it (in the message with Undo).
function orderDoneWarning(item){
 const waits=orderWaitsFor(item);if(!waits.length)return '';
 return 'Done, though it waited for “'+orderChipTitle(waits[0])+'”'+(waits.length>1?' and '+(waits.length-1)+' more':'')+', which isn’t done';
}
