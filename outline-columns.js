"use strict";
// The Outline with columns. When the Outline is wide (the ⤢ button in its header fills the window, or the
// divider is dragged past OC_MIN_WIDTH), every row shows columns after its title: Status, Scheduled, Due,
// Order, Tags and more (the ▦ button chooses them, board fields included). The tree, folding, dragging,
// keys, Group by and filters stay as they are. A click on a heading sorts the rows within each parent (a
// second click turns the order round, a third goes back to your own order); only the display changes.
// Parent rows show their progress and the span of their children's dates. Status, date and list-field
// cells are edited in place; Tab moves from a row into its cells (as in OmniOutliner).
const OC_MIN_WIDTH=700,OC_TITLE_MIN=260;
const OC_COLUMNS=[['status','Status',118],['when','When',150],['scheduled','Scheduled',150],['due','Due',112],['order','Order',220],['tags','Tags',120],['parent','Parent',150],['created','Created',100],['changed','Changed',100]];
const OC_DEFAULT=['status','scheduled','due','order','tags'];
const OC_STATUS_MENU=['Todo','Waiting for','On hold','Done','Cancelled'];
const ocRead=(k,fallback)=>{try{const v=JSON.parse(localStorage.getItem(k));return v??fallback}catch{return fallback}};
const ocStore=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
let ocChosen=ocRead('ytnh-outline-columns',OC_DEFAULT),ocSort=ocRead('ytnh-outline-sort',null),ocWidths=ocRead('ytnh-outline-column-widths',{});
let ocShown=[],outlineWide=false,outlineBeside=false,ocSheet=null;
if(!Array.isArray(ocChosen))ocChosen=[...OC_DEFAULT];
if(!ocSort||typeof ocSort.key!=='string'||![1,-1].includes(ocSort.dir))ocSort=null;
if(!ocWidths||typeof ocWidths!=='object')ocWidths={};

// Every column there is: the fixed ones, then the board fields.
function ocAllColumns(){
 const fields=typeof boardFields==='function'?boardFields():[];
 return [...OC_COLUMNS.map(([key,label,width])=>({key,label,width})),...fields.map(f=>({key:'f:'+f.id,label:f.name||'Field',width:f.type==='text'?150:110,field:f}))];
}
function ocColumn(key){return ocAllColumns().find(c=>c.key===key)||null}
function ocWidth(c){return Math.max(60,Math.min(480,Number(ocWidths[c.key])||c.width))}
function outlineColumnsOn(){return ocShown.length>0}

// Which chosen columns fit: all of them in the wide Outline; when dragged wide, as many as fit, in order.
function ocFit(){
 const tree=$('tree');if(!tree||!db)return [];
 const width=tree.clientWidth;if(!outlineWide&&width<OC_MIN_WIDTH)return [];
 // With an item open beside the list, only as many as leave the titles room.
 const all=outlineWide&&!outlineBeside,out=[];let used=(outlineBeside?320:OC_TITLE_MIN)+24;
 for(const key of ocChosen){const c=ocColumn(key);if(!c)continue;const w=ocWidth(c)+8;if(!all&&used+w>width)break;used+=w;out.push(key)}
 return out;
}
function ocApplyWidths(){
 if(!ocSheet){ocSheet=new CSSStyleSheet();document.adoptedStyleSheets=[...document.adoptedStyleSheets,ocSheet]}
 ocSheet.replaceSync(ocAllColumns().map(c=>`.ocCell[data-oc="${CSS.escape(c.key)}"]{width:${ocWidth(c)}px}`).join('\n'));
}
// Called after the Outline is drawn and whenever it changes size.
function ocRefresh({redraw=true}={}){
 const next=ocFit(),changed=next.join('|')!==ocShown.join('|');
 ocShown=next;ocApplyWidths();
 const tree=$('tree'),on=outlineColumnsOn();
 tree?.classList.toggle('oc-on',on);
 // Pinned items stay out of the table: they would repeat rows with squeezed cells above the headings.
 document.querySelector('.treepanel')?.classList.toggle('oc-on',on);
 for(const key of ['order','tags'])tree?.classList.toggle('oc-has-'+key,ocShown.includes(key));
 $('outlineColumnsButton')&&($('outlineColumnsButton').hidden=!on);
 ocPaintHead();
 if(changed&&redraw)keepOutlineScroll(renderTree);
}

// ---- Values ----
const OC_WEEKDAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],OC_MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function ocDay(ds,{weekday=true}={}){
 if(!validDate(ds))return '';const d=new Date(ds+'T12:00:00');
 return (weekday?OC_WEEKDAYS[d.getDay()]+' ':'')+d.getDate()+' '+OC_MONTHS[d.getMonth()]+(d.getFullYear()!==new Date().getFullYear()?' '+d.getFullYear():'');
}
function ocDescendants(item){
 const out=[],seen=new Set(),walk=id=>{for(const k of childrenOf(db,id)){if(seen.has(k.id))continue;seen.add(k.id);out.push(k);walk(k.id)}};
 walk(item.id);return out;
}
function ocTodos(list){return list.filter(x=>x.type==='Todo'&&!x.heading&&!isRecurringTodo(x)&&x.status!=='Cancelled')}
function ocFirstScheduled(item){return [...(item.scheduledDates||[])].filter(validDate).sort()[0]||''}
function ocSortValue(item,key){
 if(!item)return '';
 if(key==='title')return (item.title||'').toLocaleLowerCase();
 if(key==='status')return item.type==='Todo'?OC_STATUS_MENU.indexOf(item.status||'Todo'):9;
 if(key==='scheduled')return ocFirstScheduled(item);
 if(key==='due')return dueDateOf(item)||'';
 if(key==='when')return itemWhen(item)?.date||'';
 if(key==='order')return typeof orderWaitsFor==='function'?orderWaitsFor(item).length?2:orderReady(item)?0:1:1;
 if(key==='tags')return (inheritedTags(db,item)[0]||'').toLocaleLowerCase();
 if(key==='parent')return (itemById(db,item.parentId)?.title||'').toLocaleLowerCase();
 if(key==='created')return item.createdAt||'';
 if(key==='changed')return item.updatedAt||'';
 if(key.startsWith('f:')){const f=boardField(key.slice(2)),v=boardValue(item,key.slice(2));if(v===undefined)return '';if(f?.type==='number')return Number(v);if(f?.type==='list'&&f.values?.length){const i=f.values.indexOf(v);return i<0?99:i}return boardValueText(f,v).toLocaleLowerCase()}
 return '';
}
// Sorts siblings for display (items, or Outline places with .item). Empty values go last either way.
function outlineColumnsSort(list){
 if(!ocSort||!outlineColumnsOn()||!Array.isArray(list)||list.length<2)return list;
 if(ocSort.key!=='title'&&!ocShown.includes(ocSort.key))return list;
 const key=ocSort.key,dir=ocSort.dir,empty=v=>v===''||v===null||v===undefined;
 return list.map((x,i)=>({x,i,v:ocSortValue(x.item||x,key)})).sort((a,b)=>{
   if(empty(a.v)!==empty(b.v))return empty(a.v)?1:-1;
   if(!empty(a.v)&&a.v!==b.v)return (typeof a.v==='number'&&typeof b.v==='number'?a.v-b.v:String(a.v).localeCompare(String(b.v)))*dir;
   return a.i-b.i;
 }).map(e=>e.x);
}

// ---- Cells ----
function ocCell(key,html,{edit=false,cls='',tip=''}={}){
 return `<span class="ocCell${cls?' '+cls:''}" role="gridcell" data-oc="${esc(key)}"${edit?' data-oc-edit="1" tabindex="-1"':''}${tip?` data-tip="${esc(tip)}"`:''}>${html}</span>`;
}
function ocEmpty(){return '<span class="ocNone ocDash">—</span>'}
function ocCellHtml(item,key){
 const todo=item.type==='Todo'&&!item.heading,kids=ocDescendants(item),todos=ocTodos(kids);
 if(key==='status'){
   if(todo){
     const st=item.status||'Todo',count=todos.length?` <span class="ocCount">${todos.filter(x=>x.status==='Done').length}/${todos.length}</span>`:'';
     // A plain Todo says nothing (its circle does); the word shows on hover and focus, and the cell still opens the list.
     return ocCell(key,`<span class="ocStatus ${statusClass(st)}${st==='Todo'?' ocStatusPlain':''}">${esc(st)}</span>${count}`,{edit:true});
   }
   if(todos.length){const done=todos.filter(x=>x.status==='Done').length,pct=Math.round(done/todos.length*100),t=today(),late=todos.filter(x=>whenGroupOf(x,t)==='1-overdue').length;
     return ocCell(key,`<span class="ocBar" aria-hidden="true"><i data-oc-pct="${pct}"></i></span><span class="ocSum">${done}/${todos.length}${late?'':' done'}</span>${late?` <span class="ocLate">· ${late} late</span>`:''}`,{cls:'ocSummary',tip:`${done} of ${todos.length} Tasks done`+(late?`; ${late} overdue`:'')})}
   return ocCell(key,`<span class="ocNone">${item.heading?'':item.type==='Note'?'Note':esc(item.type||'')}</span>`);
 }
 if(key==='scheduled'){
   if(todo||!kids.length||(item.scheduledDates||[]).length){
     const dates=[...(item.scheduledDates||[])].filter(validDate).sort(),clash=typeof orderClashes==='function'?orderClashes(item):[];
     if(isRecurringTodo(item))return ocCell(key,'<span class="ocMuted">Repeats</span>');
     const text=dates.length?(clash.length?'⚠ ':'')+ocDay(dates[0])+(dates.length>1?` <span class="ocMore">+${dates.length-1}</span>`:''):ocEmpty();
     return ocCell(key,text,{edit:!item.heading,cls:clash.length?'ocWarn':'',tip:clash.length?'Starts before '+clash.map(x=>x.title||'(untitled)').join(', ')+' is planned to end':''});
   }
   const all=kids.flatMap(k=>(k.scheduledDates||[]).filter(validDate)).sort();
   if(!all.length)return ocCell(key,ocEmpty());
   const a=all[0],b=all.at(-1);
   return ocCell(key,a===b?ocDay(a):ocDay(a)+' – '+ocDay(b),{cls:'ocSummary',tip:'Scheduled dates of the items inside'});
 }
 if(key==='due'){
   if(canHaveDueDate(item)){const due=dueDateOf(item),state=dueState(item);return ocCell(key,due?'⚑ '+ocDay(due):ocEmpty(),{edit:true,cls:state==='overdue'?'ocWarn':''})}
   const dues=todos.filter(x=>!['Done','Cancelled'].includes(x.status)).map(dueDateOf).filter(Boolean).sort();
   return dues.length?ocCell(key,ocDay(dues[0]),{cls:'ocSummary',tip:'The first due date inside'}):ocCell(key,ocEmpty());
 }
 // When: one date per row (Scheduled, else Due, else the Milestone week or Project month; done: the day it was
 // done); red when overdue. Parents show the first When of the open Todos inside.
 if(key==='when'){
   const w=itemWhen(item),t=today();
   if(!w){
     if(todo||!kids.length)return ocCell(key,ocEmpty());
     const first=todos.filter(x=>!['Done','Cancelled'].includes(x.status)).map(x=>itemWhen(x,t)?.date).filter(Boolean).sort()[0];
     return first?ocCell(key,ocDay(first),{cls:'ocSummary',tip:'The first planned day inside'}):ocCell(key,ocEmpty());
   }
   const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
   const text=w.why==='done'?'done '+ocDay(w.date):w.why==='due'?'⚑ '+ocDay(w.date):w.why==='milestone'?'◆ Week of '+ocDay(w.week,{weekday:false}):w.why==='target'?'◎ '+MONTHS[Number(w.month.slice(5,7))-1]+' '+w.month.slice(0,4):ocDay(w.date);
   const late=w.why!=='done'&&(w.date<t||(w.due&&w.due<t));
   const tip={done:'Done on this day',due:'Due date (no Scheduled date)',milestone:'Milestone week',target:'Project month',scheduled:'Next Scheduled date'}[w.why]+(late?' · overdue':'');
   return ocCell(key,esc(text),{cls:late?'ocWarn':'',tip});
 }
 if(key==='order'){const chips=typeof orderOutlineChips==='function'?orderOutlineChips(item):'';return ocCell(key,chips||ocEmpty())}
 if(key==='tags'){const tags=inheritedTags(db,item);return ocCell(key,tags.length?tags.map(t=>`<span class="outlineTag">#${esc(t)}</span>`).join(' '):'',{tip:tags.length>1?tags.map(t=>'#'+t).join(' '):''})}
 if(key==='parent'){const p=itemById(db,item.parentId);return ocCell(key,p?esc(p.title||'(untitled)'):ocEmpty())}
 if(key==='created'||key==='changed'){const v=stampDay(item[key==='created'?'createdAt':'updatedAt']);return ocCell(key,validDate(v)?ocDay(v,{weekday:false}):ocEmpty())}
 if(key.startsWith('f:')){
   const f=boardField(key.slice(2));if(!f)return '';
   const v=boardValue(item,f.id);
   if(v===undefined&&f.type==='number'&&todos.length+kids.length){const sum=kids.map(k=>boardValue(k,f.id)).filter(n=>typeof n==='number');if(sum.length)return ocCell(key,String(sum.reduce((a,b)=>a+b,0)),{cls:'ocSummary ocNumber',tip:'Sum of the items inside'})}
   return ocCell(key,v===undefined?ocEmpty():esc(boardValueText(f,v)),{edit:f.type==='list'&&!!f.values?.length,cls:f.type==='number'?'ocNumber':''});
 }
 return '';
}
// The cells of one Outline row (empty when the Outline shows no columns).
function outlineColumnCells(item){
 if(!outlineColumnsOn()||!db||!item)return '';
 return `<div class="ocCells">${ocShown.map(key=>ocCellHtml(item,key)).join('')}</div>`;
}
// Progress bars get their width here (style attributes in HTML are dropped by the CSP).
function ocPaintBars(root=$('tree')){root?.querySelectorAll('.ocBar i[data-oc-pct]').forEach(i=>i.style.width=i.dataset.ocPct+'%')}

// ---- Header ----
function ocPaintHead(){
 let head=$('outlineColumnsHead');
 if(!outlineColumnsOn()){if(head)head.hidden=true;return}
 if(!head){head=document.createElement('div');head.id='outlineColumnsHead';head.className='ocHead';head.setAttribute('role','row');$('tree').before(head);ocBindHead(head)}
 head.hidden=false;
 const arrow=key=>ocSort?.key===key?(ocSort.dir===1?' ↑':' ↓'):'';
 const cell=(key,label)=>`<button type="button" class="ocHeadCell${key==='title'?' ocHeadTitle':' ocCell'}${ocSort?.key===key?' sorted':''}" data-oc="${esc(key)}" data-oc-sort="${esc(key)}" aria-sort="${ocSort?.key===key?(ocSort.dir===1?'ascending':'descending'):'none'}">${esc(label)}${arrow(key)}</button>`;
 head.innerHTML=cell('title','Title')+`<div class="ocHeadCells">${ocShown.map(key=>{const c=ocColumn(key);return c?`<span class="ocHeadWrap"><span class="ocGrip" data-oc-grip="${esc(key)}" aria-hidden="true"></span>${cell(key,c.label)}</span>`:''}).join('')}</div><button type="button" class="ocHeadMore" data-oc-more aria-label="Show, hide or add columns" data-tip="Show, hide or add columns">+</button>`;
 ocAlignHead();
}
// The heading cells sit right above the row cells, whatever the row's padding or the scrollbar.
function ocAlignHead(){
 const head=$('outlineColumnsHead'),cells=$('tree')?.querySelector('.row .ocCells');if(!head||head.hidden||!cells)return;
 const wrap=head.querySelector('.ocHeadCells'),first=cells.querySelector('.ocCell'),hfirst=wrap.querySelector('.ocCell');if(!first||!hfirst)return;
 wrap.style.marginRight='0px';
 const shift=first.getBoundingClientRect().left-hfirst.getBoundingClientRect().left;
 wrap.style.marginRight=Math.max(0,-shift)+'px';
}
function ocBindHead(head){
 head.addEventListener('click',e=>{
   const more=e.target.closest('[data-oc-more]');if(more){document.querySelector('.ocColumnsMenu')?ocCloseMenu():ocChooseColumns(more);return}
   const b=e.target.closest('[data-oc-sort]');if(!b||head.dataset.resized)return;
   const key=b.dataset.ocSort;
   ocSort=ocSort?.key!==key?{key,dir:1}:ocSort.dir===1?{key,dir:-1}:null;
   ocStore('ytnh-outline-sort',ocSort);keepOutlineScroll(renderTree);ocPaintHead();
 });
 // Right-click on the headings: the same choice of columns.
 head.addEventListener('contextmenu',e=>{e.preventDefault();ocChooseColumns(e.target.closest('[data-oc-sort],[data-oc-more]')||head)});
 head.addEventListener('mouseover',e=>{const m=e.target.closest('[data-oc-more]');if(m&&!m.contains(e.relatedTarget))showFormatTooltip(m,900)});
 head.addEventListener('mouseout',e=>{const m=e.target.closest('[data-oc-more]');if(m&&!m.contains(e.relatedTarget))hideFormatTooltip()});
 head.addEventListener('pointerdown',e=>{
   const grip=e.target.closest('[data-oc-grip]');if(!grip)return;
   e.preventDefault();const c=ocColumn(grip.dataset.ocGrip),x0=e.clientX,w0=ocWidth(c);
   grip.setPointerCapture?.(e.pointerId);document.body.classList.add('resizing');
   const move=ev=>{ocWidths[c.key]=Math.max(60,Math.min(480,Math.round(w0-(ev.clientX-x0))));ocApplyWidths();ocAlignHead()};
   const up=()=>{grip.removeEventListener('pointermove',move);document.body.classList.remove('resizing');
     // A click without a drag changes nothing (and keeps the headings, so a double-click can reset the width).
     if(ocWidth(c)===w0)return;
     ocStore('ytnh-outline-column-widths',ocWidths);head.dataset.resized='1';setTimeout(()=>delete head.dataset.resized,0);ocRefresh()};
   grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',up,{once:true});grip.addEventListener('pointercancel',up,{once:true});
 });
 head.addEventListener('dblclick',e=>{const grip=e.target.closest('[data-oc-grip]');if(!grip)return;delete ocWidths[grip.dataset.ocGrip];ocStore('ytnh-outline-column-widths',ocWidths);ocRefresh()});
}

// ---- Small menus (status, list fields, column chooser) ----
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
function ocChooseColumns(button){
 const fixed=OC_COLUMNS.map(([key,label])=>({value:key,label,on:ocChosen.includes(key)}));
 const fields=ocAllColumns().filter(c=>c.field).map(c=>({value:c.key,label:c.label+(c.field.type==='number'?' (sum on parents)':''),on:ocChosen.includes(c.key)}));
 const choices=[{heading:'Columns'},...fixed,...(fields.length?[{separator:true},{heading:'Board fields'},...fields]:[]),{separator:true},{value:'__reset',label:'Reset to the default columns'}];
 const menu=ocMenu(button,choices,{checks:true,label:'Columns',onPick:(value,b)=>{
   if(value==='__reset')ocChosen=[...OC_DEFAULT];
   else{ocChosen=ocChosen.includes(value)?ocChosen.filter(k=>k!==value):[...ocChosen,value].sort((a,c)=>ocAllColumns().findIndex(x=>x.key===a)-ocAllColumns().findIndex(x=>x.key===c));
     b.setAttribute('aria-checked',String(ocChosen.includes(value)));b.querySelector('.ocCheck').textContent=ocChosen.includes(value)?'✓':''}
   ocStore('ytnh-outline-columns',ocChosen);ocRefresh();
   return value!=='__reset';
 }});
 menu.classList.add('ocColumnsMenu');
}

// ---- Editing a cell ----
function ocEditCell(cell){
 const row=cell.closest('.row[data-id]'),item=row&&itemById(db,row.dataset.id),key=cell.dataset.oc;if(!item)return;
 if(selected!==item.id){selected=item.id;multiSelected.clear();paintOutlineSelection();if(outlineBeside){besideFollow();cell=ocCellOf(item.id,key)||cell}}
 ocEditValue(item,key,cell,()=>ocFocusCell(item.id,key));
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
function ocClearCell(cell){
 const row=cell.closest('.row[data-id]'),item=row&&itemById(db,row.dataset.id),key=cell.dataset.oc;if(!item)return;
 if(key==='due'&&dueDateOf(item))setDueDates([item.id],null,{quiet:true});
 else if(key==='scheduled'&&!isRecurringTodo(item)&&ocFirstScheduled(item))ocSetScheduled(item,ocFirstScheduled(item),null);
 else if(key.startsWith('f:')&&boardValue(item,key.slice(2))!==undefined){if(editorIsOpen())syncModelFromRich();checkpoint();setBoardValue(item,key.slice(2),undefined);touch(db,item);render()}
 else return;
 queueMicrotask(()=>ocFocusCell(item.id,key));
}
function ocCellsOf(row){return [...(row?.querySelectorAll('.ocCell[data-oc-edit]')||[])]}
function ocCellOf(id,key){return $('tree').querySelector(`.row[data-id="${CSS.escape(id)}"] .ocCell[data-oc="${CSS.escape(key)}"][data-oc-edit]`)}
function ocFocusCell(id,key){
 const row=$('tree').querySelector(`.row[data-id="${CSS.escape(id)}"]`);if(!row)return;
 (ocCellOf(id,key)||row).focus({preventScroll:true});
}
function ocCellKey(e){
 const cell=e.target.closest?.('.ocCell[data-oc-edit]');if(!cell||e.isComposing)return;
 const row=cell.closest('.row[data-id]'),cells=ocCellsOf(row),i=cells.indexOf(cell),mods=e.metaKey||e.ctrlKey||e.altKey;
 const stop=()=>{e.preventDefault();e.stopImmediatePropagation()};
 if((e.key==='Tab'&&!mods)||(!mods&&!e.shiftKey&&['ArrowLeft','ArrowRight'].includes(e.key))){
   stop();const back=e.key==='ArrowLeft'||(e.key==='Tab'&&e.shiftKey),n=i+(back?-1:1);
   if(n<0)row.focus({preventScroll:true});else (cells[n]||cell).focus({preventScroll:true});return;
 }
 if(!mods&&!e.shiftKey&&['ArrowUp','ArrowDown'].includes(e.key)){
   stop();const rows=[...$('tree').querySelectorAll('.row[data-id]')].filter(r=>r.getClientRects().length);
   for(let j=rows.indexOf(row)+(e.key==='ArrowDown'?1:-1);j>=0&&j<rows.length;j+=e.key==='ArrowDown'?1:-1){
     const c=rows[j].querySelector(`.ocCell[data-oc="${CSS.escape(cell.dataset.oc)}"][data-oc-edit]`);
     if(c){selected=rows[j].dataset.id;multiSelected.clear();paintOutlineSelection();besideFollow();const to=ocCellOf(selected,cell.dataset.oc)||c;to.focus({preventScroll:true});to.scrollIntoView({block:'nearest'});return}
   }
   return;
 }
 if((e.key==='Enter'||e.key===' ')&&!mods){stop();ocEditCell(cell);return}
 if(['Backspace','Delete'].includes(e.key)&&!mods){stop();ocClearCell(cell);return}
 if(e.key==='Escape'){stop();row.focus({preventScroll:true});return}
 // Typing a letter in a Status or list cell opens its list at the matching choice.
 if(e.key.length===1&&!mods&&/\S/.test(e.key)&&(cell.dataset.oc==='status'||cell.dataset.oc.startsWith('f:'))){
   stop();ocEditCell(cell);const menu=document.querySelector('.ocMenu');menu?.dispatchEvent(new KeyboardEvent('keydown',{key:e.key,bubbles:true}));
 }
}

// ---- The wide Outline ----
function setOutlineWide(on){
 on=!!on&&!!db;if(on===outlineWide)return;
 if(!on&&outlineBeside)besidePaint(false); // the open item stays in the right pane
 if(on)editorBeforeWide=editorIsOpen();
 outlineWide=on;const layout=$('layout');
 if(on&&typeof setEditorFocus==='function')setEditorFocus(false);
 if(on&&typeof setBoardFocus==='function'&&typeof boardFocus!=='undefined'&&boardFocus)setBoardFocus(false);
 layout.classList.toggle('outline-wide',on);
 const b=$('outlineWideToggle');if(b){b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',on?'Show the right pane again':'Wide list with columns');b.dataset.tip=on?'Show the right pane (Esc)':'Wide list with columns';b.innerHTML=ocWideIcon(on)}
 ocRefresh();
 if(on){activePane='outline';layout.dataset.view='outline';focusOutlineItem(selected)}
 else if(typeof renderCalendar==='function'&&!editorIsOpen())renderCalendar();
}
function ocWideIcon(on){
 return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${on?'<path d="M3 12h6M21 12h-6M6 8.5 9.5 12 6 15.5M18 8.5 14.5 12l3.5 3.5"/>':'<path d="M4 12h16M7.5 8.5 4 12l3.5 3.5M16.5 8.5 20 12l-3.5 3.5"/>'}</svg>`;
}

// ---- An item open beside the wide Outline ----
// Opening an item keeps the list: the item shows at the right with its Status, dates and Order under the title,
// ↑ ↓ in the list go through the items, and Esc or Close gives the list the whole window again.
const BESIDE_MIN_WIDTH=900;
let besidePanel=false,editorBeforeWide=false; // was the editor open when the wide Outline began?
function besidePaint(on){
 outlineBeside=on;besidePanel=false;$('layout').classList.toggle('outline-beside',on);
 applySidebarState();paintEditorBack();renderBesideProps();
}
function openOutlineBeside(){
 if(!outlineWide||outlineBeside)return;
 besidePaint(true);ocRefresh();
}
function closeOutlineBeside(){
 if(!outlineBeside)return false;
 if(editorIsOpen())syncModelFromRich();
 besidePaint(false);
 // The pane goes back to what it showed before (the Calendar, unless the editor was open already).
 if(!editorBeforeWide&&appearance.defaultView!=='editor'&&editorIsOpen()){rememberEditorLocation();showCalendar({refresh:false})}
 $('layout').dataset.view='outline';activePane='outline';ocRefresh();
 focusOutlineItem(selected);$('tree').querySelector('.row.sel')?.scrollIntoView({block:'nearest'});
 return true;
}
// The item at the right is always the one selected in the list.
function besideFollow(){if(outlineBeside&&selected&&editorDisplayedId!==selected)edit(selected,{keepSearch:true})}
function renderBesideProps(){
 const box=$('besideProps');if(!box)return;
 const item=outlineBeside&&db?itemById(db,editorDisplayedId):null;
 if(!item||item.heading){box.hidden=true;box.replaceChildren();return}
 const kept=box.contains(document.activeElement)?document.activeElement.dataset.beside:null;
 const todo=item.type==='Todo',rows=[],pill=(key,text,cls='')=>`<button type="button" class="besidePill${cls}" data-beside="${esc(key)}">${esc(text)}</button>`;
 const line=(label,html)=>rows.push(`<span class="besideLabel">${label}</span><span class="besideValue">${html}</span>`);
 if(todo)line('Status',pill('status',item.status||'Todo',' ocStatus '+statusClass(item.status||'Todo')));
 if(isRecurringTodo(item))line('Scheduled','<span class="besideText">Repeats</span>');
 else{const dates=[...(item.scheduledDates||[])].filter(validDate).sort();line('Scheduled',dates.map(d=>pill('scheduled:'+d,ocDay(d))).join('')+pill('schedule',dates.length?'+':'Add date',' besideAdd'))}
 if(canHaveDueDate(item)){const due=dueDateOf(item);line('Due',due?pill('due','⚑ '+ocDay(due),dueState(item)==='overdue'?' besideLate':''):pill('due','Add date',' besideAdd'))}
 if(todo){
   const chip=(x,arrow)=>`<button type="button" class="besidePill besideOrder" data-beside-open="${esc(x.id)}" data-tip="${esc(orderChipTitle(x))}" aria-label="${esc((arrow==='←'?'Before this: ':'After this: ')+orderChipTitle(x))}">${arrow} ${esc(orderChipTitle(x))}</button>`;
   const before=orderAfterItems(item),next=orderBeforeItems(item);
   line('Order',before.map(x=>chip(x,'←')).join('')+next.map(x=>chip(x,'→')).join('')+pill('order',before.length||next.length?'+':'Add',' besideAdd'));
 }
 box.innerHTML=rows.join('');box.hidden=false;
 box.querySelectorAll('[data-beside]').forEach(b=>{const k=b.dataset.beside;if(k==='schedule')b.setAttribute('aria-label','Add a Scheduled date');else if(k==='order')b.setAttribute('aria-label','Add or change the order');else if(k==='status')b.setAttribute('aria-label','Status: '+b.textContent)});
 if(kept)box.querySelector(`[data-beside="${CSS.escape(kept)}"]`)?.focus({preventScroll:true});
}
function besideClick(e){
 const open=e.target.closest('[data-beside-open]');if(open){selectAndReveal(open.dataset.besideOpen);return}
 const b=e.target.closest('[data-beside]'),item=b&&itemById(db,editorDisplayedId);if(!item)return;
 const key=b.dataset.beside,r=b.getBoundingClientRect(),again=()=>$('besideProps').querySelector(`[data-beside="${CSS.escape(key)}"]`)?.focus({preventScroll:true});
 const pick=(value,label,fn)=>pickDateAt(r.left,r.bottom+4,value,fn,label);
 if(key==='status')ocEditValue(item,'status',b,again);
 else if(key==='schedule')pick(today(),'Schedule on',d=>ocSetScheduled(item,'',d));
 else if(key==='order')DailyPlanner.popup(r.left,r.bottom+4,orderMenuActions(item),b);
 else if(key==='due'&&!dueDateOf(item))pick(today(),'Due date',d=>setDueDates([item.id],d,{quiet:true}));
 else if(key==='due')DailyPlanner.popup(r.left,r.bottom+4,[['Change…',()=>pick(dueDateOf(item),'Due date',d=>setDueDates([item.id],d,{quiet:true}))],['Remove',()=>setDueDates([item.id],null)]],b);
 else if(key.startsWith('scheduled:')){const day=key.slice(10);DailyPlanner.popup(r.left,r.bottom+4,[['Change…',()=>pick(day,'Scheduled date',d=>ocSetScheduled(item,day,d))],['Remove',()=>ocSetScheduled(item,day,null)]],b)}
}
function initOutlineBeside(){
 const box=document.createElement('div');box.id='besideProps';box.hidden=true;box.addEventListener('click',besideClick);
 $('editor').querySelector('.editorDocument .editmeta').after(box);
 // Whatever opens an item in the editor opens it beside the list; in a small window it takes the window's right
 // pane as before. Whatever goes to the Calendar or another view leaves the wide Outline.
 const view=setView;setView=function(v){
   if(outlineWide&&v==='editor'&&selected){if(innerWidth>=BESIDE_MIN_WIDTH)openOutlineBeside();else setOutlineWide(false)}
   if(outlineWide&&v==='calendar')setOutlineWide(false);
   return view.apply(this,arguments);
 };
 const calendar=showCalendar;showCalendar=function(){if(outlineBeside){besidePaint(false);ocRefresh()}return calendar.apply(this,arguments)};
 const planner=showItemInPlanner;showItemInPlanner=function(){setOutlineWide(false);return planner.apply(this,arguments)};
 const focus=setEditorFocus;setEditorFocus=function(on){if(on)setOutlineWide(false);return focus.apply(this,arguments)};
 const full=openSelectedInFullEditor;openSelectedInFullEditor=function(){
   // Opened from the list: the keys stay there. (Shift+Enter on the open item goes on to its text.)
   const list=outlineWide&&innerWidth>=BESIDE_MIN_WIDTH&&!isTextEntry(document.activeElement)&&!$('editor').contains(document.activeElement);
   const r=full.apply(this,arguments);
   if(list&&outlineBeside){$('layout').dataset.view='outline';activePane='outline';focusOutlineItem(selected)}
   return r;
 };
 const open=edit;edit=function(){const r=open.apply(this,arguments);if(outlineBeside)renderBesideProps();return r};
 const draw=render;render=function(){const r=draw.apply(this,arguments);if(outlineBeside)renderBesideProps();return r};
 const status=renderStatus;renderStatus=function(){const r=status.apply(this,arguments);if(outlineBeside)renderBesideProps();return r};
}

function initOutlineColumns(){
 const actions=$('outlineIconActions');if(!actions||$('outlineWideToggle'))return;
 const mk=(id,label,html)=>{const b=document.createElement('button');b.type='button';b.id=id;b.setAttribute('aria-label',label);b.dataset.tip=label;b.innerHTML=html;actions.append(b);
   b.addEventListener('mouseenter',()=>showFormatTooltip(b));b.addEventListener('mouseleave',hideFormatTooltip);b.addEventListener('click',hideFormatTooltip);return b};
 const cols=mk('outlineColumnsButton','Columns','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M10 5v14M15 5v14"/></svg>');
 cols.hidden=true;cols.setAttribute('aria-haspopup','listbox');cols.onclick=()=>document.querySelector('.ocColumnsMenu')?ocCloseMenu():ocChooseColumns(cols);
 const wide=mk('outlineWideToggle','Wide list with columns',ocWideIcon(false));wide.setAttribute('aria-pressed','false');wide.onclick=()=>setOutlineWide(!outlineWide);
 const tree=$('tree');
 // After the frame: redrawing inside the observer would resize what it watches.
 let frame=0;new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{ocRefresh();ocAlignHead()})}).observe(tree);
 // Cells take their clicks before the row does: a click edits, the row is selected as well.
 tree.addEventListener('click',e=>{
   const cell=e.target.closest('.ocCell[data-oc-edit]');if(!cell||e.metaKey||e.ctrlKey||e.shiftKey)return;
   e.preventDefault();e.stopPropagation();clearTimeout(codeSingleClickTimer);activePane='outline';ocEditCell(cell);
 },true);
 tree.addEventListener('dblclick',e=>{if(e.target.closest('.ocCell[data-oc-edit]')){e.preventDefault();e.stopPropagation()}},true);
 tree.addEventListener('keydown',ocCellKey,true);
 // Tab on a row goes into its first cell.
 tree.addEventListener('keydown',e=>{
   if(e.key!=='Tab'||e.shiftKey||e.metaKey||e.ctrlKey||e.altKey||!outlineColumnsOn())return;
   const row=e.target.closest?.('.row[data-id]');if(!row||e.target!==row)return;
   const first=ocCellsOf(row)[0];if(first){e.preventDefault();e.stopImmediatePropagation();first.focus({preventScroll:true})}
 },true);
 // Esc in the wide Outline brings the right pane back (after search, menus and selections have had theirs).
 window.addEventListener('keydown',e=>{
   if(e.key!=='Escape'||!outlineWide||e.defaultPrevented||e.isComposing||isTextEntry(e.target)||document.querySelector('.ocMenu,.toolbarDatePopup,dialog[open]')||$('modalbg').classList.contains('open'))return;
   if(multiSelected.size>1||!$('groupByBox').hidden||$('outlineSearchSlot').classList.contains('search-expanded'))return;
   if(e.target.closest?.('.ocCell')||!(e.target===document.body||e.target.closest?.('#tree')))return;
   e.preventDefault();e.stopImmediatePropagation();if(!closeOutlineBeside())setOutlineWide(false);
 },true);
 // Going to another area (Ctrl/⌘+3–5, the view buttons) leaves the wide Outline; the editor (Ctrl/⌘+2) opens beside it.
 const area=focusAppArea;focusAppArea=function(n){if(Number(n)===2&&outlineWide&&selected&&innerWidth>=BESIDE_MIN_WIDTH)openOutlineBeside();else if(Number(n)>1)setOutlineWide(false);return area.apply(this,arguments)};
 initOutlineBeside();
 ocRefresh({redraw:false});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",initOutlineColumns);else initOutlineColumns();
