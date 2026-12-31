// The right panel is about the selected item, the same in every view: Properties, Headings and Files.
// The editor has it as its side panel (app.html), the board draws it in its own panel (board-view.js, bxCardPane),
// and the Calendar and Projects have it here (#itemPanel). The Daily Planner is about a day, so it has its own
// button (the clock, left of the panel button) and takes the panel's place while it is open: closing it brings the
// panel back if that was open. Outside the editor the panel also shows the first lines of the item's text.
const ITEM_PANEL_TABS=[['properties','Properties'],['headings','Headings'],['files','Files']];
const ITEM_PANEL_KEY='ytnh-item-panel-open';
let itemPanelTab='properties',itemPanelOpen=(()=>{try{return localStorage.getItem(ITEM_PANEL_KEY)==='1'}catch{return false}})();
let itemHistoryOpen=false,itemNotesAll=null,itemPanelSignature='';

// ---- One width for every panel at the right ----
// The Daily Planner, this panel, the editor's side panel and the board's panel share it: resizing one resizes all.
// It is measured to the edge of the window's pane, so the editor's panel (12 px in from there) is that much narrower.
const RIGHT_PANEL_WIDTH_KEY='ytnh-right-panel-width',RIGHT_PANEL_DEFAULT=300,RIGHT_PANEL_MIN=240,RIGHT_PANEL_MAX=640,EDITOR_PANEL_INSET=12;
let rightPanelWidth=RIGHT_PANEL_DEFAULT;
function setRightPanelWidth(width,{save=true}={}){
 rightPanelWidth=Math.round(Math.max(RIGHT_PANEL_MIN,Math.min(RIGHT_PANEL_MAX,Number(width)||RIGHT_PANEL_DEFAULT)));
 const w=rightPanelWidth+'px';
 document.querySelector('.mainpanel').style.setProperty('--right-panel-width',w);
 document.querySelector('#dailyPlanner .planGrip')?.setAttribute('aria-valuenow',String(rightPanelWidth));
 if(rightPanelWidth===RIGHT_PANEL_DEFAULT)delete sidebarState.width;else sidebarState.width=rightPanelWidth-EDITOR_PANEL_INSET;applySidebarWidth();if(editorIsOpen())updateWritingWidth();
 if(typeof BoardsHost!=='undefined')BoardsHost.root?.style.setProperty('--pane-w',w);
 if(save)try{localStorage.setItem(RIGHT_PANEL_WIDTH_KEY,String(rightPanelWidth));localStorage.setItem('ytnh-boards:board.paneWidth',w);saveSidebarState()}catch{}
}
{let saved=0;try{saved=Number(localStorage.getItem(RIGHT_PANEL_WIDTH_KEY))}catch{}setRightPanelWidth(saved||RIGHT_PANEL_DEFAULT,{save:false})}

// ---- Parts shared by the editor's panel, the Calendar's and the board's ----
const itemStamp=t=>new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function itemHistoryRows(item){
 const next=isRecurringTodo(item)?nextActiveOccurrence(item):null;
 return `<dl><dt>Created</dt><dd>${esc(itemStamp(item.createdAt))}</dd><dt>Changed</dt><dd>${esc(itemStamp(item.updatedAt))} <button type="button" class="itemHistoryButton" data-item-history="${esc(item.id)}">History…</button></dd>${next?`<dt>Next</dt><dd>${esc(displayDay(next))}</dd>`:''}</dl>`;
}
// Folded until you open it; it then stays open while you go from item to item.
function historyDetails(item,links=''){
 const box=document.createElement('details');box.className='itemHistory';box.open=itemHistoryOpen;
 box.innerHTML='<summary>History and links</summary><div class="itemHistoryBody">'+itemHistoryRows(item)+links+'</div>';
 box.addEventListener('toggle',()=>{if(box.isConnected)itemHistoryOpen=box.open});
 return box;
}
function linkedFromHTML(item){
 const links=backlinksFor(item.id);
 return links.length?`<div class="linkedFrom"><span>Linked from</span>${links.map(x=>`<button type="button" class="backlinkItem" data-linked-from="${esc(x.id)}" title="Open ${esc(x.title||'(untitled)')}">${itemMarker(x,{passive:true})}<span>${esc(x.title||'(untitled)')}</span></button>`).join('')}</div>`:'';
}
document.addEventListener('click',e=>{const b=e.target.closest?.('.itemHistory [data-item-history]');if(b)openItemHistory(b.dataset.itemHistory)});

// In the editor: under the item's own fields, with the editor's list of links to it.
let editorHistorySignature='';
function renderEditorHistory(){
 const host=$('sidebar-properties'),item=db&&selected&&editorIsOpen()?itemById(db,selected):null,back=$('backlinksBox');if(!host||!back)return;
 let box=$('editorHistory');
 if(!item){if(box)box.hidden=true;return}
 const signature=JSON.stringify([item.id,item.createdAt,item.updatedAt,item.scheduledDates,item.recurrence]);
 if(!box){
   box=historyDetails(item);box.id='editorHistory';host.append(box);box.querySelector('.itemHistoryBody').append(back);
   back.querySelector('.backlinksHead strong').textContent='Linked from';
 }else if(signature!==editorHistorySignature)box.querySelector('dl').outerHTML=itemHistoryRows(item);
 editorHistorySignature=signature;box.hidden=false;if(box.open!==itemHistoryOpen)box.open=itemHistoryOpen;
}
function openItemDetails(){
 if(!selected)return;itemHistoryOpen=true;
 if(!editorIsOpen())edit(selected);selectSidebarTab('properties');renderEditorHistory();
 $('editorHistory')?.scrollIntoView({block:'nearest'});
}

// ---- The first lines of the text ----
const NOTES_PREVIEW_LINES=60;
function checkLineNumbers(text){
 const out=[];let fence=null;
 String(text||'').split('\n').forEach((line,n)=>{
   const f=line.match(/^(`{3,}|~{3,})(.*)$/);
   if(fence){if(new RegExp('^'+fence[0]+'{'+fence.length+',}\\s*$').test(line))fence=null;return}
   if(f){fence=f[1];return}
   if(/^[ \t]*- \[[ xX]\] /.test(line))out.push(n);
 });
 return out;
}
// whole: the full text without a heading or Show all, for a Project's overview; only its links and checkboxes react.
function notesPreview(item,{whole=false}={}){
 const text=String(item.content||'');if(!text.trim())return null;
 const box=document.createElement('section');box.className='bpSection bpGroup bpNotes';
 // Blank lines at the end would only leave a gap under the full text.
 const lines=(whole?text.replace(/\n\s*$/,''):text).split('\n'),all=whole||itemNotesAll===item.id;
 box.innerHTML='<div class="bpHeading">Notes</div><div class="richEditor bpNotesText"></div><button type="button" class="bpNotesAll" hidden></button>';
 const body=box.querySelector('.bpNotesText'),more=box.querySelector('.bpNotesAll');
 body.innerHTML=markdownToEditorHTML((all?lines:lines.slice(0,NOTES_PREVIEW_LINES)).join('\n'));
 body.querySelectorAll('[contenteditable]').forEach(el=>el.removeAttribute('contenteditable'));
 // A picture is named, not loaded.
 body.querySelectorAll('[data-mdblock=image]').forEach(el=>{const name=el.querySelector('[role=img]')?.getAttribute('aria-label');el.className='bpNotesPicture';el.textContent='Picture'+(name?': '+name:'')});
 body.querySelectorAll('.inlineTodo').forEach(paintInlineTodo);
 const paint=()=>{
   const open=itemNotesAll===item.id;body.classList.toggle('cut',!open);
   const over=lines.length>NOTES_PREVIEW_LINES||body.scrollHeight>body.clientHeight+4;
   body.classList.toggle('fade',!open&&over);more.hidden=!open&&!over;more.textContent=open?'Show less':'Show all';
 };
 if(whole){box.className='poNoteBody';box.querySelector('.bpHeading').remove();more.remove()}else{body.classList.toggle('cut',!all);requestAnimationFrame(paint)}
 more.onclick=()=>{itemNotesAll=itemNotesAll===item.id?null:item.id;if(lines.length>NOTES_PREVIEW_LINES)box.replaceWith(notesPreview(item));else paint()};
 body.addEventListener('click',e=>{
   const check=e.target.closest('input.md-check');
   if(check){
     const n=checkLineNumbers(text)[[...body.querySelectorAll('input.md-check')].indexOf(check)];if(n===undefined)return;
     checkpoint();const now=item.content.split('\n');now[n]=now[n].replace(/^([ \t]*- \[)[ xX]\]/,'$1'+(check.checked?'x':' ')+']');item.content=now.join('\n');touch(db,item);render();itemPanelRepaint();return;
   }
   e.preventDefault();
   const link=e.target.closest('a[href]'),ref=e.target.closest('.mdref[data-ref-id]'),todo=e.target.closest('.inlineTodo'),file=e.target.closest('.attachmentRef');
   if(inlineMarkerHit(e)){toggleInlineTodo(todo);itemPanelRepaint();return}
   if(file)openAttachmentChip(file);
   else if(link)openEditorLink(link.getAttribute('href'));
   else if(ref&&itemById(db,ref.dataset.refId))openSelectedInFullEditor(ref.dataset.refId);
   else if(todo&&itemById(db,todo.dataset.inlineTodo))openSelectedInFullEditor(todo.dataset.inlineTodo);
   else if(!whole&&getSelection()?.isCollapsed!==false)openSelectedInFullEditor(item.id);
 });
 return box;
}

// ---- The panel's content outside the editor ----
function itemPanelTabButtons(){return ITEM_PANEL_TABS.map(([key,label])=>({key,label}))}
function setItemPanelTab(tab){itemPanelTab=ITEM_PANEL_TABS.some(([k])=>k===tab)?tab:'properties';
 if(sidebarState.tab!==itemPanelTab){sidebarState.tab=itemPanelTab;applySidebarState()}itemPanelRepaint()}
function itemHeadingList(item){
 const host=document.createElement('div');host.className='bpHeadings';const list=markdownHeadings(item.content);
 if(!list.length){host.innerHTML='<p class="bpEmpty">This item has no headings.</p>';return host}
 list.forEach((h,index)=>{const b=document.createElement('button');b.type='button';b.textContent=h.text||'(Empty heading)';b.className='bpHeadingLink level'+h.level;
   b.onclick=()=>{openSelectedInFullEditor(item.id);requestAnimationFrame(()=>goToDocumentHeading(index))};host.append(b)});
 return host;
}
// Fills `box` with the title and the open tab for `item` (or a line saying nothing is selected).
function fillItemPanel(box,item){
 box.innerHTML='';box.dataset.tab=itemPanelTab;
 if(!item){box.innerHTML='<p class="bpEmpty">Select an item to see its properties here.</p>';return}
 itemPanelTitle(box,item);
 if(itemPanelTab==='headings'){box.append(itemHeadingList(item));return}
 if(itemPanelTab==='files'){const files=document.createElement('div');files.className='sidebarPanel bpFiles';box.append(files);renderFilesPanel(files,{force:true});return}
 boardCardSections(box,item);
 const notes=notesPreview(item);if(notes)box.append(notes);
 const history=historyDetails(item,linkedFromHTML(item));history.classList.add('bpGroup');box.append(history);
}

// ---- The Calendar's and Projects' panel ----
const itemPanel=document.createElement('aside');itemPanel.id='itemPanel';itemPanel.hidden=true;itemPanel.setAttribute('aria-label','Selected item');
itemPanel.innerHTML='<div class="sidebarResize" role="separator" tabindex="0" aria-orientation="vertical" aria-label="Resize the panel"></div><div class="itemPanelTabs" role="tablist" aria-label="Selected item">'+itemPanelTabButtons().map(t=>`<button type="button" role="tab" data-item-tab="${t.key}">${t.label}</button>`).join('')+'</div><div class="itemPanelScroll" role="tabpanel"><div class="bxCard"></div></div>';
document.querySelector('.mainpanel').append(itemPanel);
const itemPanelBox=itemPanel.querySelector('.bxCard');boardPanelEvents(itemPanelBox);
itemPanel.addEventListener('click',e=>{const t=e.target.closest('[data-item-tab]');if(t)setItemPanelTab(t.dataset.itemTab)});
itemPanel.addEventListener('keydown',e=>{
 const t=e.target.closest('[data-item-tab]');if(!t||!['ArrowLeft','ArrowRight'].includes(e.key))return;
 e.preventDefault();e.stopPropagation();const n=ITEM_PANEL_TABS.length,i=ITEM_PANEL_TABS.findIndex(([k])=>k===t.dataset.itemTab),next=ITEM_PANEL_TABS[(i+(e.key==='ArrowRight'?1:n-1))%n][0];
 setItemPanelTab(next);itemPanel.querySelector(`[data-item-tab=${next}]`).focus();
});
{const grip=itemPanel.querySelector('.sidebarResize'),main=itemPanel.parentElement,set=w=>setRightPanelWidth(w);
 grip.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();grip.setPointerCapture(e.pointerId);grip.classList.add('dragging');
   const move=ev=>set(main.getBoundingClientRect().right-ev.clientX),done=()=>{grip.removeEventListener('pointermove',move);grip.classList.remove('dragging')};
   grip.addEventListener('pointermove',move);grip.addEventListener('lostpointercapture',done,{once:true})});
 grip.addEventListener('dblclick',()=>set(RIGHT_PANEL_DEFAULT));
 grip.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();e.stopPropagation();set(itemPanel.offsetWidth+(e.key==='ArrowLeft'?16:-16))});}

const itemPanelViews=()=>!!db&&!editorIsOpen()&&calendarMode!=='board'&&!$('calendarBody').classList.contains('hidden');
function itemPanelShown(){return calendarMode==='board'&&!editorIsOpen()?boardPanelShown():!itemPanel.hidden}
function setItemPanel(on){
 if(on&&window.dailyPlanner?.visible)window.dailyPlanner.open(false);
 if(calendarMode==='board'&&!editorIsOpen()){setBoardPanel(on);return}
 itemPanelOpen=!!on;try{localStorage.setItem(ITEM_PANEL_KEY,on?'1':'0')}catch{}
 syncRightPanels();
}
function toggleItemPanel(){setItemPanel(!itemPanelShown())}
// Which of the panels shows: called when the view, the editor or the Daily Planner changes.
function syncRightPanels(){
 const day=!!window.dailyPlanner?.visible,show=itemPanelOpen&&!day&&itemPanelViews();
 if(itemPanel.hidden===show){itemPanel.hidden=!show;itemPanel.parentElement.classList.toggle('itemPanelOpen',show);itemPanelSignature=''}
 bxSyncPane(day);rightPanelLabels();if(show)refreshItemPanel();
}
function rightPanelLabels(){
 const set=(id,on,name)=>{const b=$(id);if(!b)return;const label=(on?'Hide ':'Show ')+name;b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',label);b.dataset.tip=label;b.removeAttribute('title')};
 set('itemPanelToggle',itemPanelShown(),'the right panel (the selected item)');
 const day=!!window.dailyPlanner?.visible;set('plannerToggle',day,'Daily Planner');set('editorPlannerToggle',day,'Daily Planner');
}
function refreshItemPanel(){
 if(itemPanel.hidden||!db)return;
 const item=selected&&itemById(db,selected)&&!itemById(db,selected).archived?itemById(db,selected):null;
 const signature=JSON.stringify([selected,itemPanelTab,db.updatedAt,item?.updatedAt,item?.status,item?.milestone,item?.target]);if(signature===itemPanelSignature)return;
 itemPanelSignature=signature;
 for(const b of itemPanel.querySelectorAll('[data-item-tab]')){const on=b.dataset.itemTab===itemPanelTab;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1}
 const scroll=itemPanel.querySelector('.itemPanelScroll'),same=itemPanelBox.dataset.item===(item?.id||''),y=scroll.scrollTop;
 itemPanelBox.dataset.item=item?.id||'';fillItemPanel(itemPanelBox,item);scroll.scrollTop=same?y:0;
}
function itemPanelRepaint(){itemPanelSignature='';refreshItemPanel();if(boardPanelShown())BoardsHost.app.renderPane()}

// ---- Buttons and keys ----
{const b=document.createElement('button');b.id='itemPanelToggle';b.type='button';b.className='editorIconButton';b.innerHTML=sidebarIcons.toggle;b.onclick=toggleItemPanel;$('plannerToggle').after(b);
 const d=document.createElement('button');d.id='editorPlannerToggle';d.type='button';d.className='editorIconButton';d.innerHTML=$('plannerToggle').innerHTML;d.onmousedown=e=>e.preventDefault();d.onclick=()=>$('plannerToggle').click();$('sidebarToggle').before(d);
 b.dataset.shortcut='Mod+Backslash';d.dataset.shortcut='Mod+Shift+D';
 for(const x of [b,d]){x.addEventListener('mouseenter',()=>showFormatTooltip(x));x.addEventListener('mouseleave',hideFormatTooltip);x.addEventListener('focus',()=>showFormatTooltip(x,0));x.addEventListener('blur',hideFormatTooltip);x.addEventListener('click',hideFormatTooltip)}}
document.addEventListener('keydown',e=>{
 if(e.code!=='Backslash'||e.shiftKey||e.altKey||!(IS_MAC?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey)||!itemPanelViews()||$('modalbg').classList.contains('open')||document.querySelector('dialog[open]'))return;
 e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)toggleItemPanel();
},true);

// ---- Kept up to date ----
let itemPanelQueued=false;
function queueItemPanel(){if(itemPanelQueued)return;itemPanelQueued=true;queueMicrotask(()=>{itemPanelQueued=false;try{syncRightPanels();renderEditorHistory()}catch(e){console.warn('The item panel could not be drawn',e)}
 try{withLookups(renderProjectOverview)}catch(e){console.warn('The project overview could not be drawn',e)}})}
for(const name of ['render','edit','renderCalendar','showCalendar','paintOutlineSelection','patchRenderFinish','renderBacklinks']){
 const original=window[name];if(typeof original!=='function')continue;
 window[name]=function(...args){const result=original.apply(this,args);queueItemPanel();return result};
}
for(const type of ['click','keyup'])document.addEventListener(type,()=>queueItemPanel());
queueItemPanel();
