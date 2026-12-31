"use strict";
// Small shared parts for showing and changing one value of an item: a day in words, a list of choices under an
// element, and the status, date and list-field pickers. Used by Project tasks, the Project overview and the Calendar.
const OC_STATUS_MENU=['Todo','Waiting for','On hold','Done','Cancelled'];
const OC_WEEKDAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],OC_MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function ocDay(ds,{weekday=true}={}){
 if(!validDate(ds))return '';const d=new Date(ds+'T12:00:00');
 return (weekday?OC_WEEKDAYS[d.getDay()]+' ':'')+d.getDate()+' '+OC_MONTHS[d.getMonth()]+(d.getFullYear()!==new Date().getFullYear()?' '+d.getFullYear():'');
}
function ocTodos(list){return list.filter(x=>x.type==='Todo'&&!x.heading&&!isRecurringTodo(x)&&x.status!=='Cancelled')}
function ocFirstScheduled(item){return [...(item.scheduledDates||[])].filter(validDate).sort()[0]||''}
function ocCloseMenu(){document.querySelector('.ocMenu')?.dismiss?.()}
// A list of choices under an element. Typing picks the first choice whose letters appear in that order.
function ocMenu(anchor,choices,{current=null,onPick,label='Choose',checks=false,onClose=()=>{}}){
 ocCloseMenu();document.querySelector('.toolbarDatePopup')?.dismiss?.();
 const menu=document.createElement('div');menu.className='ocMenu';menu.setAttribute('role','listbox');menu.setAttribute('aria-label',label);
 let typed='',typedAt=0;
 menu.innerHTML=choices.map(c=>c.separator?'<hr>':c.heading?`<div class="ocMenuHead">${esc(c.heading)}</div>`:`<button type="button" role="option" data-oc-choice="${esc(c.value)}" aria-selected="${c.value===current}"${checks?` aria-checked="${!!c.on}"`:''}>${checks?`<span class="ocCheck">${c.on?'✓':''}</span>`:''}${esc(c.label)}</button>`).join('');
 const buttons=()=>[...menu.querySelectorAll('[data-oc-choice]')];
 function close(){menu.remove();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);onClose()}
 function outside(e){if(!menu.contains(e.target)&&e.target!==anchor&&!anchor.contains(e.target))close()}
 // Esc closes it wherever the focus is (a click on a choice does not move focus in every browser).
 function escape(e){if(e.key==='Escape'&&!menu.contains(e.target)){e.preventDefault();e.stopImmediatePropagation();close();anchor.focus?.({preventScroll:true})}}
 menu.dismiss=close;
 menu.onclick=e=>{const b=e.target.closest('[data-oc-choice]');if(!b)return;const keep=onPick(b.dataset.ocChoice,b);if(keep===true)return;close()};
 menu.onkeydown=e=>{
   e.stopPropagation();const list=buttons(),i=list.indexOf(document.activeElement);
   if(e.key==='Escape'){e.preventDefault();close();anchor.focus?.({preventScroll:true});return}
   if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const n=e.key==='Home'?0:e.key==='End'?list.length-1:Math.max(0,Math.min(list.length-1,i+(e.key==='ArrowDown'?1:-1)));list[n]?.focus();return}
   if(e.key==='Enter'||e.key===' '){e.preventDefault();list[i]?.click();return}
   if(e.key==='Tab'){close();return}
   if(e.key.length===1&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
     typed=(Date.now()-typedAt<900?typed:'')+e.key.toLocaleLowerCase();typedAt=Date.now();
     const fits=t=>{let j=0;for(const ch of t.toLocaleLowerCase())if(ch===typed[j])j++;return j===typed.length};
     const hit=list.find(b=>b.textContent.toLocaleLowerCase().startsWith(typed))||list.find(b=>fits(b.textContent));
     if(hit){e.preventDefault();hit.focus()}
   }
 };
 document.body.append(menu);
 const r=anchor.getBoundingClientRect();
 menu.style.left=Math.max(4,Math.min(r.left,innerWidth-menu.offsetWidth-6))+'px';
 menu.style.top=(r.bottom+3+menu.offsetHeight<=innerHeight-4?r.bottom+3:Math.max(4,r.top-menu.offsetHeight-3))+'px';
 (buttons().find(b=>b.getAttribute('aria-selected')==='true')||buttons()[0])?.focus({preventScroll:true});
 document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);
 return menu;
}
// The list or date picker of one value, at the cell or button it was opened from.
function ocEditValue(item,key,cell,back){
 if(key==='status'){
   if(item.type!=='Todo')return;
   ocMenu(cell,OC_STATUS_MENU.map(s=>({value:s,label:s})),{current:item.status||'Todo',label:'Status',onPick:s=>{if(s!==(item.status||'Todo')){applyTodoStatus(item,s);if(s==='Done'&&typeof playCompletionSound==='function')playCompletionSound()}queueMicrotask(back)}});
   return;
 }
 if(key==='scheduled'||key==='due'){
   if(key==='due'&&!canHaveDueDate(item))return toast(item.type==='Todo'?'Repeating Tasks have no due date.':'Only Tasks have a due date.');
   if(key==='scheduled'&&isRecurringTodo(item))return toast('A repeating Task’s dates are set in its Repeat settings.');
   const first=key==='due'?dueDateOf(item):ocFirstScheduled(item);
   datePickerPopup({value:first||today(),anchorRect:()=>cell.getBoundingClientRect(),label:key==='due'?'Due date':'Scheduled date',ignore:t=>cell.contains(t),onCancel:back,onPick:date=>{
     if(key==='due')setDueDates([item.id],date,{quiet:true});
     else ocSetScheduled(item,first,date);
     queueMicrotask(back);
   }});
   return;
 }
 if(key.startsWith('f:')){
   const f=boardField(key.slice(2));if(!f||f.type!=='list')return;
   const now=boardValue(item,f.id);
   ocMenu(cell,[...f.values.map(v=>({value:v,label:v})),{separator:true},{value:'\u0000',label:'None'}],{current:now,label:f.name,onPick:v=>{
     const value=v==='\u0000'?undefined:v;if(value===now)return;
     if(editorIsOpen())syncModelFromRich();checkpoint();setBoardValue(item,f.id,value);touch(db,item);render();queueMicrotask(back);
   }});
 }
}
// Moves the item's first Scheduled date (or adds one), as one undo step; null removes it.
function ocSetScheduled(item,from,to){
 if(editorIsOpen())syncModelFromRich();
 const dates=(item.scheduledDates||[]).filter(d=>d!==from);if(to)dates.push(to);
 const next=[...new Set(dates)].sort();if(next.join()===(item.scheduledDates||[]).join())return;
 const ask=orderDateWatch([item.id]);checkpoint();item.scheduledDates=next;touch(db,item);render();
 if(editorIsOpen()&&selected===item.id)edit(item.id);
 ask();
}
