"use strict";
// Outline toolbar, search, pickers and other one-time interface setup functions.
// Declarations only; loaded before the main script.
// View-only Outline chrome; reuse the original controls and their handlers.
function updateOutlineToolbarState(){
 if(!$('outlineGroupButton'))return;
 const count=$('activeFilterChips').children.length,filter=$('filtersToggle'),group=$('outlineGroupButton'),select=$('groupBySelect');
 filter.dataset.active=String(count>0);filter.title=`Filters${count?` (${count} active)`:''} · Alt/Option+Shift+F`;filter.setAttribute('aria-label',count?`Filters: ${count} active`:'Filters');
 const label=select.selectedOptions[0]?.textContent||'None';group.dataset.active=String(!!select.value);group.disabled=select.disabled;
 group.title=`Group by: ${label} · Alt/Option+Shift+G`;group.setAttribute('aria-label',`Group by: ${label}`);
 paintOutlineTasksButton();
}
let searchReturn=null;
function rememberSearchOrigin(){
 if(!editorIsOpen()||!['richEditor','editorTitle','content'].includes(document.activeElement?.id))return;
 searchReturn={owner:db,caret:captureEditorSelection(),controlScroll:document.activeElement.scrollTop,view:$('layout').dataset.view,focusMode:$('layout').classList.contains('editor-focus'),scroll:document.querySelector('.documentScroll').scrollTop};
}
function openOutlineSearch(){
 if(!searchReturn)rememberSearchOrigin();
 $('outlineSearchSlot').classList.add('search-expanded');$('outlineSearchButton').setAttribute('aria-expanded','true');$('search').tabIndex=0;
 $('search').focus({preventScroll:true});
 if(document.activeElement!==$('search'))requestAnimationFrame(()=>{if($('outlineSearchSlot').classList.contains('search-expanded'))$('search').focus({preventScroll:true})});
}
function closeOutlineSearch(restoreFocus=true,calendarDelay=0){
 const field=$('search');
 $('outlineSearchSlot').classList.remove('search-expanded','has-query');
 $('outlineSearchButton').setAttribute('aria-expanded','false');
 field.tabIndex=-1;
 if(field.value){
   field.value='';outlineRevealId=null;renderTree();
   if(calendarDelay)setTimeout(()=>{if(!editorIsOpen())renderCalendar()},calendarDelay);
   else renderCalendar();
 }
 const origin=searchReturn;searchReturn=null;
 if(!restoreFocus)return;
 if(origin&&origin.owner===db&&itemById(db,origin.caret?.id)&&editorIsOpen()){
   if(editorDisplayedId!==origin.caret.id)edit(origin.caret.id);else selected=origin.caret.id;
   $('layout').dataset.view=origin.view;
   setEditorFocus(origin.focusMode);
   restoreEditorSelection(origin.caret);
   document.querySelector('.documentScroll').scrollTop=origin.scroll;
   $(origin.caret.control).scrollTop=origin.controlScroll;
 }else $('outlineSearchButton').focus({preventScroll:true});
}
function initSearchHandoff(){
 const panel=document.querySelector('.mainpanel');
 let pointerInPanel=false;
 const dismiss=delay=>{
   if($('outlineSearchSlot').classList.contains('search-expanded')||$('search').value)closeOutlineSearch(false,delay);
 };
 panel.addEventListener('pointerdown',()=>{pointerInPanel=true},true);
 window.addEventListener('pointerup',event=>{
   if(!pointerInPanel)return;
   // Keep the clicked item alive for the existing double-click editor action.
   const delay=event.target.closest?.('.chip,.targetBar')?280:0;
   setTimeout(()=>{pointerInPanel=false;dismiss(delay)},0);
 },true);
 window.addEventListener('pointercancel',()=>{pointerInPanel=false},true);
 panel.addEventListener('focusin',()=>queueMicrotask(()=>{
   if(!pointerInPanel&&panel.contains(document.activeElement))dismiss(0);
 }));
}
function positionOutlineGroup(){
 const popup=$('groupByBox');if(popup.hidden)return;
 const anchor=$('outlineGroupButton').getBoundingClientRect();popup.style.left=Math.max(6,Math.min(anchor.right-popup.offsetWidth,innerWidth-popup.offsetWidth-6))+'px';popup.style.top=Math.max(6,Math.min(anchor.bottom+5,innerHeight-popup.offsetHeight-6))+'px';
}
function closeOutlineGroup(focus=false){
 $('groupByBox').hidden=true;$('outlineGroupButton').setAttribute('aria-expanded','false');$('groupBySelect').value=currentGroupBy();updateOutlineToolbarState();if(focus)$('outlineGroupButton').focus({preventScroll:true});
}
function toggleOutlineGroup(){
 if($('groupBySelect').disabled)return;
 if(!$('groupByBox').hidden){closeOutlineGroup(true);return}
 $('groupBySelect').value=currentGroupBy();$('groupByBox').hidden=false;$('outlineGroupButton').setAttribute('aria-expanded','true');positionOutlineGroup();renderOutlineGroupChoices();
}
function renderOutlineGroupChoices(){
 const choices=$('outlineGroupChoices');if(!choices)return;choices.replaceChildren();
 for(const option of $('groupBySelect').options){const b=document.createElement('button');b.type='button';b.textContent=option.textContent;b.dataset.groupValue=option.value;b.setAttribute('role','option');b.setAttribute('aria-selected',String(option.selected));b.tabIndex=option.selected?0:-1;b.onclick=()=>{$('groupBySelect').value=option.value;$('groupBySelect').dispatchEvent(new Event('change'))};choices.append(b)}
 positionOutlineGroup();choices.querySelector('[aria-selected="true"]')?.focus({preventScroll:true});
}
function initOutlineToolbar(){
 const header=document.querySelector('.outlineHeaderLeft'),slot=$('outlineSearchSlot');
 const icon=paths=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
 const search=document.createElement('button');search.type='button';search.id='outlineSearchButton';search.className='outlineSearchButton';search.title='Search (/)';search.setAttribute('aria-label','Search');search.setAttribute('aria-expanded','false');search.setAttribute('aria-controls','search');search.innerHTML=icon('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>');slot.append(search);search.addEventListener('pointerdown',rememberSearchOrigin);search.onclick=openOutlineSearch;
 // Clear button inside the expanded search field, shown once there is text.
 const clear=document.createElement('button');clear.type='button';clear.id='searchClear';clear.title='Clear search';clear.setAttribute('aria-label','Clear search');clear.innerHTML=icon('<path d="M7 7l10 10M17 7 7 17"/>');slot.append(clear);
 const syncClear=()=>slot.classList.toggle('has-query',!!$('search').value);
 $('search').addEventListener('input',syncClear);$('search').addEventListener('focus',syncClear);
 clear.onmousedown=e=>e.preventDefault();
 clear.onclick=()=>{const field=$('search');field.value='';field.dispatchEvent(new Event('input',{bubbles:true}));syncClear();field.focus({preventScroll:true})};
 const actions=$('outlineIconActions');
 $('filtersToggle').insertAdjacentHTML('afterbegin',icon('<path d="M3 6h18M6 12h12M10 18h4"/>'));
 const group=document.createElement('button');group.type='button';group.id='outlineGroupButton';group.setAttribute('aria-haspopup','listbox');group.setAttribute('aria-controls','outlineGroupChoices');group.setAttribute('aria-expanded','false');group.innerHTML=icon('<path d="M4 3v14a3 3 0 0 0 3 3h3M4 6h6M14 6h7M14 13h7M14 20h7M4 13h6"/>');const tasks=document.createElement('button');tasks.type='button';tasks.id='outlineTasksButton';
 tasks.innerHTML=icon('<circle cx="6" cy="7" r="3"/><circle cx="6" cy="17" r="3"/><path d="M13 7h8M13 17h8"/><path class="tasksSlash" d="M3 21 21 3"/>');tasks.onclick=toggleOutlineTasks;
 actions.append(tasks,group);group.onclick=toggleOutlineGroup;
 for(const button of [search,$('filtersToggle'),tasks,group,$('inactiveFilterLabel')]){button.addEventListener('mouseenter',()=>{showFormatTooltip(button)});button.addEventListener('mouseleave',hideFormatTooltip);button.addEventListener('focus',()=>{showFormatTooltip(button,0)});button.addEventListener('blur',hideFormatTooltip);button.addEventListener('click',hideFormatTooltip)}
 const choices=document.createElement('div');choices.id='outlineGroupChoices';choices.setAttribute('role','listbox');choices.setAttribute('aria-label','Group by');$('groupByBox').append(choices);
 choices.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  const buttons=[...choices.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);let next;
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();e.stopPropagation();next=e.key==='Home'?0:e.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,index+(e.key==='ArrowDown'?1:-1)));buttons[next]?.focus();return}
  if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();buttons[index]?.click();return}
  if(e.key==='Tab')closeOutlineGroup(true);
 });
 $('groupBySelect').addEventListener('change',()=>{closeOutlineGroup(true)});
 document.addEventListener('pointerdown',e=>{if(!$('groupByBox').hidden&&!e.target.closest('#groupByBox,#outlineGroupButton'))closeOutlineGroup()});
 window.addEventListener('resize',positionOutlineGroup);new ResizeObserver(positionOutlineGroup).observe(header);
 window.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if((e.ctrlKey||e.metaKey)&&e.shiftKey&&!e.altKey&&e.code==='KeyF'){
   e.preventDefault();e.stopImmediatePropagation();
   if(e.repeat)return;
   const focusSearch=()=>{
     rememberSearchOrigin();
     setEditorFocus(false);
     $('layout').dataset.view='outline';
     $('appMenu').open=false;
     $('formatMenu').open=false;
     closeOutlineGroup();
     openOutlineSearch();
   };
   if($('modalbg').classList.contains('open')){
     closeModalShell();
     setTimeout(focusSearch,0);
   }else focusSearch();
   return;
  }
  if($('modalbg').classList.contains('open'))return;
  if(e.altKey&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&['KeyF','KeyG'].includes(e.code)){
   e.preventDefault();e.stopImmediatePropagation();if(e.repeat)return;
   if(e.code==='KeyF'){$('filtersToggle').click();$('filtersToggle').focus({preventScroll:true})}else toggleOutlineGroup();return;
  }
  if(e.key!=='Escape')return;
  if(!$('groupByBox').hidden){e.preventDefault();e.stopImmediatePropagation();closeOutlineGroup(true);return}
  if($('outlineSearchSlot').classList.contains('search-expanded')&&(e.target===$('search')||!isTextEntry(e.target))){e.preventDefault();e.stopImmediatePropagation();closeOutlineSearch()}
 },true);
 updateOutlineToolbarState();
}
function displayDay(isoDate){return validDate(isoDate)?isoDate.split('-').reverse().join('/'):''}
// Keep the native date control as the ISO-valued model and picker. The visible
// text field has an explicit day-first format independent of the system locale.
// YTNH's own date picker (month view with month and year overviews). anchorRect() places it; onPick gets
// the chosen YYYY-MM-DD; Escape calls onCancel. Clicking elsewhere or tabbing away just closes it.
function datePickerPopup({value,anchorRect,onPick,onCancel=()=>{},container=document.body,ignore=()=>false,label='Choose date'}){
 document.querySelector('.toolbarDatePopup')?.dismiss?.();
 const popup=document.createElement('div');popup.className='tagSuggestions toolbarDatePopup';popup.setAttribute('role','dialog');popup.setAttribute('aria-label',label);
 value=clampPickerDate(value||today());let typed='';
 function close(){popup.remove();document.removeEventListener('pointerdown',outside,true)}
 function outside(e){if(!popup.contains(e.target)&&!ignore(e.target))close()}
 popup.dismiss=close;
 function paint(){
   const view=datePickerView(popup);popup.innerHTML=monthPickerHTML(value,true,view);
   // A date can be typed too: 13/1/2027, friday, in 2 weeks. Enter takes it.
   const line=document.createElement('div'),read=typed&&parseTitleDate(typed);line.className='calTyped'+(typed&&!read?' unread':'');line.setAttribute('aria-live','polite');
   line.textContent=typed?typed+(read?' → '+ocDay(read):''):'or type a date';popup.append(line);
   const box=anchorRect();popup.style.left=Math.max(4,Math.min(box.left,innerWidth-popup.offsetWidth-4))+'px';
   popup.style.top=(box.bottom+3+popup.offsetHeight<=innerHeight-4?box.bottom+3:Math.max(4,box.top-popup.offsetHeight-3))+'px';
   popup.querySelector('[aria-selected=true]')?.focus({preventScroll:true});
 }
 function pick(date){close();onPick(date)}
 function move(n,months=false){const d=new Date(value+'T12:00:00');value=months?pickerDateIn(value,d.getFullYear(),d.getMonth()+n):(d.setDate(d.getDate()+n),clampPickerDate(iso(d)));paint()}
 popup.onpointerdown=e=>{if(e.target.closest('button'))e.preventDefault()};
 popup.onclick=e=>{const b=e.target.closest('button');if(!b||b.disabled)return;const act=datePickerAction(popup,b,value);
   if(act?.pick)return pick(act.pick);if(act){value=act.value;return paint()}
   if(b.dataset.month)return move(Number(b.dataset.month),true);if(b.dataset.pickDate)pick(b.dataset.pickDate)};
 popup.onkeydown=e=>{e.stopPropagation();
   if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.isComposing){
     if(e.key==='Backspace'&&typed){e.preventDefault();typed=typed.slice(0,-1);return paint()}
     if(e.key==='Escape'&&typed){e.preventDefault();typed='';return paint()}
     if(e.key==='Enter'&&typed){e.preventDefault();const date=parseTitleDate(typed);if(date)pick(date);return}
     if(e.key.length===1&&(typed||e.key!==' ')&&typed.length<30){e.preventDefault();typed+=e.key;return paint()}
   }
   if(e.key==='Escape'&&datePickerView(popup)==='days'){close();onCancel();return}
   if(e.key==='Enter'&&datePickerEnter(popup,value)){e.preventDefault();return paint()}
   const next=datePickerKey(popup,e,value);if(next!==null){e.preventDefault();value=next;paint()}};
 popup.addEventListener('focusout',()=>queueMicrotask(()=>{if(popup.isConnected&&!popup.contains(document.activeElement))close()}));
 container.append(popup);document.addEventListener('pointerdown',outside,true);paint();
 return popup;
}
function toolbarDatePicker(input,text){
 // Inside a modal <dialog> the popup must sit in the same top layer to show above it.
 return datePickerPopup({value:input.value,anchorRect:()=>text.getBoundingClientRect(),container:input.closest('dialog[open]')||document.body,
   ignore:t=>t===text||!!t.closest?.('.dayPickerGlyph'),onCancel:()=>text.focus(),
   onPick:date=>{input.value=date;input.dispatchEvent(new Event('pointerdown'));input.dispatchEvent(new Event('change',{bubbles:true}));text.focus({preventScroll:true})}});
}
function dayFirstField(input,options={}){
 if(input.closest('.dayFirstField'))return;
 const wrap=document.createElement('span'),text=document.createElement('input'),icon=document.createElement('span');
 wrap.className='dayFirstField';input.before(wrap);wrap.append(input,text,icon);
 text.type='text';text.className=input.className+' dayFirstText';text.placeholder='DD/MM/YYYY';text.maxLength=10;
 text.setAttribute('aria-label',(input.getAttribute('aria-label')||input.labels?.[0]?.textContent?.trim()||'Date')+' (DD/MM/YYYY)');
 icon.className='dayPickerGlyph';icon.innerHTML=sidebarIcon(ITEM_ICON_PATHS.calendar);
 // Every date field opens YTNH's own picker (the system one differs by platform and has no month overview).
 const toolbar=true;
 if(toolbar){input.style.pointerEvents='none';icon.style.pointerEvents='auto';icon.setAttribute('role','button');icon.tabIndex=0;icon.setAttribute('aria-label','Choose date');icon.onclick=()=>toolbarDatePicker(input,text);icon.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();icon.click()}}}
 input.tabIndex=-1;input.lang='en-GB';
 const native=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
 function sync(){text.value=displayDay(native.get.call(input));text.setCustomValidity('');text.removeAttribute('aria-invalid')}
 Object.defineProperty(input,'value',{configurable:true,get(){return native.get.call(input)},set(v){native.set.call(input,v);sync()}});
 // finished: Enter or leaving the field, when 5/1/27 and 05.01.2027 are dates too.
 function read(finished=false){const value=text.value.trim(),short=finished&&/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(value);
   const date=short?[short[3].padStart(4,'20'),short[2].padStart(2,'0'),short[1].padStart(2,'0')].join('-'):value.split('/').reverse().join('-');
   const ok=!value||(validDate(date)&&(!input.min||date>=input.min)&&(!input.max||date<=input.max));
   text.setCustomValidity(ok?'':'Enter a valid date as DD/MM/YYYY.');if(ok||finished)text.toggleAttribute('aria-invalid',!ok);if(!ok&&finished)text.setAttribute('aria-invalid','true');native.set.call(input,ok?date:'');return ok;
 }
 sync();input.addEventListener('input',sync);input.addEventListener('change',sync,true);
 text.oninput=e=>{e.stopPropagation();if(read())input.dispatchEvent(new Event('input',{bubbles:true}))};
 text.onchange=e=>{e.stopPropagation();if(read(true))input.dispatchEvent(new Event('change',{bubbles:true}));else if(typeof toast==='function')toast('“'+text.value.trim()+'” isn’t a date, so it isn’t saved. Use DD/MM/YYYY.')};
 text.onfocus=()=>input.onfocus?.();text.onpaste=()=>input.onpaste?.();
 text.onkeydown=e=>{
   if(e.altKey&&e.key==='ArrowDown'){e.preventDefault();if(toolbar)toolbarDatePicker(input,text);else input.showPicker?.();return}
   if(e.key==='Enter'&&!read(true)){e.preventDefault();e.stopPropagation();text.reportValidity();return}
   input.onkeydown?.(e);
 };
 input.addEventListener('click',()=>{try{input.showPicker?.()}catch{}});
}
function initThemedSelects(){
 let popup,control;
 function close(restore=false){
   if(!popup)return;
   popup.remove();popup=null;
   control.removeAttribute('aria-expanded');control.removeAttribute('aria-controls');
   if(restore&&control.isConnected)control.focus({preventScroll:true});
 }
 function eligible(el){
   return el instanceof HTMLSelectElement && !el.disabled && !el.multiple && el.size<=1 &&
     document.body.dataset.theme==='dark';
 }
 function open(select){
   close();control=select;popup=document.createElement('div');
   popup.className='selectPopover';popup.id='activeSelectOptions';popup.setAttribute('role','listbox');
   popup.setAttribute('aria-label',select.getAttribute('aria-label')||select.labels?.[0]?.firstChild?.textContent?.trim()||'Options');
   select.setAttribute('aria-expanded','true');select.setAttribute('aria-controls',popup.id);
   for(const option of select.options){
     const button=document.createElement('button');
     button.type='button';button.textContent=option.text;button.disabled=option.disabled;if(option.dataset.tip)button.dataset.tip=option.dataset.tip; // shown by YTNH's tooltip (board-view.js)
     button.tabIndex=-1;button.setAttribute('role','option');button.setAttribute('aria-selected',String(option.selected));
     button.onclick=()=>{
       const changed=select.selectedIndex!==option.index;
       select.selectedIndex=option.index;close(true);
       if(changed){select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}))}
     };
     popup.append(button);
   }
   (select.closest('dialog[open],.modal')||document.body).append(popup);
   const box=select.getBoundingClientRect();
   popup.style.minWidth=Math.min(box.width,innerWidth-12)+'px';popup.style.maxWidth='calc(100vw - 12px)';
   popup.style.maxHeight=Math.min(320,Math.max(innerHeight-box.bottom,box.top)-12)+'px';
   popup.style.left=Math.max(6,Math.min(box.left,innerWidth-popup.offsetWidth-6))+'px';
   popup.style.top=(box.bottom+popup.offsetHeight+5<=innerHeight?box.bottom+3:Math.max(6,box.top-popup.offsetHeight-3))+'px';
   (popup.querySelector('[aria-selected="true"]:enabled')||popup.querySelector(':enabled'))?.focus({preventScroll:true});
 }
 document.addEventListener('pointerdown',e=>{
   if(e.button===0&&eligible(e.target)){e.preventDefault();if(popup&&control===e.target)close(true);else open(e.target);return}
   if(popup&&!popup.contains(e.target))close();
 },true);
 window.addEventListener('keydown',e=>{
   if(e.isComposing)return;
   if(!popup){
     if(eligible(e.target)&&!e.metaKey&&!e.ctrlKey&&['Enter',' ','ArrowDown','ArrowUp','F4'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();open(e.target)}
     return;
   }
   if(!popup.contains(e.target)){close();return}
   if(e.key==='Tab'){close(true);return}
   if(e.metaKey||e.ctrlKey||e.altKey){close(true);return}
   e.stopImmediatePropagation();
   const buttons=[...popup.querySelectorAll('button:enabled')],index=buttons.indexOf(e.target);
   if(e.key==='Escape'){e.preventDefault();close(true);return}
   if(e.key==='Enter'||e.key===' '){e.preventDefault();buttons[index]?.click();return}
   const next={Home:0,End:buttons.length-1,ArrowDown:Math.min(index+1,buttons.length-1),ArrowUp:Math.max(0,index-1)}[e.key];
   if(next!==undefined){e.preventDefault();buttons[next]?.focus();return}
   if(e.key.length===1){e.preventDefault();buttons.slice(index+1).concat(buttons.slice(0,index+1)).find(b=>b.textContent.toLowerCase().startsWith(e.key.toLowerCase()))?.focus()}
 },true);
 window.addEventListener('resize',()=>close());
 document.addEventListener('focusin',e=>{if(popup&&!popup.contains(e.target)&&e.target!==control)close()});
}
function initDocumentFind(){
 const editor=$('editor'),rich=$('richEditor'),source=$('content');
 const button=document.createElement('button');button.className='editorIconButton';button.title=button.ariaLabel='Find in document';button.id='documentFindButton';
 button.innerHTML=sidebarIcon(ITEM_ICON_PATHS.search);$('formatMenu').before(button); // toolbar order: Find, Formatting, Focus Mode, side panel
 // Compact floating panel at the top right of the editor, styled like the Outline search box.
 const bar=document.createElement('div');bar.id='documentFindBar';bar.hidden=true;editor.querySelector('.editorDocument').prepend(bar);
 const glyph=paths=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
 bar.innerHTML='<div class="findRow"><span class="findGlyph">'+glyph(ITEM_ICON_PATHS.search)+'</span><button class="findToggle" title="Replace" aria-label="Show replace" aria-expanded="false">'+glyph('<path d="m7 10 5 5 5-5"/>')+'</button><input aria-label="Find text" placeholder="Find"><output aria-live="polite"></output><button title="Previous match (Shift+Enter)" aria-label="Previous match">'+glyph('<path d="m6 15 6-6 6 6"/>')+'</button><button title="Next match (Enter)" aria-label="Next match">'+glyph('<path d="m6 9 6 6 6-6"/>')+'</button><button title="Close (Esc)" aria-label="Close find">'+glyph('<path d="M7 7l10 10M17 7 7 17"/>')+'</button></div><div class="replaceRow" hidden><input aria-label="Replace with" placeholder="Replace"><button class="findText" title="Replace and go to the next (Enter)">Replace</button><button class="findText" title="Replace all ('+(IS_MAC?'⌘':'Ctrl+')+'Enter)">All</button></div>';
 const [expand,prev,next,close,replace,all]=bar.querySelectorAll('button'),[query,value]=bar.querySelectorAll('input'),count=bar.querySelector('output');
 const mirror=document.createElement('div');mirror.className='sourceFindMirror';mirror.ariaHidden='true';source.before(mirror);
 let index=0,matches=[],origin=null,frame=0;
 function clearHighlights(){for(const name of ['doc-matches','doc-current'])globalThis.CSS?.highlights?.delete(name);mirror.replaceChildren();mirror.hidden=true}
 function collect(){
   const term=query.value;if(!term)return [];
   const found=[];
   function scan(text,nodes,protectedText=false){
     for(const [start,end] of searchFoldedRanges(text,term)){ // capitals, accents and ı/i don't matter; matches inside words
       if(!nodes){found.push({start,end});continue}
       const first=nodes.find(n=>n.end>start),last=nodes.find(n=>n.end>=end);
       const range=document.createRange();range.setStart(first.node,start-first.start);range.setEnd(last.node,end-last.start);found.push({range,protectedText});
     }
   }
   if(sourceMode())scan(source.value,null);
   else {
     // A cell, paragraph, link boundary or protected chip must survive replacement.
     function visit(root){
       let text='',nodes=[],protectedText=false;
       function flush(){scan(text,nodes,protectedText);text='';nodes=[]}
       function walk(node){
         if(node.nodeType===3){if(node.length){nodes.push({node,start:text.length,end:text.length+node.length});text+=node.data}return}
         if(node.matches('.mdref')){flush();protectedText=true;for(const child of node.childNodes)walk(child);flush();protectedText=false;return}
         if(node.matches('[contenteditable=false],.md-list-marker,input,button,br,[hidden]')){flush();return}
         if(node.tagName==='A'||node.matches('.inlineTodo')){flush();for(const child of node.childNodes)walk(child);flush();return}
         for(const child of node.childNodes)walk(child);
       }
       walk(root);flush();
     }
     for(const block of rich.children){if(block.dataset.mdblock==='image'){const caption=block.querySelector('figcaption');if(caption)visit(caption)}else if(block.dataset.mdblock==='table')block.querySelectorAll('td,th').forEach(visit);else visit(block)}
   }
   return found;
 }
 function drawSource(scroll){
   if(!matches.length)return;
   const style=getComputedStyle(source),box=source.getBoundingClientRect();
   for(const key of ['font','lineHeight','letterSpacing','padding','borderWidth','boxSizing','tabSize','textAlign','wordBreak','overflowWrap'])mirror.style[key]=style[key];
   mirror.hidden=false;
   const base=mirror.offsetParent.getBoundingClientRect();
   Object.assign(mirror.style,{left:(box.left-base.left)+'px',top:(box.top-base.top)+'px',width:source.clientWidth+'px',height:source.clientHeight+'px'});
   let offset=0,active;
   matches.forEach(({start,end},i)=>{const mark=document.createElement('mark');mark.classList.toggle('current',i===index);mark.textContent=source.value.slice(start,end);mirror.append(document.createTextNode(source.value.slice(offset,start)),mark);offset=end;if(i===index)active=mark});
   mirror.append(document.createTextNode(source.value.slice(offset)));mirror.scrollTop=source.scrollTop;mirror.scrollLeft=source.scrollLeft;
   if(scroll&&active){const delta=active.getBoundingClientRect().top-box.top;if(delta<0||delta>box.height-24)source.scrollTop+=delta-box.height/2;mirror.scrollTop=source.scrollTop}
 }
 function paint(scroll=false){
   clearHighlights();count.textContent=!query.value?'':matches.length?(index+1)+'/'+matches.length:'No results';
   prev.disabled=next.disabled=!matches.length;replace.disabled=!matches.length||!!matches[index].protectedText;all.disabled=!matches.some(m=>!m.protectedText);
   if(sourceMode()){drawSource(scroll);return}
   if(!matches.length)return;
   if(scroll&&typeof revealEditorBlock==='function')revealEditorBlock(bodyBlock(matches[index].range.startContainer)); // #40: unfold the section holding the match
   if(globalThis.Highlight&&CSS.highlights){const other=new Highlight();for(const m of matches)other.add(m.range);CSS.highlights.set('doc-matches',other);CSS.highlights.set('doc-current',new Highlight(matches[index].range))}
   if(scroll){const pane=rich.closest('.documentScroll'),box=pane.getBoundingClientRect(),r=matches[index].range.getBoundingClientRect();if(r.top<box.top||r.bottom>box.bottom)pane.scrollTop+=r.top-box.top-box.height/2}
 }
 function refresh(scroll=false){if(bar.hidden)return;matches=collect();index=Math.max(0,Math.min(index,matches.length-1));paint(scroll)}
 function schedule(){if(!bar.hidden&&!frame)frame=requestAnimationFrame(()=>{frame=0;refresh()})}
 function setExpanded(on){bar.lastElementChild.hidden=!on;expand.ariaExpanded=String(on);expand.ariaLabel=on?'Hide replace':'Show replace'}
 function open(expanded=false){if(bar.hidden){origin=captureEditorSelection();bar.hidden=false;setExpanded(expanded)}else if(expanded)setExpanded(true);query.focus();query.select();refresh(true)}
 function hide(restore){if(bar.hidden)return;bar.hidden=true;query.value=value.value='';index=0;matches=[];clearHighlights();if(restore){const pane=rich.closest('.documentScroll'),top=pane.scrollTop,sourceTop=source.scrollTop;if(origin)restoreEditorSelection(origin);else (sourceMode()?source:rich).focus({preventScroll:true});pane.scrollTop=top;source.scrollTop=sourceTop}origin=null}
 function step(delta){if(matches.length){index=(index+delta+matches.length)%matches.length;paint(true)}}
 function change(every){
   refresh();const list=(every?matches:matches.slice(index,index+1)).filter(m=>!m.protectedText);if(!list.length)return;forceRichHistoryCheckpoint();
   if(sourceMode()){let text=source.value;for(const {start,end} of list.slice().reverse())text=text.slice(0,start)+value.value+text.slice(end);source.value=text;syncModelFromSource()}
   else {for(const {range} of list.slice().reverse()){
     // Keep the first character's inline style, including its link wrapper.
     const start=range.startContainer,offset=range.startOffset;range.deleteContents();start.insertData(offset,value.value);
   }syncModelFromRich()}
   refresh(true);
 }
 bar.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault()});
 button.onclick=()=>bar.hidden?open():hide(true);close.onclick=()=>hide(true);expand.onclick=()=>setExpanded(bar.lastElementChild.hidden);
 replace.onclick=()=>change(false);all.onclick=()=>change(true);prev.onclick=()=>step(-1);next.onclick=()=>step(1);
 query.oninput=()=>{index=0;refresh(true)};
 // Enter steps through matches; Tab moves to Replace (opening it); in Replace, Enter replaces and moves on,
 // Ctrl/Cmd+Enter replaces all and Shift+Tab goes back to Find.
 bar.onkeydown=e=>{
   const mod=e.metaKey||e.ctrlKey;
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hide(true)}
   else if(e.key==='Enter'&&e.target===query){e.preventDefault();step(e.shiftKey?-1:1)}
   else if(e.key==='Enter'&&e.target===value){e.preventDefault();change(mod)}
   else if(e.key==='Tab'&&!e.shiftKey&&e.target===query){e.preventDefault();setExpanded(true);value.focus()}
   else if(e.key==='Tab'&&e.shiftKey&&e.target===value){e.preventDefault();query.focus()}
 };
 window.addEventListener('keydown',e=>{
   // Find searches what you are looking at: the Outline (also beside an open note) or the note.
   // Project tasks has its own search.
   const findKey=(IS_MAC?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey)&&!e.altKey&&!e.shiftKey&&e.code==='KeyF'&&!e.isComposing&&db&&!ProjectTasks.isOpen&&!$('modalbg').classList.contains('open')&&!document.querySelector('dialog[open]');
   if(findKey&&editorIsOpen()&&!isTextEntry(e.target)&&(e.target.closest?.('.treepanel')||e.target===document.body&&activePane==='outline')){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)openOutlineSearch();return}
   if(findKey&&!editorIsOpen()&&!isTextEntry(e.target)){
     e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)openOutlineSearch();return;
   }
   if(e.isComposing||!editorIsOpen()||(!editor.contains(e.target)&&(bar.hidden||e.target!==document.body||activePane==='outline'))||$('modalbg').classList.contains('open'))return;
   const mod=e.metaKey||e.ctrlKey,find=mod&&!e.altKey&&!e.shiftKey&&e.code==='KeyF',repl=mod&&!e.shiftKey&&((!e.altKey&&e.code==='KeyH')||(e.metaKey&&e.altKey&&e.code==='KeyF'));
   if(find||repl){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat){if(bar.hidden)open(repl);else hide(true)}}
 },true);
 source.addEventListener('scroll',()=>{mirror.scrollTop=source.scrollTop;mirror.scrollLeft=source.scrollLeft});
 editor.addEventListener('input',e=>{if(e.target===source||rich.contains(e.target))schedule()});
 new MutationObserver(schedule).observe(rich,{childList:true,subtree:true,characterData:true});
 new ResizeObserver(schedule).observe(source);
 return {hide,schedule};
}
function initManagedImageImports(){
 // A file dropped where nothing takes it would make a browser leave YTNH and show the file. Last in line: the
 // places that do take files (the note, the Board's text) have answered by now.
 for(const type of ['dragover','drop'])window.addEventListener(type,e=>{
   if(e.defaultPrevented||!e.dataTransfer?.types.includes('Files')||e.target.closest?.('input[type=file]'))return;
   e.preventDefault();e.dataTransfer.dropEffect='none';
 });
 const api=window.notesDesktop?.sqlite;
 if(!api?.imageEditing)return;
 const root=$('richEditor'),menu=$('formatMenu'),picker=document.createElement('input');
 picker.type='file';picker.multiple=true;picker.accept='image/png,image/jpeg,image/gif,image/webp,image/svg+xml,.heic,.heif';
 const button=document.createElement('button');button.type='button';button.ariaLabel='Insert image';button.title='Insert image';
 button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 18 5-5 3 3 4-6 5 7"/></svg>';
 // Insert image and Attach file sit side by side in the icon grid with the other links.
 (menu.querySelector('.formatGroup[aria-label="Code & links"] .formatGrid')||menu.querySelector('.formatCommands')).append(button);button.id='insertImage';
 // Attach file: any file, copied into the library (it travels with the .ytnh file).
 const attach=document.createElement('button');attach.type='button';attach.id='attachFile';attach.ariaLabel='Attach file';attach.title='Attach file';
 attach.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M16 6.5v9a4 4 0 0 1-8 0V5.5a2.5 2.5 0 0 1 5 0V15a1 1 0 0 1-2 0V7"/></svg>';
 button.after(attach);
 for(const b of [button,attach]){b.addEventListener('mouseenter',()=>showFormatTooltip(b));b.addEventListener('mouseleave',hideFormatTooltip);b.addEventListener('focus',()=>showFormatTooltip(b,0));b.addEventListener('blur',hideFormatTooltip);b.addEventListener('click',hideFormatTooltip)}
 // In the browser version, files are added to an attachment folder; without one it only shows what is there.
 const canAdd=()=>!storage.handle?.web||AttachmentFolder.on();
 const available=()=>storage.handle?.sqlite&&canAdd()&&!sourceMode()&&editorIsOpen();
 // The same place, but this library has no attachment folder in this browser yet.
 const needsFolder=()=>storage.handle?.sqlite&&!canAdd()&&!sourceMode()&&editorIsOpen();
 const askForFolder=()=>toast('Pictures and files need an attachment folder first.',9000,{label:'Attachment Folder…',run:()=>AttachmentFolder.show().catch(error=>toast(error.message))});
 menu.addEventListener('toggle',()=>{button.hidden=attach.hidden=!available()});
 // A table and a code block can't hold a picture or a file: it goes below them.
 function destination(range){
   if(!available()||!range||!rangeBelongsToRichEditor(range))return null;
   const block=bodyBlock(range.startContainer),below=['table','code'].includes(block?.dataset.mdblock)?block:null;
   return {model:db,id:selected,lib:storage.handle.id,range:range.cloneRange(),below,content:editorDocument().content};
 }
 function insertAt(dest,markdown){
   if(!dest.below)return insertFormattedPaste(markdown,dest.range);
   const line=document.createElement('div');line.dataset.mdblock='p';dest.below.after(line);
   const range=document.createRange();range.setStart(line,0);range.collapse(true);
   return insertFormattedPaste(markdown,range);
 }
 const belowNote=dest=>dest.below?' below the '+(dest.below.dataset.mdblock==='table'?'table':'code block'):'';
 const here=()=>{const sel=getSelection();return destination(sel.rangeCount?sel.getRangeAt(0):null)};
 function valid(dest){return available()&&db===dest.model&&selected===dest.id&&storage.handle.id===dest.lib&&dest.content===editorDocument().content&&rangeBelongsToRichEditor(dest.range)}
 const LARGE=25*1024*1024,megabytes=n=>(n/1048576).toFixed(1)+' MB';
 const fileData=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('“'+file.name+'” could not be read.'));reader.onload=()=>resolve(reader.result.split(',')[1]||'');reader.readAsDataURL(file)});
 const looksLikePicture=file=>/^image\//.test(file.type)||/\.(png|jpe?g|gif|webp|svg|hei[cf]|bmp|tiff?|avif)$/i.test(file.name);
 const wrongKind=error=>/unsupported image/i.test(error?.message||error);
 // A picture of another kind (BMP), as PNG; null if this browser can't read it either.
 async function asPNG(file){
   try{
     const bitmap=await createImageBitmap(file),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
     canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
     return blob&&new File([blob],file.name.replace(/\.[^.]+$/,'')+'.png',{type:'image/png'});
   }catch{return null}
 }
 // The picture in the library; null if the file isn't a picture YTNH can show.
 async function pictureAsset(file,lib,large){
   try{return {asset:await AttachmentFolder.importImage(lib,await fileData(file),large,file.name),name:file.name}}
   catch(error){if(!wrongKind(error))throw error}
   const png=await asPNG(file);if(!png)return null;
   return {asset:await AttachmentFolder.importImage(lib,await fileData(png),png.size>LARGE,png.name),name:png.name};
 }
 // Files from the clipboard, a drop or a file window: pictures are shown, other files become links (so does
 // everything from Attach file). A file that can't be added doesn't keep the others out.
 async function addFiles(files,dest,{asFiles=false}={}){
   if(!dest||!files.length)return;
   const pictures=[],others=[],failed=[];
   try{
     for(const file of files){
       const large=file.size>LARGE;
       if(large&&!AttachmentFolder.uses()&&!await appConfirm('Add a large file?','Add '+file.name+' ('+megabytes(file.size)+')? It is copied into the library, which makes it bigger and slower to save.','Add'))continue;
       try{
         const picture=!asFiles&&looksLikePicture(file)?await pictureAsset(file,dest.lib,large):null;
         if(picture)pictures.push(picture);
         else others.push(await AttachmentFolder.importAttachment(dest.lib,await fileData(file),file.name,large));
       }catch(error){if(error.name==='AbortError')throw error;failed.push(error.message||String(error))}
     }
     if(pictures.length||others.length){
       if(!valid(dest))throw Error('The note changed while adding. Place the cursor and try again.');
       forceRichHistoryCheckpoint();db.imageAssets??={};db.fileAssets??={};
       const lines=pictures.map(({asset,name})=>{track(asset,name);return managedImageMarkdown(name.replace(/\.[^.]+$/,''),asset.hash,asset.extension)});
       const links=others.map(a=>{AttachmentFolder.record('attachment',a,a.name);return attachmentMarkdown(a.name,a.hash,a.extension)});
       // A final paragraph holds the caret and any text following the insertion.
       const following=(dest.below||bodyBlock(dest.range.startContainer))?.nextElementSibling;
       if(!insertAt(dest,[...lines,links.join(' ')].join('\n')))throw Error('The file could not be placed in the note. Click in the text and try again.');
       if(!links.length&&following?.isConnected&&following.dataset.mdblock==='p'){
         const exit=following.previousElementSibling;
         if(exit?.dataset.mdblock==='p'&&!richBlockPlainText(exit)&&exit.previousElementSibling?.dataset.mdblock==='image'){exit.remove();placeCaretAtBodyStart(following);syncModelFromRich()}
       }
     }
     if(failed.length)toast(failed[0]+(failed.length>1?' ('+failed.length+' files were not added)':''),6000);
     else if(others.length)toast((others.length===1?'Attached '+others[0].name:'Attached '+others.length+' files')+belowNote(dest));
     else if(pictures.length&&dest.below)toast((pictures.length===1?'Picture placed':'Pictures placed')+belowNote(dest));
   }catch(error){if(error.name!=='AbortError')toast(error.message)}
 }
 function track(original,name){
   AttachmentFolder.record('image',original,name);
 }
 async function reference(lib,src){
   if(/^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,/i.test(src)){
     const data=src.slice(src.indexOf(',')+1),length=Math.floor(data.length*3/4);
     const large=length>25*1024*1024;
     if(large&&!AttachmentFolder.uses()&&!await appConfirm('Import large image?','The image on the clipboard is '+(length/1048576).toFixed(1)+' MB. Importing it makes your library larger.','Import'))throw new DOMException('Cancelled','AbortError');
     return {...await AttachmentFolder.importImage(lib,data,large,'Clipboard image'),name:'Clipboard image'};
   }
   if(/^[a-z][a-z+.-]*:/i.test(src)&&!/^https:\/\/|^file:|^[a-z]:[/\\]/i.test(src))throw Error('Choose a local file or a public HTTPS image.');
   const image=await AttachmentFolder.importReference(lib,src);
   if(!image)throw new DOMException('Cancelled','AbortError');
   return image;
 }
 // #66: a typed ![alt](https://…) line imports that image into the library and shows it.
 const importingTyped=new WeakSet();
 window.importTypedImage=async block=>{
   const m=/^!\[([^\]\n]*)\]\(([^)\s]+)\)$/.exec(richBlockPlainText(block).replace(/\u200b/g,'').trim());
   const dest=here();if(!m||!dest||importingTyped.has(block))return;
   importingTyped.add(block);
   try{
     const asset=await reference(dest.lib,m[2]);
     if(!block.isConnected||db!==dest.model||selected!==dest.id||storage.handle?.id!==dest.lib)throw Error('The document changed during import. Retry.');
     forceRichHistoryCheckpoint();track(asset,asset.name);
     const holder=document.createElement('div');holder.innerHTML=markdownToEditorHTML(managedImageMarkdown(m[1]||asset.name.replace(/\.[^.]+$/,''),asset.hash,asset.extension));
     const image=holder.firstElementChild;block.replaceWith(image);
     let next=image.nextElementSibling;if(!next||next.dataset.mdblock!=='p'||richBlockPlainText(next)){next=document.createElement('div');next.dataset.mdblock='p';next.innerHTML='<br>';image.after(next)}
     placeCaretAtBodyStart(next);rememberRichSelection();syncModelFromRich();
   }catch(error){if(error.name!=='AbortError')toast(error.message)}
   finally{importingTyped.delete(block)}
 };
 function openImageHit(e){
   const hit=e.target.closest('.imageSearchHit');if(!hit||(e.type==='pointerdown'&&e.button!==0))return;
   e.preventDefault();e.stopImmediatePropagation();const index=Number(hit.dataset.imageIndex),id=hit.closest('[data-id]').dataset.id;
   completeSearchAction(id);openSelectedInFullEditor(id);
   requestAnimationFrame(()=>{const block=root.querySelectorAll('[data-mdblock=image]')[index];if(block){
     block.scrollIntoView({block:'center'});block.classList.add('imageSearchCurrent');setTimeout(()=>block.classList.remove('imageSearchCurrent'),1400);
   }});
 }
 $('tree').addEventListener('pointerdown',openImageHit,true);$('tree').addEventListener('click',openImageHit,true);
 const context=document.createElement('div');context.className='tagSuggestions hidden';context.setAttribute('role','menu');document.body.append(context);
 let chosen=null,dragged=null,dropTarget=null;
 function select(block){chosen?.classList.remove('imageSelected');chosen=block;block?.classList.add('imageSelected')}
 function info(block){
   const image=managedImageLine(block.dataset.imageSource),cap=block.querySelector('figcaption');
   if(cap)image.caption=cap.textContent;
   return image;
 }
 function change(block,props,checkpoint=true){
   if(checkpoint)forceRichHistoryCheckpoint();
   const image={...info(block),...props},line=imageSource(image),template=document.createElement('template');
   template.innerHTML=managedImageBlock(line);const updated=template.content.firstElementChild;
   block.replaceWith(updated);restoreManagedImageWidths();select(updated);syncModelFromRich();return updated;
 }
 function remove(block){
   forceRichHistoryCheckpoint();
   if(root.children.length===1){root.innerHTML='<div data-mdblock="p"><br></div>';placeCaretAtBodyStart(root.firstElementChild)}
   else{const after=block.nextElementSibling,before=block.previousElementSibling;block.remove();if(after)placeCaretAtBodyStart(after);else if(before)placeCaretAtEnd(before)}
   root.focus({preventScroll:true});
   select(null);syncModelFromRich();
 }
 // #70: Enter in a caption, or with an image selected, continues in a paragraph right below the image
 // (an empty one that's already there, otherwise a new one), never at the top of the note.
 function caretBelow(block){
   let next=block.nextElementSibling;
   if(!next||next.dataset.mdblock!=='p'||richBlockPlainText(next).replace(/\u200b/g,'')){
     forceRichHistoryCheckpoint();next=document.createElement('div');next.dataset.mdblock='p';next.innerHTML='<br>';block.after(next);
   }
   select(null);root.focus({preventScroll:true});placeCaretAtBodyStart(next);syncModelFromRich();rememberRichSelection();keepRichCaretVisible();
 }
 // #71: Add/Edit caption puts a visible cursor at the end of the caption.
 function editCaption(caption){
   if(!caption?.isConnected)return;
   caption.focus({preventScroll:true});
   const r=document.createRange();r.selectNodeContents(caption);r.collapse(false);const sel=getSelection();sel.removeAllRanges();sel.addRange(r);
   caption.scrollIntoView({block:'nearest'});
 }
 function chooseRange(block){const r=document.createRange();r.selectNode(block);const sel=getSelection();sel.removeAllRanges();sel.addRange(r)}
 root.addEventListener('pointerdown',e=>{
   const block=e.target.closest('[data-mdblock=image]');select(block);
   const corner=e.target.closest('[data-corner]');if(!corner||!block)return;
   e.preventDefault();const fig=block.querySelector('figure'),width=fig.getBoundingClientRect().width,x=e.clientX,y=e.clientY;
   const sign=corner.dataset.corner.endsWith('w')?-1:1,vertical=corner.dataset.corner.startsWith('n')?-1:1;
   const ratio=width/Math.max(1,block.querySelector('.imageSurface').offsetHeight);
   const owner=db,ownerId=editorDisplayedId;
   let nextWidth=Math.round(width),checkpointed=false;
   function move(event){
     if(event.pointerId!==e.pointerId)return;
     if(db!==owner||selected!==ownerId||editorDisplayedId!==ownerId||!block.isConnected){finish(event);return}
     const dx=sign*(event.clientX-x),dy=vertical*(event.clientY-y)*ratio;
     const delta=Math.abs(dx)>Math.abs(dy)?dx:dy;
     const requested=Math.round(Math.max(16,Math.min(block.clientWidth,width+delta)));
     if(requested===nextWidth)return;
     if(!checkpointed){forceRichHistoryCheckpoint();checkpointed=true}
     nextWidth=requested;
     fig.style.width=nextWidth+'px';
     block.dataset.imageSource=imageSource({...info(block),width:nextWidth});
     const pixels=block.querySelector('.imagePixels img');if(pixels)pixels.width=nextWidth;
     // Keep the visible size in the model throughout the gesture. WKWebView can
     // lose pointer capture before pointerup, or navigation can detach the handle.
     syncModelFromRich();
   }
   function finish(event){
     if(event.pointerId!==e.pointerId)return;
     window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',finish);
     corner.removeEventListener('lostpointercapture',finish);
     if(corner.hasPointerCapture(e.pointerId))corner.releasePointerCapture(e.pointerId);
     resetEditorHistoryGroup();
   }
   corner.setPointerCapture(e.pointerId);
   corner.addEventListener('lostpointercapture',finish);
   window.addEventListener('pointermove',move);window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',finish);
 });
 root.addEventListener('click',e=>{
   const block=e.target.closest('[data-mdblock=image]');
   if(block&&!e.target.closest('figcaption,.imageCorner,.imageGrip')){root.focus({preventScroll:true});const r=document.createRange();r.setStartAfter(block);r.collapse(true);const sel=getSelection();sel.removeAllRanges();sel.addRange(r)}
 });
 root.addEventListener('keydown',e=>{
   if(e.target.closest('figcaption')&&e.key==='Enter'&&!e.isComposing){e.preventDefault();e.stopImmediatePropagation();syncModelFromRich();caretBelow(e.target.closest('[data-mdblock=image]'));return}
   if(e.target!==root)return;
   const sel=getSelection(),r=sel.rangeCount&&sel.getRangeAt(0),b=r&&bodyBlock(r.startContainer);
   if(e.key==='Enter'&&!e.shiftKey&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.isComposing){
     // A selected image, or the cursor placed right after one (a click on the image puts it there).
     const after=r?.collapsed&&r.startContainer===root?root.childNodes[r.startOffset-1]:null;
     const image=chosen?.isConnected?chosen:after?.dataset?.mdblock==='image'?after:null;
     if(image){e.preventDefault();e.stopImmediatePropagation();caretBelow(image);return}
   }
   if(['Delete','Backspace'].includes(e.key)&&r?.collapsed){
     const adjacent=e.key==='Backspace'&&b&&atBodyBlockStart(b,r)?b.previousElementSibling:null;
     if(adjacent?.dataset.mdblock==='image'&&b.dataset.mdblock==='p'&&!richBlockPlainText(b)){
       e.preventDefault();e.stopImmediatePropagation();forceRichHistoryCheckpoint();b.remove();select(null);
       const tail=document.createRange();tail.setStartAfter(adjacent);tail.collapse(true);sel.removeAllRanges();sel.addRange(tail);syncModelFromRich();rememberRichSelection();return;
     }
     const image=chosen?.isConnected?chosen:adjacent?.dataset.mdblock==='image'?adjacent:null;
     if(image){e.preventDefault();e.stopImmediatePropagation();remove(image);return}
   }
   if(!e.metaKey&&!e.ctrlKey&&!e.altKey)select(null);
 },true);
 function clearDrop(){if(dropTarget)delete dropTarget.dataset.imageDrop;dropTarget=null}
 root.addEventListener('dragstart',e=>{if(!e.target.closest('.imageGrip'))return;dragged=e.target.closest('[data-mdblock=image]');e.dataTransfer.setData('application/x-yutanohe-image-move','1');e.dataTransfer.effectAllowed='move'});
 root.addEventListener('dragover',e=>{
   if(!dragged)return;clearDrop();const target=bodyBlock(e.target);
   if(!target||target===dragged)return;e.preventDefault();dropTarget=target;
   const box=target.getBoundingClientRect();target.dataset.imageDrop=e.clientY<box.top+box.height/2?'before':'after';
 });
 root.addEventListener('drop',e=>{
   if(!dragged)return;e.preventDefault();e.stopImmediatePropagation();
   if(dropTarget&&dragged.isConnected){
     forceRichHistoryCheckpoint();dropTarget[dropTarget.dataset.imageDrop](dragged);syncModelFromRich();
   }
   clearDrop();dragged=null;
 },true);
 root.addEventListener('dragend',()=>{clearDrop();dragged=null});
 const replacePicker=document.createElement('input');replacePicker.type='file';replacePicker.accept=picker.accept;
 let replaceTarget=null;
 replacePicker.onchange=async()=>{
   const block=replaceTarget,file=replacePicker.files[0],lib=storage.handle?.id;
   if(!file||!block?.isConnected||!lib)return;
   try{
     const picture=await pictureAsset(file,lib,file.size>LARGE),asset=picture?.asset;
     if(!asset)throw Error('“'+file.name+'” is not a picture YTNH can show.');
     if(!block.isConnected||storage.handle?.id!==lib)return;
     forceRichHistoryCheckpoint();track(asset,file.name);
     change(block,{hash:asset.hash,ext:asset.extension},false);toast('Image replaced. Review the caption and Alt text.');
   }catch(error){toast(error.message)}
 };
 function action(block,key){
   const data=info(block);
   switch(key){
   case 'left':case 'center':change(block,{align:key});break;
   case 'caption':{const updated=data.caption==null?change(block,{caption:''}):block;const caption=updated.querySelector('figcaption');editCaption(caption);requestAnimationFrame(()=>{if(document.activeElement!==caption)editCaption(caption)});break}
   case 'no-caption':change(block,{caption:null});break;
   case 'alt':{
     resetModalShell();$('modalTitle').textContent='Edit Alt Text';const input=document.createElement('input');input.className='field';input.value=data.alt;
     $('modalExtra').replaceChildren(input);$('modalOK').onclick=()=>{closeModalShell();if(block.isConnected)change(block,{alt:input.value})};$('modalbg').classList.add('open');input.focus();input.select();break;
   }
   case 'replace':replaceTarget=block;replacePicker.value='';replacePicker.click();break;
   case 'reveal':case 'files':case 'rename':{const found=editorFileEntry(block);if(!found){toast('This picture is not in the library.');break}
     if(key==='reveal')revealItemFile(found.entry);else if(key==='files')showFileInPane(found.item,found.entry);else renameItemFile(found.item,found.entry);break}
   case 'open':AttachmentFolder.open('image',storage.handle.id,data.hash,db.imageAssets[data.hash]).catch(error=>toast(error.message));break;
   case 'remove':remove(block);break;
   case 'copy':case 'cut':chooseRange(block);document.execCommand(key);break;
   }
 }
 root.addEventListener('contextmenu',e=>{
   const block=e.target.closest('[data-mdblock=image]');if(!block)return;
   e.preventDefault();e.stopImmediatePropagation();select(block);context.replaceChildren();
   const caption=info(block).caption!=null;
   for(const [id,label] of [['left','Align left'],['center','Align center'],['caption',caption?'Edit caption':'Add caption'],...(caption?[['no-caption','Remove caption']]:[]),['alt','Edit alt text'],['replace','Replace image'],['copy','Copy'],['cut','Cut'],['open','Open original externally'],['reveal',revealFileLabel()],['files','Show in Files pane'],['rename','Rename…'],['remove','Remove from note']]){
     const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('role','menuitem');
     b.onclick=()=>{context.classList.add('hidden');action(block,id)};context.append(b);
   }
   context.classList.remove('hidden');context.style.left=Math.max(4,Math.min(e.clientX,innerWidth-context.offsetWidth-4))+'px';
   context.style.top=Math.max(4,Math.min(e.clientY,innerHeight-context.offsetHeight-4))+'px';
 },true);
 document.addEventListener('pointerdown',e=>{if(!context.contains(e.target))context.classList.add('hidden');if(!root.contains(e.target)&&!context.contains(e.target))select(null)});
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!context.classList.contains('hidden')){e.preventDefault();e.stopImmediatePropagation();context.classList.add('hidden');root.focus()}},true);
 for(const type of ['copy','cut'])root.addEventListener(type,e=>{
   const sel=getSelection();if(!sel?.rangeCount)return;const single=sel.isCollapsed&&chosen?.isConnected;if(sel.isCollapsed&&!single)return;
   const holder=document.createElement('div');holder.append(single?chosen.cloneNode(true):sel.getRangeAt(0).cloneContents());
   const blocks=[...holder.querySelectorAll('[data-mdblock=image]')];if(!blocks.length)return;
   const markdown=clipboardHTMLToMarkdown(holder.innerHTML);
   e.preventDefault();e.stopImmediatePropagation();
   e.clipboardData.setData('application/x-yutanohe-images',JSON.stringify({lib:storage.handle.id,markdown}));
   for(const b of blocks){
     const image=info(b),fig=document.createElement('figure'),img=b.querySelector('img')?.cloneNode();
     if(img){img.alt=image.alt;if(image.width)img.width=image.width;fig.append(img)}else fig.append(document.createTextNode(image.alt||'Image'));
     if(image.align==='center')fig.style.textAlign='center';
     if(image.caption!=null){const cap=document.createElement('figcaption');cap.textContent=image.caption;fig.append(cap)}
     b.replaceWith(fig);
   }
   e.clipboardData.setData('text/html',holder.innerHTML);e.clipboardData.setData('text/plain',markdown);
   if(type==='cut'){if(single)remove(chosen);else{forceRichHistoryCheckpoint();sel.deleteFromDocument();syncModelFromRich();select(null)}}
 },true);
 root.addEventListener('paste',e=>{
   const raw=e.clipboardData?.getData('application/x-yutanohe-images');if(!raw)return;
   let copy;try{copy=JSON.parse(raw)}catch{return}
   if(copy.lib!==storage.handle?.id||typeof copy.markdown!=='string')return;
   const dest=here();if(!dest)return;
   e.preventDefault();e.stopImmediatePropagation();forceRichHistoryCheckpoint();
   const md=copy.markdown;insertFormattedPaste(managedImageLine(md.split('\n').at(-1))?md+'\n':md,dest.range);
 },true);

 let importingSource=false;
 $('sourceToggle').addEventListener('click',async e=>{
   if(!storage.handle?.sqlite||!canAdd()||!sourceMode())return;
   const source=$('content'),before=source.value,refs=externalDocumentImages(before);
   if(!refs.length)return;
   e.preventDefault();e.stopImmediatePropagation();if(importingSource)return;
   importingSource=true;
   const lib=storage.handle.id,id=selected,model=db,lines=before.split('\n'),pending=new Map();
   try{
     for(const ref of refs){
       if(!pending.has(ref.src))pending.set(ref.src,await reference(lib,ref.src));
       const asset=pending.get(ref.src);
       lines[ref.index]=imageSource({...ref,hash:asset.hash,ext:asset.extension});
     }
     if(!sourceMode()||db!==model||selected!==id||storage.handle?.id!==lib||source.value!==before)throw Error('The source changed during import. Retry.');
     forceRichHistoryCheckpoint();for(const asset of pending.values())track(asset,asset.name);
     source.value=lines.join('\n');syncModelFromSource();$('sourceToggle').click();
   }catch(error){if(error.name!=='AbortError')toast(error.message)}
   finally{importingSource=false}
 },true);
 root.addEventListener('paste',async e=>{
   if(!available()||e.clipboardData?.types.includes('application/x-yutanohe-inline'))return;
   const html=e.clipboardData?.getData('text/html');if(!html||!/<img\b/i.test(html))return;
   const template=document.createElement('template');template.innerHTML=html;
   const images=[...template.content.querySelectorAll('img')];if(!images.length)return;
   // The browser version can't fetch pictures from the web: the text is pasted as usual then.
   if(storage.handle.web&&images.some(i=>!/^data:image\//i.test(i.getAttribute('src')||'')))return;
   const dest=here();if(!dest)return;
   const leftOut=n=>n&&toast(n===1?'The text was pasted without its picture. Add the picture from its file.':'The text was pasted without '+n+' of its pictures. Add them from their files.',6000);
   const text=template.content.textContent.trim(),files=Array.from(e.clipboardData.files||[]);
   // Word gives pictures an address on this computer that can't be read. The text is pasted as usual then; a picture
   // copied on its own also comes as a file.
   const usable=img=>/^https:\/\/|^data:image\//i.test(img.getAttribute('src')||'');
   if(text&&(dest.below||!images.some(usable))){setTimeout(()=>leftOut(images.length));return}
   e.preventDefault();e.stopImmediatePropagation();
   if(!text&&!images.some(usable)){if(files.length)addFiles(files,dest);else toast('This picture can’t be pasted. Insert it from its file instead.',6000);return}
   const pending=[],key=uuid();let missing=0;
   try{
     for(const img of images){
       let asset=null;
       if(usable(img))try{asset=await reference(dest.lib,img.getAttribute('src'))}catch(error){if(error.name==='AbortError'||!text)throw error}
       if(!asset){missing++;img.remove();continue}
       const marker=key+'-'+pending.length;pending.push({asset,marker,alt:img.getAttribute('alt')??asset.name});
       img.replaceWith(document.createTextNode(marker));
     }
     let md=clipboardHTMLToMarkdown(template.innerHTML);
     for(const {asset,marker,alt} of pending){
       if(!md.includes(marker))throw Error('Unable to preserve this image in the pasted selection.');
       md=md.replace(marker,()=>'\n'+managedImageMarkdown(alt,asset.hash,asset.extension)+'\n');
     }
     if(!valid(dest))throw Error('The document changed during import. Retry.');
     forceRichHistoryCheckpoint();for(const {asset} of pending)track(asset,asset.name);
     insertAt(dest,md);leftOut(missing);
   }catch(error){if(error.name!=='AbortError')toast(error.message)}
 },true);

 let pickerDest;
 preserveRichToolbarSelection(button);
 button.onclick=()=>{restoreRichSelection();pickerDest=here();if(pickerDest){picker.value='';picker.click()}};
 picker.onchange=()=>addFiles(Array.from(picker.files),pickerDest);
 const filePicker=document.createElement('input');filePicker.type='file';filePicker.multiple=true;let attachDest;
 preserveRichToolbarSelection(attach);
 attach.onclick=()=>{restoreRichSelection();attachDest=here();if(attachDest){filePicker.value='';filePicker.click()}};
 filePicker.onchange=()=>addFiles(Array.from(filePicker.files),attachDest,{asFiles:true});
 root.addEventListener('paste',e=>{
   const files=Array.from(e.clipboardData?.files||[]);if(!files.length||e.clipboardData.types.includes('text/html'))return;
   if(needsFolder()){e.preventDefault();e.stopImmediatePropagation();askForFolder();return}
   const dest=here();if(!dest)return;e.preventDefault();e.stopImmediatePropagation();addFiles(files,dest);
 },true);
 root.addEventListener('dragover',e=>{if((available()||needsFolder())&&e.dataTransfer.types.includes('Files'))e.preventDefault()});
 root.addEventListener('drop',e=>{
   if(!e.dataTransfer.files.length||!available()&&!needsFolder())return;
   e.preventDefault();e.stopImmediatePropagation();
   if(!available()){askForFolder();return}
   let range=document.caretRangeFromPoint?.(e.clientX,e.clientY);
   if(!range){const point=document.caretPositionFromPoint?.(e.clientX,e.clientY);if(point){range=document.createRange();range.setStart(point.offsetNode,point.offset);range.collapse(true)}}
   addFiles(Array.from(e.dataTransfer.files),destination(range));
 },true);
 root.addEventListener('dblclick',e=>{
   const block=e.target.closest('[data-mdblock=image]');if(!block||sourceMode()||e.target.closest('.imageAsk'))return;
   const ref=managedImageLine(block.dataset.imageSource),metadata=db.imageAssets?.[ref?.hash];
   if(metadata){e.preventDefault();AttachmentFolder.open('image',storage.handle.id,ref.hash,metadata).catch(error=>toast(error.message))}
 });
 let attempted=new WeakSet();
 // The attachment folder was chosen, allowed or changed.
 window.reloadManagedImages=()=>{attempted=new WeakSet();refresh()};
 async function show(block){
   if(attempted.has(block))return;
   attempted.add(block);
   const ref=managedImageLine(block.dataset.imageSource),meta=db?.imageAssets?.[ref?.hash],lib=storage.handle?.id;
   if(!meta||!lib||meta.extension!==ref.ext)return;
   function retry(){setTimeout(()=>{if(block.isConnected){attempted.delete(block);near.observe(block)}},15000)}
   try{
     const bytes=await AttachmentFolder.readImage(lib,ref.hash,meta);
     if(!block.isConnected||storage.handle?.id!==lib)return;
     if(!bytes){block.querySelector('.imagePixels').textContent='Image not yet available';retry();return}
     const pixels=block.querySelector('.imagePixels');if(!pixels)return;
     if(bytes.ask){const b=document.createElement('button');b.type='button';b.className='imageAsk';b.textContent=AttachmentFolder.askText(bytes.ask,meta);b.onclick=e=>{e.preventDefault();e.stopPropagation();AttachmentFolder.answerAsk(bytes.ask,'image',ref.hash)};pixels.replaceChildren(b);return}
     if(bytes.unavailable){pixels.textContent=(meta.name||'Image')+' · Preview unavailable';return}
     const types={jpg:'jpeg',svg:'svg+xml'};
     const image=new Image();image.draggable=false;image.alt=ref.alt;const current=managedImageLine(block.dataset.imageSource);if(current?.width)image.width=current.width;image.decoding='async';image.loading='lazy';
     image.onerror=()=>{if(block.contains(image))image.replaceWith(document.createTextNode('Preview unavailable'))};
     // SVG stays in the browser's restricted image context.
     image.src='data:image/'+(types[bytes.extension]||bytes.extension)+';base64,'+bytes.data;
     pixels.replaceChildren(image);
   }catch(error){if(block.isConnected){block.querySelector('.imagePixels').textContent='Image could not be verified';retry()}}
 }
 const near=new IntersectionObserver(entries=>{
   for(const {target,isIntersecting} of entries)if(isIntersecting){near.unobserve(target);show(target)}
 },{root:root.closest('.documentScroll'),rootMargin:'320px'});
 function refresh(){restoreManagedImageWidths(root);for(const block of root.querySelectorAll('[data-mdblock=image]'))if(!attempted.has(block))near.observe(block)}
 // Native WebView resize handles change the image itself, bypassing our corner handler.
 // Persist explicit pixel dimensions through the same occurrence-local Markdown codec.
 new MutationObserver(records=>{
   if(!editorIsOpen()||sourceMode()||selected!==editorDisplayedId)return;
   const images=new Set(records.map(record=>record.target));
   for(const image of images){
     if(!image.matches('img')||!root.contains(image))continue;
     const block=image.closest('[data-mdblock=image]');if(!block)continue;
     const prior=info(block),figure=block.querySelector('figure');
     const styled=/^([0-9]+(?:\.[0-9]+)?)px$/.exec(image.style.width);
     const width=Math.round(styled?Number(styled[1]):Number(image.getAttribute('width')));
     if(!Number.isFinite(width)||width<16||width===prior.width)continue;
     forceRichHistoryCheckpoint();
     figure.style.width=width+'px';image.width=width;
     image.style.removeProperty('width');image.style.removeProperty('height');image.removeAttribute('height');
     block.dataset.imageSource=imageSource({...prior,width});
     syncModelFromRich();
   }
 }).observe(root,{subtree:true,attributes:true,attributeFilter:['style','width']});
 new MutationObserver(refresh).observe(root,{childList:true,subtree:true});
}
