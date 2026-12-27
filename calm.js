"use strict";
// Calm pass (docs/design/calm.md). Loaded after the main script; it wraps a few render functions and
// changes no data model. Two parts:
//  1. Properties show only what is set. Status, Scheduled, Due and Tags always show; an unset
//     Repeat hides behind "+ Add property"; Backlinks hide when there are none.
//  7. Rows slide to their new place after a move (FLIP), unless motion is off.
(()=>{
const motionOff=()=>document.documentElement.classList.contains('no-motion')||matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- 1. Properties ----
const PROPERTIES=[
 {key:'tags',label:'Tags',always:true,box:()=>$('tagField')?.closest('.editorOptionBlock'),isSet:i=>(i.explicitTags||[]).length>0||!!$('inheritedTagInfo')?.textContent.trim()},
 {key:'repeat',label:'Repeat',box:()=>$('recurrenceBox'),isSet:i=>!!i.recurrence?.frequency},
];
let revealedFor=null;const revealed=new Set();
function applicable(box){return box&&!box.classList.contains('hidden')}
function calmProperties(){
 if(editorIsOpen()&&$('planInfo')){const open=itemById(db,editorDisplayedId||selected);if(open)paintPlanInfo(open)}
 const item=editorIsOpen()?itemById(db,editorDisplayedId||selected):null;if(!item||!$('todoMeta'))return;
 if(revealedFor!==item.id){revealedFor=item.id;revealed.clear();closeAddMenu()}
 const missing=[];
 for(const p of PROPERTIES){
   const box=p.box();if(!box)continue;
   box.classList.remove('calmUnset');
   if(!applicable(box))continue;
   const shown=p.always||p.isSet(item)||revealed.has(p.key)||box.contains(document.activeElement);
   box.classList.toggle('calmUnset',!shown);if(!shown)missing.push(p);
 }
 // Scheduled and Due both empty: side by side on one line.
 const dates=$('todoMeta').closest('.editorPropertyRow');dates.classList.toggle('datesEmpty',canHaveDueDate(item)&&!item.dueDate&&!(item.scheduledDates||[]).length);
 const back=$('backlinksBox');if(back)back.classList.toggle('calmUnset',($('backlinksCount')?.textContent.trim()||'0')==='0');
 renderAddProperty(missing);
}
function renderAddProperty(missing){
 let host=$('calmAddProperty');
 if(!host){
   host=document.createElement('div');host.id='calmAddProperty';host.className='calmAddProperty';
   host.innerHTML='<button type="button" id="calmAddButton" aria-haspopup="menu" aria-expanded="false">+ Add property</button><div id="calmAddMenu" class="calmAddMenu" role="menu" hidden></div>';
   $('todoMeta').closest('.editorPropertyRow').after(host);
   $('calmAddButton').onclick=()=>$('calmAddMenu').hidden?openAddMenu():closeAddMenu(true);
   host.addEventListener('keydown',e=>{
     const items=[...$('calmAddMenu').querySelectorAll('button')],at=items.indexOf(document.activeElement);
     if(e.key==='Escape'&&!$('calmAddMenu').hidden){e.preventDefault();e.stopPropagation();closeAddMenu(true)}
     else if(['ArrowDown','ArrowUp'].includes(e.key)&&items.length){e.preventDefault();const n=items.length;items[at<0?(e.key==='ArrowDown'?0:n-1):(at+(e.key==='ArrowDown'?1:n-1))%n].focus()}
   });
   document.addEventListener('pointerdown',e=>{if(!host.contains(e.target))closeAddMenu()},true);
 }
 host.hidden=!missing.length;
 $('calmAddMenu').innerHTML=missing.map(p=>`<button type="button" role="menuitem" data-calm-add="${p.key}"><span>${p.label}</span>${p.hint?`<kbd title="Or type ${p.hint} while writing">${p.hint}</kbd>`:''}</button>`).join('');
 $('calmAddMenu').querySelectorAll('[data-calm-add]').forEach(b=>b.onclick=()=>revealProperty(b.dataset.calmAdd));
}
function openAddMenu(){const m=$('calmAddMenu');if(!m||!m.children.length)return;m.hidden=false;$('calmAddButton').setAttribute('aria-expanded','true');m.querySelector('button')?.focus({preventScroll:true})}
function closeAddMenu(restore=false){const m=$('calmAddMenu');if(!m||m.hidden)return;m.hidden=true;$('calmAddButton').setAttribute('aria-expanded','false');if(restore)$('calmAddButton').focus({preventScroll:true})}
// Shows a property's field and focuses it. Also used by tests and by commands that want a field.
function revealProperty(key,{focus=true}={}){
 const p=PROPERTIES.find(x=>x.key===key);if(!p)return false;
 calmProperties(); // first settle which item is open, so its reveal set isn't reset after we add to it
 revealed.add(key);closeAddMenu();calmProperties();
 const box=p.box();if(!applicable(box))return false;
 // Date fields are typed into a day-first text field; the native date input behind it stays hidden.
 const field=[...box.querySelectorAll('input:not([type=hidden]):not([type=date]),select')].find(f=>f.offsetParent&&!f.disabled);
 if(focus){field?.focus({preventScroll:true});box.scrollIntoView({block:'nearest'})}return true;
}
window.revealProperty=revealProperty;

// Re-run after anything that redraws the properties. Batched to one pass per task.
let queued=false;
function schedule(){if(queued)return;queued=true;queueMicrotask(()=>{queued=false;try{calmProperties()}catch(e){console.warn('Calm properties failed',e)}})}
for(const name of ['edit','render','renderTagField','renderDueField','renderPlanControls','renderRecurrencePattern','renderBacklinks']){
 const original=window[name];if(typeof original!=='function')continue;
 window[name]=function(...args){const result=original.apply(this,args);schedule();return result};
}
schedule();

// ---- 7. Rows slide after a move (FLIP) ----
const FLIP_LIMIT=600,FLIP_ANIMATED_LIMIT=150;
const tree=renderTree;
renderTree=function(...args){
 const host=$('tree');
 const measure=()=>{const rows=host?.querySelectorAll('.row[data-location]')||[];if(!rows.length||rows.length>FLIP_LIMIT)return null;const m=new Map();for(const r of rows)m.set(r.dataset.location,r.offsetTop);return m};
 const skip=!host||motionOff()||document.hidden||typeof draggedItemId!=='undefined'&&draggedItemId||document.activeElement===$('search');
 const before=skip?null:measure();
 const result=tree.apply(this,args);
 if(before){
   const top=host.scrollTop-100,bottom=host.scrollTop+host.clientHeight+100,moving=[];
   for(const r of host.querySelectorAll('.row[data-location]')){
     const was=before.get(r.dataset.location);if(was===undefined)continue;
     const now=r.offsetTop,delta=was-now;
     if(delta&&Math.abs(delta)<host.clientHeight*2&&now>top&&now<bottom)moving.push([r,delta]);
   }
   if(moving.length&&moving.length<=FLIP_ANIMATED_LIMIT)for(const [r,delta] of moving)r.animate([{transform:`translateY(${delta}px)`},{transform:'none'}],{duration:160,easing:'cubic-bezier(.2,.8,.2,1)'});
 }
 return result;
};
})();
