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
// Would linking from → to make a loop (to already comes, directly or not, before from)?
function orderMakesLoop(from,to){
 const seen=new Set(),stack=[to];
 while(stack.length){const id=stack.pop();if(id===from)return true;if(seen.has(id))continue;seen.add(id);stack.push(...(itemById(db,id)?.precedes||[]))}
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
 if(!reverse&&orderMakesLoop(from,to))return toast('That would make a loop: “'+(itemById(db,to)?.title||'(untitled)')+'” already comes before “'+(itemById(db,from)?.title||'(untitled)')+'”.'),false;
 return orderChange(from,to,(a,b)=>{a.precedes=[...(a.precedes||[]),to];b.precedes=(b.precedes||[]).filter(x=>x!==from)});
}
function orderUnlink(from,to){return orderChange(from,to,a=>{a.precedes=(a.precedes||[]).filter(x=>x!==to)})}
function orderReverse(from,to){return orderChange(from,to,(a,b)=>{a.precedes=(a.precedes||[]).filter(x=>x!==to);b.precedes=[...new Set([...(b.precedes||[]),from])]})}

// Pickers, in the style of Quick Open: Comes after… (it waits for the chosen item) and Comes before….
function chooseOrder(id,after=true){
 const item=itemById(db,id);if(!item||item.archived)return;
 const name='“'+(item.title||'(untitled)')+'”';
 chooseReference(false,target=>{
   const ok=after?orderLink(target.id,id):orderLink(id,target.id);
   if(ok)toast(after?name+' now comes after “'+(target.title||'(untitled)')+'”':name+' now comes before “'+(target.title||'(untitled)')+'”');
 },{title:after?'Comes after…':'Comes before…',prompt:after?'Choose what '+name+' waits for: it starts when that is done.':'Choose what waits for '+name+': it starts when '+name+' is done.',filter:x=>x.id!==id&&!x.heading});
}

// ---- Outline: chips under the title ----
// ⧗ after … (waits; red ⚠ when its dates come before what it waits for ends), Ready to start, → next.
function orderChipTitle(x){return x.title||'(untitled)'}
function orderOutlineChips(item){
 if(!db||item.heading)return '';
 const out=[],waits=orderWaitsFor(item),next=orderBeforeItems(item);
 if(waits.length){
   const clash=orderClashes(item),tip='Waits for '+waits.map(orderChipTitle).join(', ')+(clash.length?' · ⚠ planned before '+clash.map(orderChipTitle).join(', ')+' ends':'');
   out.push(`<button type="button" tabindex="-1" class="orderChip orderWaits${clash.length?' orderClash':''}" data-order-go="${esc(waits[0].id)}" title="${esc(tip)}" aria-label="${esc(tip)}">${clash.length?'⚠ ':''}⧗ after ${esc(orderChipTitle(waits[0]))}${waits.length>1?' +'+(waits.length-1):''}</button>`);
 }else if(orderReady(item))out.push(`<span class="orderChip orderReady" title="Everything it waits for is done">Ready to start</span>`);
 if(next.length){
   const tip='Then '+next.map(orderChipTitle).join(', ');
   out.push(`<button type="button" tabindex="-1" class="orderChip orderNext" data-order-go="${esc(next[0].id)}" title="${esc(tip)}" aria-label="${esc(tip)}">→ ${next.length===1?esc(orderChipTitle(next[0])):next.length+' next'}</button>`);
 }
 return out.join('');
}
// The Filters panel's Ready to start: hides Todos that still wait.
function orderReadyFilter(){return !!$('filterReady')?.checked}
function orderPassesFilter(item){return !orderReadyFilter()||!orderWaitsFor(item).length}

// ---- Editor Properties: Waits for / Then, with ✕ and + Comes after… ----
function orderPropertiesEditor(item){
 if(!item||item.heading)return null;
 const after=orderAfterItems(item),before=orderBeforeItems(item);
 if(item.type!=='Todo'&&!after.length&&!before.length)return null;
 const box=document.createElement('div');box.className='bvArrowList orderList';
 const row=(label,other,from,to)=>{
   const waiting=label==='Waits for'&&orderOpen(other)&&orderOpen(item);
   return `<div class="bvArrowRow${waiting?' orderOpenRow':''}"><span class="bvArrowWord">${label}</span><button type="button" class="bvArrowItem" data-open-item="${esc(other.id)}">${itemMarker(other,{passive:true})}<span>${esc(other.title||'(untitled)')}</span></button><button type="button" class="bvArrowRemove" data-unlink="${esc(from+'\u0001'+to)}" aria-label="Remove this order" title="Remove this order">✕</button></div>`;
 };
 const word=(list,first,rest)=>list.map((o,n)=>[n?rest:first,o]);
 box.innerHTML=word(after,'Waits for','and').map(([w,o])=>row(w==='and'?'Waits for':w,o,o.id,item.id)).join('')+word(before,'Then','Then').map(([w,o])=>row(w,o,item.id,o.id)).join('')
   +`<div class="orderAdd"><button type="button" class="link small" data-order-add="after">+ Comes after…</button><button type="button" class="link small" data-order-add="before">+ Comes before…</button></div>`;
 box.onclick=e=>{
   const open=e.target.closest('[data-open-item]');if(open){openSelectedInFullEditor(open.dataset.openItem);return}
   const un=e.target.closest('[data-unlink]');if(un){const [a,b]=un.dataset.unlink.split('\u0001');orderUnlink(a,b);return}
   const add=e.target.closest('[data-order-add]');if(add)chooseOrder(item.id,add.dataset.orderAdd==='after');
 };
 return box;
}

// ---- Item menu: Comes after… / Comes before… / Remove order ▸ ----
function orderMenuActions(item){
 if(!item||item.archived||item.heading)return [];
 const out=[['Comes after…',()=>chooseOrder(item.id,true),{hint:shortcutText('Mod+Alt+A')}],['Comes before…',()=>chooseOrder(item.id,false)]];
 const links=[...orderAfterItems(item).map(o=>['After “'+orderChipTitle(o)+'”',()=>orderUnlink(o.id,item.id)]),...orderBeforeItems(item).map(o=>['Before “'+orderChipTitle(o)+'”',()=>orderUnlink(item.id,o.id)])];
 if(links.length)out.push(['Remove order',links]);
 return out;
}

// Marking a Todo done while it still waits: done anyway, with a word about it.
function orderDoneWarning(item){
 const waits=orderWaitsFor(item);if(!waits.length)return;
 setTimeout(()=>toast('Done, though it waited for “'+orderChipTitle(waits[0])+'”'+(waits.length>1?' and '+(waits.length-1)+' more':'')+', which isn’t done.'),0);
}
