// Board view: the children of an item as cards, drawn by the Boards app's own board (boards-embed.js, through
// boards-host.js and boards-bridge.js, at the end of this file). Opened with the Board button next to Calendar and
// Projects. This file keeps which board shows, Focus Mode, the fields of the item panel, and the board fields that
// items keep (with their dialogs, used from the command palette and the item menu).
//
// Kept in the library (saved like everything else, one Undo step per change):
//   db.boardFields  = [{id, name, type: list|several|text|number|date|checkbox, values: [..]}]  the fields of every board
//   item.boardValues = {fieldId: value}                                                            an item's values
//   item.boardViews (db.boardTopViews for the top level) = {active, list: [{id, name, x, y, show: [fieldId]}]}

const BOARD_FIELD_TYPES=[['list','One from a list'],['several','Several from a list'],['text','Text'],['number','Number'],['date','Date'],['checkbox','Checkbox']];
// The board on show: an item id, or '' for the top level. It stays while the selection is one of its cards;
// an item with nothing inside shows the board it sits on.
let boardViewId=null;
const boardEsc=s=>esc(String(s??''));
const boardUid=p=>p+Math.random().toString(36).slice(2,9);

// ---- Fields and values ----
function boardFields(){return Array.isArray(db?.boardFields)?db.boardFields.filter(f=>f&&typeof f.id==='string'&&BOARD_FIELD_TYPES.some(([t])=>t===f.type)):[]}
function boardField(id){return boardFields().find(f=>f.id===id)||null}
function boardValue(item,fid){return item?.boardValues?.[fid]}
// Values are kept in a plain form: list and text a string, several a list, number a number, date YYYY-MM-DD,
// checkbox true. An empty value is left out.
function boardCleanValue(f,v){
 if(f.type==='several'){const list=(Array.isArray(v)?v:[v]).map(x=>String(x??'').trim()).filter(Boolean);return list.length?[...new Set(list)]:undefined}
 if(f.type==='number'){if(v===''||v===null||v===undefined)return undefined;const n=Number(String(v).replace(',','.'));return Number.isFinite(n)?n:undefined}
 if(f.type==='date'){
   if(v&&typeof v==='object'&&validDate(v.from)&&validDate(v.to))return v.from===v.to?v.from:v.from<v.to?{from:v.from,to:v.to}:{from:v.to,to:v.from};
   return validDate(v)?v:undefined;
 }
 if(f.type==='checkbox')return v===true||v==='true'?true:undefined;
 const s=String(v??'').trim();return s||undefined;
}
function setBoardValue(item,fid,v){
 const f=boardField(fid);if(!f)return;
 const clean=boardCleanValue(f,v),values={...(item.boardValues||{})};
 if(clean===undefined)delete values[fid];else values[fid]=clean;
 if(Object.keys(values).length)item.boardValues=values;else delete item.boardValues;
}
function boardValueText(f,v){
 if(v===undefined||v===null||v==='')return '';
 if(f.type==='several')return v.join(', ');
 if(f.type==='date')return typeof v==='object'?displayDay(v.from)+' → '+displayDay(v.to):displayDay(v);
 if(f.type==='checkbox')return v?'Yes':'';
 return String(v);
}

// ---- Which board ----
// The items shown as cards: the children, with the items under a heading in place of the heading (a heading's
// own board shows its section).
function boardItemsFor(id){
 const out=[];
 for(const x of childrenOf(db,id||null)){if(x.heading)out.push(...childrenOf(db,x.id).filter(c=>!c.heading));else out.push(x)}
 return out;
}
function boardOnItsCards(id){return !!id&&boardItemsFor(boardViewId).some(x=>x.id===id)}
// The board an item opens: its own when it has items inside (a heading always: its section), else the one it
// sits on (with it as a card).
function boardHomeOf(id){
 if(!id||childrenOf(db,id).length||itemById(db,id)?.heading)return id||'';
 let p=itemById(db,id)?.parentId||'';
 if(p&&itemById(db,p)?.heading)p=itemById(db,p).parentId||'';
 return p;
}
// The board for the current selection: unchanged while a card of it is selected.
function boardSyncToSelection(){
 const id=selected&&itemById(db,selected)&&!itemById(db,selected).archived?selected:'';
 // With nothing selected (after Undo removed it, say) the board stays; selecting another item moves it.
 if(boardViewId===null||(id&&id!==boardViewId&&!boardOnItsCards(id)))boardViewId=boardHomeOf(id);
 if(boardViewId&&!itemById(db,boardViewId))boardViewId='';
}
function boardViewItem(){return db&&boardViewId?itemById(db,boardViewId)||null:null}
// The path and the chips open a board: its item becomes the selection (Top clears it).
function openBoardOf(id){
 boardViewId=id||'';
 if(id){selected=id;revealOutlineItem(id)}else{selected=null;multiSelected.clear();paintOutlineSelection()}
 renderCalendarContents();updateCalendarPeriodTitle();
}

// ---- Focus Mode ----
// Focus Mode for the Board: the Outline (and the Daily Planner) step aside so the board fills the window.
// F11 / Ctrl+Cmd+F or the bar's button; Esc or the same key brings them back; leaving the Board ends it.
let boardFocus=false;
function boardFocusActive(){return boardFocus&&calendarMode==='board'&&!$('calendarBody').classList.contains('hidden')}
function setBoardFocus(on){
 on=!!on&&calendarMode==='board';if(on===boardFocus)return;boardFocus=on;
 $('layout').classList.toggle('board-focus',on);
 if(on)window.dailyPlanner?.suspend();
 const b=document.querySelector('[data-board-full]');if(b){b.setAttribute('aria-pressed',String(on));b.title=(on?'Leave Focus Mode':'Focus Mode: the board fills the window')+' ('+shortcutText(IS_MAC?'Ctrl+Mod+F':'F11')+')'}
 if(calendarMode==='board')renderCalendar();
}
function renderBoardView(w){return renderBoardsEmbed(w)}

// ---- Fields: the dialog, and the values of one item ----
function openBoardFieldsDialog(){
 const rows=boardFields().map(f=>({...f,values:[...(f.values||[])]}));
 const draw=()=>{
   $('modalExtra').innerHTML=`<div class="bvFields">${rows.map((f,i)=>`<div class="bvFieldRow" data-i="${i}">
     <input class="field" data-k="name" aria-label="Field name" value="${boardEsc(f.name)}">
     <select class="field" data-k="type" aria-label="Field type">${BOARD_FIELD_TYPES.map(([t,n])=>`<option value="${t}"${f.type===t?' selected':''}>${n}</option>`).join('')}</select>
     <input class="field" data-k="values" aria-label="Values, separated by commas" placeholder="Values, separated by commas" value="${boardEsc(f.values.join(', '))}"${f.type==='list'||f.type==='several'?'':' hidden'}>
     <button type="button" class="bvFieldDelete" data-del="${i}" aria-label="Delete the field ${boardEsc(f.name)}" title="Delete">✕</button></div>`).join('')}
     <button type="button" class="bvFieldAdd">Add field</button></div>`;
   const box=$('modalExtra');
   box.querySelectorAll('.bvFieldRow').forEach(r=>{const f=rows[r.dataset.i];
     r.querySelectorAll('[data-k]').forEach(el=>el.oninput=el.onchange=()=>{const k=el.dataset.k;
       if(k==='values')f.values=el.value.split(',').map(s=>s.trim()).filter(Boolean);else f[k]=el.value;
       if(k==='type')r.querySelector('[data-k="values"]').hidden=!(f.type==='list'||f.type==='several')})});
   box.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{rows.splice(Number(b.dataset.del),1);draw()});
   box.querySelector('.bvFieldAdd').onclick=()=>{rows.push({id:boardUid('f'),name:'Field '+(rows.length+1),type:'list',values:[]});draw();box.querySelector('.bvFieldRow:last-of-type [data-k="name"]')?.select()};
 };
 modal('Board fields','Fields every board can show and be laid out by. Each item keeps its own values.','Save',()=>{
   const next=rows.map(f=>({id:f.id,name:String(f.name||'').trim()||'Field',type:f.type,...(f.type==='list'||f.type==='several'?{values:[...new Set(f.values)]}:{})}));
   const gone=new Set(boardFields().map(f=>f.id).filter(id=>!next.some(f=>f.id===id)));
   checkpoint();
   db.boardFields=next;if(!next.length)delete db.boardFields;
   // A deleted field takes its values with it.
   if(gone.size)for(const it of db.items)if(it.boardValues&&Object.keys(it.boardValues).some(k=>gone.has(k))){for(const k of gone)delete it.boardValues[k];if(!Object.keys(it.boardValues).length)delete it.boardValues}
   db.updatedAt=now();markDirty();render();if(editorIsOpen()&&selected)renderBoardFieldsSection(itemById(db,selected));
 });
 document.querySelector('.modal')?.classList.add('wideModal');
 draw();
}
// Inputs for an item's values; a change is saved at once (one Undo step).
function boardValuesEditor(item){
 const box=document.createElement('div');box.className='bvValues';
 for(const f of boardFields()){
   const v=boardValue(item,f.id),row=document.createElement('label');row.className='bvValueRow';
   const name=`<span class="label">${boardEsc(f.name)}</span>`;
   if(f.type==='list')row.innerHTML=`${name}<select class="field" data-f="${boardEsc(f.id)}"><option value=""></option>${[...new Set([...(f.values||[]),...(v&&!(f.values||[]).includes(v)?[v]:[])])].map(x=>`<option${x===v?' selected':''}>${boardEsc(x)}</option>`).join('')}</select>`;
   else if(f.type==='several')row.innerHTML=`${name}<span class="bvChecks">${(f.values||[]).map(x=>`<label><input type="checkbox" data-f="${boardEsc(f.id)}" value="${boardEsc(x)}"${(v||[]).includes(x)?' checked':''}> ${boardEsc(x)}</label>`).join('')||'<em>No values yet</em>'}</span>`;
   else if(f.type==='checkbox')row.innerHTML=`${name}<input type="checkbox" data-f="${boardEsc(f.id)}"${v?' checked':''}>`;
   else if(f.type==='date'){const from=typeof v==='object'?v.from:v||'',to=typeof v==='object'?v.to:'';
     row.innerHTML=`${name}<span class="bvRange"><input class="field" type="date" data-f="${boardEsc(f.id)}" data-part="from" aria-label="${boardEsc(f.name)}" value="${boardEsc(from)}"><span>→</span><input class="field" type="date" data-f="${boardEsc(f.id)}" data-part="to" aria-label="${boardEsc(f.name)} until" value="${boardEsc(to)}"></span>`}
   else row.innerHTML=`${name}<input class="field" data-f="${boardEsc(f.id)}" type="${f.type==='number'?'number':'text'}" value="${boardEsc(v??'')}">`;
   box.append(row);
 }
 box.addEventListener('change',e=>{
   const el=e.target.closest('[data-f]');if(!el)return;const f=boardField(el.dataset.f);if(!f)return;
   const part=p=>box.querySelector(`[data-f="${CSS.escape(f.id)}"][data-part="${p}"]`)?.value||'';
   const value=f.type==='date'?(part('from')&&part('to')?{from:part('from'),to:part('to')}:part('from')||part('to')):f.type==='several'?[...box.querySelectorAll(`[data-f="${CSS.escape(f.id)}"]:checked`)].map(c=>c.value):f.type==='checkbox'?el.checked:el.value;
   const before=JSON.stringify(boardValue(item,f.id)??null);
   const probe={boardValues:{...(item.boardValues||{})}};setBoardValue(probe,f.id,value);
   if(JSON.stringify(probe.boardValues?.[f.id]??null)===before)return;
   checkpoint();setBoardValue(item,f.id,value);touch(db,item);render();
 });
 return box;
}
function openBoardValuesDialog(item){
 modal('Board fields',`The values of “${item.title||'Untitled'}”.`,'Done',()=>{});
 const box=$('modalExtra');box.innerHTML='';
 if(boardFields().length)box.append(boardValuesEditor(item));
 else box.innerHTML='<p>There are no board fields yet.</p>';
 const add=document.createElement('button');add.type='button';add.className='bvFieldAdd';add.textContent='Edit fields…';add.onclick=()=>{closeModalShell();setTimeout(openBoardFieldsDialog,0)};box.append(add);
}
// In the editor's Properties: the item's board fields (when the library has any).
function renderBoardFieldsSection(item){
 const host=document.querySelector('#editor .editorOptions');if(!host)return;
 let sec=$('boardFieldsBox');
 const arrows=item&&orderPropertiesEditor(item);
 if(!item||(!boardFields().length&&!arrows)){sec?.remove();return}
 if(!sec){sec=document.createElement('div');sec.id='boardFieldsBox';sec.className='boardFieldsBox';host.append(sec)}
 sec.innerHTML='';
 if(boardFields().length){sec.insertAdjacentHTML('beforeend','<div class="bvSectionHead">Board fields</div>');sec.append(boardValuesEditor(item))}
 if(arrows){if(!arrows.classList.contains('orderNone'))sec.insertAdjacentHTML('beforeend','<div class="bvSectionHead">Order</div>');sec.append(arrows)}
}


// A new selection opens that item's board, unless it is one of the cards on the board (only when the Board view shows).
function boardViewFollowSelection(){
 if(calendarMode!=='board'||!db||editorIsOpen())return;
 const w=$('calendarBody');if(!w||w.classList.contains('hidden'))return;
 const before=boardViewId;boardSyncToSelection();
 if(w.dataset.boardFor===boardViewId&&before===boardViewId){renderBoardsEmbed(w);return}
 renderCalendarContents();updateCalendarPeriodTitle();
}
// Entering the Board view: from an open item, the board inside that item (also when it is still empty); else the
// selected item's board.
function enterBoardView(){
 const open=editorIsOpen()&&itemById(db,editorDisplayedId);
 // Another item selected meanwhile (in the Outline, say) goes before the one the editor shows.
 if(open&&!open.archived&&(!selected||selected===open.id)){selected=open.id;boardViewId=open.id}else boardViewId=null;
}

// ---- The side panel ----
// On the board the item panel (item-panel.js) is drawn inside the board's own panel: the selected card with the same
// tabs as everywhere, or the selected arrow. How the board looks is under Display, beside the view's name; fields
// and arrow types are in Settings → Board. Each change is its own Undo step.
function boardPanelShown(){return calendarMode==='board'&&!$('calendarBody')?.classList.contains('hidden')&&!!BoardsHost.root&&!BoardsHost.root.classList.contains('no-pane')}
function setBoardPanel(on){
 if(on&&window.dailyPlanner?.visible)window.dailyPlanner.open(false);
 if(BoardsHost.app){bxSyncPane(!!window.dailyPlanner?.visible);if(!!on!==boardPanelShown()){BoardsHost.app.togglePane();if(on)BoardsHost.app.renderPane()}}
 rightPanelLabels();
}
// While the Daily Planner is open the board's panel steps aside (it keeps whether it was open).
function bxSyncPane(day){
 const root=BoardsHost.root;if(!root)return;
 const off=day||localStorage.getItem('ytnh-boards:board.pane')==='off';if(root.classList.contains('no-pane')===off)return;
 root.classList.toggle('no-pane',off);if(!off&&BoardsHost.app?.doc)BoardsHost.app.renderPane();if(BoardsHost.app?.fitting&&root.isConnected)requestAnimationFrame(()=>BoardsHost.app.zoomFit());
}
function renderBoardPanel(){if(typeof rightPanelLabels==='function')rightPanelLabels()}
function boardPanelChange(item,fn){
 if(editorIsOpen())syncModelFromRich();
 checkpoint();fn(item);touch(db,item);render();
}
// The selected card's properties (the Card tab), each change its own Undo step. Built like the editor's Properties:
// labels above full-width fields, the editor's date fields ("Add date" and a calendar) with the dates as chips
// below, the tags inside one field, Board fields and Order under bold headings, and actions as plain links.
function itemPanelTitle(pane,item){
 const kids=childrenOf(db,item.id).length,onBoard=calendarMode==='board'&&!editorIsOpen()&&kids&&item.id!==boardViewId;
 pane.insertAdjacentHTML('beforeend',`<section class="bpSection bpHead"><div class="bpTitleRow">${itemMarker(item)}<textarea rows="1" class="field bpTitle" data-bp="title" aria-label="Title" placeholder="Untitled">${boardEsc(item.title||'')}</textarea><button type="button" class="bpOpen" data-bp-open-editor title="Open in the editor">Open</button></div>${onBoard?`<div class="bpActions"><button type="button" data-board-open="${boardEsc(item.id)}">Open its board (${kids} inside) ›</button></div>`:''}</section>`);
 const field=pane.querySelector('.bpTitle'),fit=()=>{field.style.height='auto';if(field.scrollHeight)field.style.height=field.scrollHeight+'px'};
 field.addEventListener('input',()=>{if(/\n/.test(field.value))field.value=field.value.replace(/\s*\n\s*/g,' ');fit()});requestAnimationFrame(fit);
}
function boardCardSections(pane,item){
 const todo=item.type==='Todo',sec=(label,el,group=false)=>{const s=document.createElement('section');s.className='bpSection'+(group?' bpGroup':'');s.innerHTML=!label?'':group?`<div class="bpHeading">${boardEsc(label)}</div>`:`<div class="bpLabel">${boardEsc(label)}</div>`;if(typeof el==='string')s.insertAdjacentHTML('beforeend',el);else if(el)s.append(el);pane.append(s);return s};
 if(todo){
   const kind=planKindOf(item),field=(key,label,value,hint)=>`<label>${label}<input class="field" data-bp="${key}" type="text" autocomplete="off" placeholder="${hint}" value="${boardEsc(value)}"></label>`;
   sec('Plan as',planSegHTML(kind)+(kind==='milestone'?`<div class="planFields">${field('planWeek','Week',weekLabel(item.milestone.targetWeek),'W48 2026')}</div>`:kind==='target'?`<div class="planFields">${field('planStart','Start month',monthText(item.target.startMonth),'MM/YYYY')}${field('planEnd','End month',monthText(item.target.endMonth),'MM/YYYY')}</div>`:'')+'<div class="targetError" role="alert"></div>'+planInfoHTML(item)).classList.add('bpPlan');
 }
 if(todo)sec('Status',`<select class="field" data-bp="status" aria-label="Status">${TODO_STATUSES.map(s=>`<option value="${boardEsc(s)}"${(item.status||'Todo')===s?' selected':''}>${boardEsc(s)}</option>`).join('')}</select>`);
 // The editor's date field: type DD/MM/YYYY or pick from the calendar.
 const dateField=(key,label,value)=>{const s=sec(label,`<input type="date" class="field" data-bp="${key}" aria-label="${label}" min="1900-01-01" max="2150-12-31">`);s.classList.add('bpDateBox');const input=s.querySelector('input');input.value=value||'';dayFirstField(input,{popup:true});const t=s.querySelector('.dayFirstText');if(t)t.placeholder='Add date';return s};
 if(isRecurringTodo(item))sec('Scheduled','<p class="bpNote">Repeats. Change its dates in the editor.</p>');
 else{
   const dates=(item.scheduledDates||[]).filter(validDate).sort();
   const s=dateField('schedule','Scheduled','');
   if(dates.length)s.insertAdjacentHTML('beforeend',`<div class="dates">${dates.map(d=>`<span class="datechip"><button type="button" class="dateJumpBtn" data-bp-jump="${d}" title="Show this day in the Calendar">${boardEsc(displayDay(d))}</button><button type="button" class="dateRemoveBtn" data-bp-unschedule="${d}" aria-label="Remove ${boardEsc(displayDay(d))}">×</button></span>`).join('')}</div>`);
 }
 if(canHaveDueDate(item)){
   const due=validDate(item.dueDate)?item.dueDate:'';
   const dueBox=dateField('due','Due',due);dueBox.classList.toggle('late',!!due&&!['Done','Cancelled'].includes(item.status)&&due<today());
   // Both empty: side by side on one line.
   const when=dueBox.previousElementSibling;if(!due&&when?.classList.contains('bpDateBox')&&!when.querySelector('.dates')){const pair=document.createElement('div');pair.className='bpDatePair';when.before(pair);pair.append(when,dueBox)}
 }
 const own=normalizeTagList(item.explicitTags||[]),inline=ownTags(item).filter(t=>!own.includes(t));
 sec('Tags',`<div class="field tagField">${own.map(t=>`<span class="tagChip">#${boardEsc(t)}<button type="button" data-bp-untag="${boardEsc(t)}" aria-label="Remove tag ${boardEsc(t)}">×</button></span>`).join('')}${inline.map(t=>`<span class="tagChip inTextTag" title="Written in the text">#${boardEsc(t)}</span>`).join('')}<input class="bpTagInput" data-bp="tag" aria-label="Add tag" placeholder="Add tag" autocomplete="off" spellcheck="false"></div>`);
 if(boardFields().length)sec('Board fields',boardValuesEditor(item),true);
 // Repeating has fields of its own in the editor: this opens it there.
 if(todo&&!item.recurrence?.frequency&&!item.archived)pane.insertAdjacentHTML('beforeend','<button type="button" class="bpAddProperty" data-bp-add aria-haspopup="menu">+ Add property</button>');
 const order=orderPropertiesEditor(item);if(order)sec(order.classList.contains('orderNone')?'':'Order',order,true);
}
function boardPanelEvents(p){
 const item=()=>selected&&itemById(db,selected);
 // On Enter and on leaving the field, as in the editor.
 const addTags=(it,field)=>{const own=normalizeTagList(it.explicitTags||[]),next=[...new Set([...own,...normalizeTagList(field.value.split(','))])];if(next.length!==own.length)boardPanelChange(it,x=>{x.explicitTags=next})};
 p.addEventListener('click',e=>{
   const it=item(),b=e.target.closest('button');if(!b)return;
   if(!it)return;
   if(b.matches('[data-bp-open-editor]')){openSelectedInFullEditor(it.id);return}
   if(b.matches('[data-bp-add]')){const at=b.getBoundingClientRect(),open=key=>()=>{openSelectedInFullEditor(it.id);selectSidebarTab('properties');revealProperty(key)};DailyPlanner.popup(at.left,at.bottom+4,[['Repeat…',open('repeat')]],b);return}
   if('plan' in b.dataset){const kind=b.dataset.plan,month=monthText(today().slice(0,7));if(kind!==planKindOf(it)){if(editorIsOpen())syncModelFromRich();setItemPlan(it,kind,weekLabel(isoWeekKey(today())),month,month);queueMicrotask(()=>p.querySelector(`[data-plan="${kind}"]`)?.focus({preventScroll:true}))}return}
   if(b.matches('[data-board-open]')){openBoardOf(b.dataset.boardOpen);return}
   if(b.dataset.bpJump){const d=b.dataset.bpJump;$('weekMode')?.click();jumpToDate(d);return} // as in the editor: that day in the Calendar
   if(b.dataset.bpUnschedule){const d=b.dataset.bpUnschedule;boardPanelChange(it,x=>{x.scheduledDates=(x.scheduledDates||[]).filter(y=>y!==d)});return}
   if(b.matches('[data-bp-undue]')){setDueDates([it.id],null);return}
   if(b.dataset.bpUntag){const t=b.dataset.bpUntag;boardPanelChange(it,x=>{x.explicitTags=normalizeTagList(x.explicitTags||[]).filter(y=>y!==t)});return}
 });
 p.addEventListener('change',e=>{
   const it=item();if(!it)return;const k=e.target.dataset.bp;
   if(k==='schedule'){const d=e.target.value;if(validDate(d)&&!(it.scheduledDates||[]).includes(d)){const ask=orderDateWatch([it.id]);boardPanelChange(it,x=>{x.scheduledDates=[...(x.scheduledDates||[]),d].sort()});ask()}else e.target.value='';return}
   if(k==='due'){const d=e.target.value;if(!d||validDate(d))setDueDates([it.id],d||null,{quiet:true});return}
   if(k?.startsWith('plan')){const v=n=>p.querySelector(`[data-bp="${n}"]`)?.value||'';p.querySelector('.bpPlan .targetError').textContent=setItemPlan(it,planKindOf(it),v('planWeek'),v('planStart'),v('planEnd'));return}
   if(k==='tag'){addTags(it,e.target);return}
   if(k==='title'){const v=e.target.value.trim();if(v!==(it.title||''))boardPanelChange(it,x=>{x.title=v})}
   else if(k==='status'&&e.target.value!==(it.status||'Todo')){const v=e.target.value;if(editorIsOpen())syncModelFromRich();checkpoint();setItemCompletionStatus(it,v);touch(db,it);if(fadesOut(it,v))startCompletionGrace(it,{stay:true,keep:true});else{cancelCompletionGrace(it.id);render()}}
 });
 p.addEventListener('mousedown',e=>{if(e.target.matches?.('.tagField')){e.preventDefault();e.target.querySelector('[data-bp="tag"]')?.focus()}});
 p.addEventListener('keydown',e=>{
   const it=item();if(!it)return;
   if(e.target.dataset.bp==='title'&&e.key==='Enter'){e.preventDefault();e.target.blur()}
   if(e.target.dataset.bp==='title'&&e.key==='Escape'){e.preventDefault();e.stopPropagation();e.target.value=it.title||'';e.target.blur()}
   if(e.target.dataset.bp==='tag'&&e.key==='Enter'){
     e.preventDefault();addTags(it,e.target);
     queueMicrotask(()=>p.querySelector('[data-bp="tag"]')?.focus());
   }
 });
}
// Tooltips in the board's panel that carry data-tip (the date formats' examples), and in YTNH's own list of options.
document.addEventListener('mouseover',e=>{
 const el=e.target.closest?.(':is(#bx-paneBody,#bx-displayPop) [data-tip],#activeSelectOptions [data-tip]');if(!el||el.contains(e.relatedTarget))return;
 showFormatTooltip(el,500);
});
document.addEventListener('mouseout',e=>{const el=e.target.closest?.(':is(#bx-paneBody,#bx-displayPop) [data-tip],#activeSelectOptions [data-tip]');if(el&&!el.contains(e.relatedTarget))hideFormatTooltip()});
document.addEventListener('keydown',e=>{
 if(e.code!=='Backslash'||e.shiftKey||e.altKey||!(IS_MAC?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey)||!boardPanelReachable()||isTextEntry(e.target))return;
 e.preventDefault();e.stopImmediatePropagation();toggleItemPanel();
},true);
function boardPanelReachable(){return calendarMode==='board'&&!$('calendarBody')?.classList.contains('hidden')&&!$('modalbg')?.classList.contains('open')}

// ---- The Boards app's own board (boards-embed.js, boards-host.js, boards-bridge.js) ----
// The Board view shows the Boards interface itself, working on the library: what it changes goes into the items
// (one Undo step each, YTNH's Undo), and what changes in YTNH is drawn again on it. Enter or a double-click opens
// a card in the editor. YTNH's own shortcuts (new item, Quick Open, search, zoom…) stay YTNH's on the board.
let bxPrev=null,bxQuiet=false,bxHost=null;
const bxSame=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Keys the board leaves to YTNH: its app-wide shortcuts, and the Boards app's file, help and project keys.
function bxBlockKey(e){
 const mod=IS_MAC?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey;
 if(e.key==='?'&&!mod)return true;
 if(!mod)return false;
 if(e.code==='Backslash'||e.code==='Comma'||e.code==='Period'||e.code==='Equal'||e.code==='Minus')return true;
 if(/^Digit[0-9]$/.test(e.code))return true;
 return ['KeyK','KeyN','KeyT','KeyO','KeyP','KeyS','KeyF','KeyI','KeyE','KeyJ','KeyL','KeyG'].includes(e.code)||e.code==='KeyD'&&e.shiftKey;
}
function bxIo(){return {
 rootClass:'bx-ytnh',
 load:()=>({doc:bxPrev,name:'Top'}),
 save:()=>{},
 blockKey:bxBlockKey,
 changed:d=>{
  if(bxQuiet||!bxPrev)return;
  const res=BoardsBridge.apply(bxPrev,d);bxPrev=JSON.parse(JSON.stringify(d));
  if(!res.changed)return;
  if(res.created.length===1)selected=res.created[0];
  bxQuiet=true;try{render()}finally{bxQuiet=false}
 },
 navigated:id=>{
  if(bxQuiet)return;
  boardViewId=id||'';
  // Up a level (Ctrl/⌘+↑): the card you came from is selected on the board outside, and in the Outline.
  const came=[...(BoardsHost.app?.selected||[])],from=came.length===1&&came[0]!==id&&itemById(db,came[0])?came[0]:null;
  if(from){selected=from;multiSelected.clear();revealOutlineItem(from)}
  else if(id){selected=id;revealOutlineItem(id)}else{selected=null;multiSelected.clear();paintOutlineSelection()}
  bxQuiet=true;try{renderCalendarContents();updateCalendarPeriodTitle()}finally{bxQuiet=false}
 },
 selected:ids=>{
  if(bxQuiet||ids.length!==1||ids[0]===selected)return;
  selected=ids[0];multiSelected.clear();revealOutlineItem(ids[0]);paintOutlineSelection();
 },
 undo:()=>{if(typeof undo==='function')undo()},
 redo:()=>{if(typeof redo==='function')redo()},
 openCard:id=>{selected=id;openSelectedInFullEditor(id)},
 // YTNH's filters and search, as in the Calendar: filters (type, status, recurrence, Show inactive, Ready to
 // start, Hide recurring) leave cards off the board; search (text, #tags, status:) and branch zoom dim the rest.
 cardFilter:()=>bxFilterTest(),
 decorate:()=>bxPaintSearch(),
 // The side panel: YTNH's tabs and content for the selected card. In Display, Totals, Tidy, grid lines and
 // calculations along arrows are left out. Fields and arrow types open in YTNH's Settings.
 panel:{tabs:()=>itemPanelTabButtons(),tab:()=>itemPanelTab,setTab:setItemPanelTab,card:bxCardPane,omit:['totals','tidy','lines','calc'],openSettings:openBoardSettings}
}}
function bxFilterTest(){
 const state=calendarSharedFilterState();
 return id=>{const it=itemById(db,id);if(!it)return true;
   return calendarItemMatchesType(it,state)&&calendarStatusMatches(it,it.status,state)&&(it.type!=='Todo'||orderPassesFilter(it))};
}
function bxPaintSearch(){
 const root=BoardsHost.root;if(!root)return;
 const state=calendarSharedFilterState(),on=calendarSearchActive(state);
 for(const el of root.querySelectorAll('.card[data-id]')){const it=itemById(db,el.dataset.id);el.classList.toggle('ytnhSearchMiss',on&&!!it&&!calendarItemMatchesSearch(it,state))}
}
// What the board's cards depend on in YTNH besides the library: when it changes, the board is drawn again.
function bxFilterKey(){return JSON.stringify([calendarSharedFilterState(),showDoneItems(),orderReadyFilter(),branchZoomRoot,!!db?.settings?.hideRecurring,selectedItemTypes()])}
let bxLastFilterKey='';
// The item panel's content inside the board's panel: one element, filled again for the selected card (with no card
// selected, for the item selected in the Outline).
let bxCardBox=null;
function bxCardPane(id){
 if(!bxCardBox){bxCardBox=document.createElement('div');bxCardBox.className='bxCard';boardPanelEvents(bxCardBox)}
 const own=id||selected||'',item=own&&itemById(db,own)&&!itemById(db,own).archived?itemById(db,own):null;
 fillItemPanel(bxCardBox,item);
 return bxCardBox;
}
// ---- Settings → Board: fields and arrow types ----
// The Boards app's own pages, working on the library, so they need its interface: when the Board hasn't been shown
// yet (or is not on screen) it is kept out of sight meanwhile.
let bxSettingsRedraw=null;
function bxEnsureApp(){
 bxHost=bxHost||Object.assign(document.createElement('div'),{className:'bxHost'});
 if(!bxHost.isConnected){let park=$('bxPark');if(!park){park=document.createElement('div');park.id='bxPark';document.body.append(park)}park.append(bxHost)}
 const next=BoardsBridge.build(boardViewId||'');
 if(!BoardsHost.app){bxPrev=next;bxLastFilterKey=bxFilterKey();bxMount();return}
 if(!BoardsHost.root.isConnected)bxHost.append(BoardsHost.root);
 if(!bxSame(next,bxPrev)){bxPrev=next;bxQuiet=true;try{BoardsHost.app.refresh(JSON.parse(JSON.stringify(next)))}finally{bxQuiet=false}}
}
function boardSettingsPanel(){
 const host=document.createElement('div');host.className='boardSettings';bxSettingsRedraw=null;
 if(!db){host.innerHTML='<p class="muted">Open a library to set its board fields and arrow types.</p>';return host}
 host.innerHTML='<p class="muted">Saved in this library, for every board.</p><h3>Properties</h3><div class="bx-root bx-ytnh boardSettingsPage" data-page="props"></div><h3>Arrow types</h3><div class="bx-root bx-ytnh boardSettingsPage" data-page="arrows"></div>';
 const draw=()=>{
   if(!host.isConnected)return;if(!BoardsHost.app||BoardsHost.app.doc===bxFirstDoc){requestAnimationFrame(draw);return}
   const y=host.parentElement.scrollTop;
   for(const p of host.querySelectorAll('.boardSettingsPage')){p.dataset.theme=document.body.dataset.theme==='dark'?'dark':'light';p.replaceChildren();BoardsHost.app.settingsPage(p.dataset.page,p,draw)}
   host.parentElement.scrollTop=y;
 };
 bxSettingsRedraw=draw;requestAnimationFrame(()=>{if(host.isConnected){bxEnsureApp();draw()}});
 return host;
}
function openBoardSettings(page){
 if(!$('settingsPanel-board')?.isConnected||!$('modalbg').classList.contains('open'))openSettings();
 else bxSettingsRedraw?.();
 $('settingsTab-board')?.click();
 if(page==='arrows')requestAnimationFrame(()=>requestAnimationFrame(()=>document.querySelector('.boardSettings [data-page=arrows]')?.previousElementSibling.scrollIntoView({block:'start'})));
}
// It starts with an empty board of its own and loads YTNH's a moment later.
let bxFirstDoc=null;
// The board's headings in YTNH's words: Notes have no status, and the weeks around now have names.
BoardQuery.names.of=(prop,key)=>{
 if(key===BoardQuery.EMPTY)return prop.id==='todo-status'?'Notes':prop.type==='date'?'No date':null;
 if(prop.type!=='date'||BoardQuery.binOf(prop)!=='week')return null;
 const now=today(),next=new Date(now+'T12:00:00');next.setDate(next.getDate()+7);
 return key===BoardQuery.binKey('week',now)?'This week':key===BoardQuery.binKey('week',iso(next))?'Next week':null;
};
function bxMount(){
 BoardsHost.mount(bxHost,bxIo());bxFirstDoc=BoardsHost.app.doc;if(typeof setRightPanelWidth==='function')setRightPanelWidth(rightPanelWidth,{save:false});bxApplyTheme();bxTrackPane();bxSyncPane(!!window.dailyPlanner?.visible);
 // It fits the board to its size once laid out, and again when YTNH's panes change its size (while fitting).
 new ResizeObserver(()=>requestAnimationFrame(()=>{if(BoardsHost.app?.fitting&&bxHost.isConnected&&bxHost.clientWidth)BoardsHost.app.zoomFit()})).observe(bxHost);
}
function renderBoardsEmbed(w){
 boardSyncToSelection();
 const next=BoardsBridge.build(boardViewId||'');
 if(!bxHost||!w.contains(bxHost)){
  w.innerHTML='';w.dataset.boardFor=boardViewId||'';
  bxHost=bxHost||document.createElement('div');bxHost.className='bxHost';w.append(bxHost);w.classList.add('bxOn');
 }
 BoardsHost.setActive(true);
 if(!BoardsHost.app){
  bxPrev=next;bxLastFilterKey=bxFilterKey();bxMount();
  return;
 }
 if(!BoardsHost.root.isConnected||BoardsHost.root.parentElement!==bxHost)bxHost.append(BoardsHost.root);
 const key=bxFilterKey(),filterChanged=key!==bxLastFilterKey;bxLastFilterKey=key;
 if(!bxSame(next,bxPrev)){bxPrev=next;bxQuiet=true;try{BoardsHost.app.refresh(JSON.parse(JSON.stringify(next)))}finally{bxQuiet=false}}
 else if(filterChanged){bxQuiet=true;try{BoardsHost.app.renderBoard()}finally{bxQuiet=false}}
 const sel=selected&&BoardsHost.app.doc&&BoardModel.card(BoardsHost.app.doc,selected)?[selected]:[];
 // Several cards selected on the board, YTNH's item among them: the board keeps them all.
 if(!(sel.length&&BoardsHost.app.selected.has(sel[0]))&&!bxSame([...BoardsHost.app.selected],sel)){bxQuiet=true;try{BoardsHost.app.select(sel)}finally{bxQuiet=false}}
}
// The side panel's width, for the styles that put it beside YTNH's top row (styles/review-2026-11.css).
let bxPaneObserver=null;
function bxTrackPane(){
 const pane=BoardsHost.root?.querySelector('#bx-pane'),main=$('calendarBody')?.parentElement;if(!pane||!main||bxPaneObserver)return;
 bxPaneObserver=new ResizeObserver(()=>{const w=Math.round(pane.getBoundingClientRect().width);if(w)main.style.setProperty('--bx-pane-w',w+'px')});
 bxPaneObserver.observe(pane);
 // Resizing it with its own handle resizes the other panels at the right too.
 BoardsHost.root.querySelector('#bx-paneResize')?.addEventListener('lostpointercapture',()=>setRightPanelWidth(parseFloat(localStorage.getItem('ytnh-boards:board.paneWidth'))));
}
// The board follows YTNH's light or dark theme.
function bxApplyTheme(){if(BoardsHost.root)BoardsHost.root.dataset.theme=document.body.dataset.theme==='dark'?'dark':'light'}
window.addEventListener('notes-theme-changed',()=>{bxApplyTheme();if(BoardsHost.app&&calendarMode==='board')BoardsHost.app.renderBoard()});
// Leaving the Board view: the board stops listening to the keyboard.
function boardsEmbedLeave(){if(typeof BoardsHost!=='undefined')BoardsHost.setActive(false);$('calendarBody')?.classList.remove('bxOn')}
