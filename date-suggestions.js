"use strict";
// Date suggestions while typing @dates in titles and the editor.
// Declarations only; loaded before the main script.
let dateCompletion=null,dateChoice=0;
function closeDateSuggestions(){if(dateCompletion){const el=dateCompletion.el;restoreTextCorrections(el);el.removeAttribute('aria-controls');el.removeAttribute('aria-expanded');el.removeAttribute('aria-activedescendant')}dateCompletion=null;dateSuggestions.classList.add('hidden')}
function titleCaretRect(el){
 if(el===$("richEditor")){const r=getSelection()?.rangeCount?getSelection().getRangeAt(0).getBoundingClientRect():el.getBoundingClientRect();return {left:r.left,bottom:r.bottom}}
 const box=el.getBoundingClientRect(),style=getComputedStyle(el),mirror=document.createElement('div');
 for(const key of ['font','letterSpacing','lineHeight','padding','border','boxSizing','wordBreak','overflowWrap'])mirror.style[key]=style[key];
 Object.assign(mirror.style,{position:'fixed',visibility:'hidden',whiteSpace:el.tagName==='INPUT'?'pre':'pre-wrap',width:box.width+'px',left:box.left+'px',top:box.top+'px'});
 mirror.textContent=el.value.slice(0,el.selectionStart);const marker=document.createElement('span');marker.textContent='\u200b';mirror.append(marker);document.body.append(mirror);const r=marker.getBoundingClientRect();mirror.remove();return {left:r.left-el.scrollLeft,bottom:r.bottom-el.scrollTop};
}
function updateDateSuggestions(el){
 closeDateSuggestions();if(!db||editorComposing)return;const token=titleDateToken(el);if(!token)return;
 // In a create field a chosen date stays in the text (“!24/12/2026 ”). It is finished: opening the list again would
 // take the next Enter, which creates the item.
 if(el.dataset?.captureText&&/^\d{1,2}\/\d{1,2}\/\d{4}\s/.test(token.expression))return;
 const date=parseTitleDate(token.expression),dates=token.expression===''?[today()]:date?[date]:['today','tomorrow','next monday','next friday','bugün','yarın','haftaya pazartesi','haftaya cuma'].filter(x=>foldDateText(x).startsWith(foldDateText(token.expression))).map(x=>parseTitleDate(x)).filter((d,i,a)=>d&&a.indexOf(d)===i);
 if(!dates.length)return;closeTagSuggestions();(el.closest?.('dialog')||document.body).append(dateSuggestions);dateCompletion={...token,dates,calendar:token.expression===''};suspendTextCorrections(token.el);dateSuggestions.dataset.calView='days';dateSuggestions.setAttribute('aria-label',token.due?'Due date suggestions':'Scheduled date suggestions');dateChoice=0;dateSuggestions.replaceChildren();
 dates.forEach((d,index)=>{const b=document.createElement('button');b.type='button';b.id='dateSuggestion'+index;b.textContent=(token.expression===''?(index?'Tomorrow · ':'Today · '):token.due?'Due · ':'Schedule · ')+d.split('-').reverse().join('/');b.setAttribute('role','option');b.onmousedown=e=>e.preventDefault();b.onclick=()=>acceptDateSuggestion(index);dateSuggestions.append(b)});
 el.setAttribute('aria-controls',dateSuggestions.id);el.setAttribute('aria-expanded','true');dateSuggestions.classList.remove('hidden');const r=titleCaretRect(el);dateSuggestions.style.left=Math.max(8,Math.min(r.left,innerWidth-dateSuggestions.offsetWidth-8))+'px';dateSuggestions.style.top=Math.max(8,Math.min(r.bottom+5,innerHeight-dateSuggestions.offsetHeight-8))+'px';if(dateCompletion.calendar)renderTitleCalendar();else paintDateChoice();positionDateSuggestions(el)
}
function positionDateSuggestions(el){const r=titleCaretRect(el);dateSuggestions.style.left=Math.max(8,Math.min(r.left,innerWidth-dateSuggestions.offsetWidth-8))+'px';dateSuggestions.style.top=Math.max(8,Math.min(r.bottom+5,innerHeight-dateSuggestions.offsetHeight-8))+'px'}
function moveTitleCalendar(days){dateSuggestions.dataset.calView='days';const d=new Date(dateCompletion.dates[0]+'T12:00:00');d.setDate(d.getDate()+days);const value=iso(d);if(value<'2026-01-01'||value>'2150-12-31')return;dateCompletion.dates=[value];renderTitleCalendar();positionDateSuggestions(dateCompletion.el)}
// The one date picker: a month of days, with the title opening a 12-month overview of the year and,
// from there, a 12-year overview. Used by @/! suggestions, Jump to Date and every date field.
const DATE_PICKER_MIN='2026-01-01',DATE_PICKER_MAX='2150-12-31';
function clampPickerDate(date){return date<DATE_PICKER_MIN?DATE_PICKER_MIN:date>DATE_PICKER_MAX?DATE_PICKER_MAX:date}
function pickerDateIn(value,year,month){const day=Number(value.slice(8,10)),last=new Date(year,month+1,0).getDate();return clampPickerDate(iso(new Date(year,month,Math.min(day,last),12)))}
function datePickerView(container){return container?.dataset.calView||'days'}
function monthPickerHTML(value,weeks=true,view='days'){
 const selectedDate=new Date(value+'T12:00:00'),year=selectedDate.getFullYear(),thisMonth=today().slice(0,7);
 const foot='<div class="titleCalFoot"><button type="button" class="calToday" data-pick-today="1">Today</button></div>';
 if(view==='months'){
  const months=Array.from({length:12},(_,m)=>{const key=year+'-'+String(m+1).padStart(2,'0'),label=new Date(year,m,1,12).toLocaleDateString('en-GB',{month:'short'}).replace(/^Sept$/,'Sep');
    return `<button type="button" data-cal-pick-month="${key}" aria-label="${new Date(year,m,1,12).toLocaleDateString('en-GB',{month:'long',year:'numeric'})}" aria-selected="${key===value.slice(0,7)}" class="${key===value.slice(0,7)?'active ':''}${key===thisMonth?'today':''}" ${key<DATE_PICKER_MIN.slice(0,7)||key>DATE_PICKER_MAX.slice(0,7)?'disabled':''}>${label}</button>`}).join('');
  return '<div class="titleCalHead"><button type="button" data-cal-step="-12" aria-label="Previous year">‹</button><button type="button" class="calTitle" data-cal-view="years" aria-label="Choose year">'+year+'</button><button type="button" data-cal-step="12" aria-label="Next year">›</button></div><div class="calOverview">'+months+'</div>'+foot;
 }
 if(view==='years'){
  const first=year-((year-2026)%12+12)%12;
  const years=Array.from({length:12},(_,n)=>{const y=first+n;return `<button type="button" data-cal-pick-year="${y}" aria-selected="${y===year}" class="${y===year?'active ':''}${String(y)===today().slice(0,4)?'today':''}" ${y<2026||y>2150?'disabled':''}>${y}</button>`}).join('');
  return '<div class="titleCalHead"><button type="button" data-cal-step="-144" aria-label="Previous years">‹</button><strong>'+first+'–'+(first+11)+'</strong><button type="button" data-cal-step="144" aria-label="Next years">›</button></div><div class="calOverview">'+years+'</div>'+foot;
 }
 const start=new Date(selectedDate.getFullYear(),selectedDate.getMonth(),1,12);start.setDate(start.getDate()-(start.getDay()+6)%7);
 return '<div class="titleCalHead"><button type="button" data-month="-1" aria-label="Previous month">‹</button><button type="button" class="calTitle" data-cal-view="months" aria-label="Choose month and year">'+selectedDate.toLocaleDateString('en-GB',{month:'long',year:'numeric'})+'</button><button type="button" data-month="1" aria-label="Next month">›</button></div><div class="titleCalGrid'+(weeks?' withWeeks':'')+'">'+(weeks?'<small>Wk</small>':'')+['Mo','Tu','We','Th','Fr','Sa','Su'].map(x=>'<small>'+x+'</small>').join('')+Array.from({length:42},(_,i)=>{const d=new Date(start);d.setDate(d.getDate()+i);const date=iso(d);return (weeks&&i%7===0?'<small class="weekLabel">'+isoWeek(d)+'</small>':'')+`<button type="button" role="option" id="titleCal${date}" data-pick-date="${date}" aria-label="${date}" aria-selected="${date===value}" class="${date===value?'active ':''}${date===today()?'today ':''}${d.getMonth()!==selectedDate.getMonth()?'outside':''}" ${date<DATE_PICKER_MIN||date>DATE_PICKER_MAX?'disabled':''}>${d.getDate()}</button>`}).join('')+'</div>'+foot;
}
// Handles the overview buttons shared by every picker. Returns {value} to repaint at a new date,
// {pick} when Today was chosen, or null for buttons the caller handles (days and ‹ › months).
function datePickerAction(container,button,value){
 const d=button.dataset;
 if(d.calView){container.dataset.calView=d.calView;return {value}}
 if(d.calStep){const date=new Date(value+'T12:00:00');return {value:pickerDateIn(value,date.getFullYear(),date.getMonth()+Number(d.calStep))}}
 if(d.calPickMonth){container.dataset.calView='days';const [y,m]=d.calPickMonth.split('-').map(Number);return {value:pickerDateIn(value,y,m-1)}}
 if(d.calPickYear){container.dataset.calView='months';return {value:pickerDateIn(value,Number(d.calPickYear),Number(value.slice(5,7))-1)}}
 if(d.pickToday){container.dataset.calView='days';return {pick:clampPickerDate(today())}}
 return null;
}
// Keys shared by the pickers: arrows move a day (a month or year in the overviews), Page Up/Down a month,
// Shift+Page Up/Down a year, Escape leaves an overview. Returns the new value, or null when not handled.
function datePickerKey(container,e,value){
 const view=datePickerView(container),date=new Date(value+'T12:00:00'),y=date.getFullYear(),m=date.getMonth();
 if(e.key==='Escape'&&view!=='days'){container.dataset.calView=view==='years'?'months':'days';return value}
 if(e.key==='PageUp'||e.key==='PageDown'){const n=e.key==='PageUp'?-1:1;return e.shiftKey||view!=='days'?pickerDateIn(value,y+n*(view==='years'?12:1),m):pickerDateIn(value,y,m+n)}
 const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:view==='days'?-7:-4,ArrowDown:view==='days'?7:4}[e.key];if(step===undefined)return null;
 if(view==='months')return pickerDateIn(value,y,m+step);
 if(view==='years')return pickerDateIn(value,y+step,m);
 date.setDate(date.getDate()+step);return clampPickerDate(iso(date));
}
// In an overview, Enter on the highlighted month or year opens it.
function datePickerEnter(container,value){
 const view=datePickerView(container);if(view==='days')return false;
 container.dataset.calView=view==='years'?'months':'days';return true;
}
function renderTitleCalendar(){const value=dateCompletion.dates[0],selectedDate=new Date(value+'T12:00:00');dateSuggestions.innerHTML=monthPickerHTML(value,true,datePickerView(dateSuggestions));
 dateCompletion.el.setAttribute('aria-activedescendant','titleCal'+value);
 dateSuggestions.querySelectorAll('button').forEach(b=>b.onmousedown=e=>e.preventDefault());
 dateSuggestions.querySelectorAll('[data-pick-date]').forEach(b=>b.onclick=()=>{dateCompletion.dates=[b.dataset.pickDate];acceptDateSuggestion(0)});
 dateSuggestions.querySelectorAll('[data-month]').forEach(b=>b.onclick=()=>{const d=new Date(selectedDate.getFullYear(),selectedDate.getMonth()+Number(b.dataset.month),1,12);moveTitleCalendar(Math.round((d-selectedDate)/86400000))});
 dateSuggestions.querySelectorAll('[data-cal-view],[data-cal-step],[data-cal-pick-month],[data-cal-pick-year],[data-pick-today]').forEach(b=>b.onclick=()=>{
   const act=datePickerAction(dateSuggestions,b,value);if(!act)return;
   if(act.pick){dateCompletion.dates=[act.pick];acceptDateSuggestion(0);return}
   dateCompletion.dates=[act.value];renderTitleCalendar();positionDateSuggestions(dateCompletion.el)});
}
function paintDateChoice(){[...dateSuggestions.children].forEach((b,i)=>{b.classList.toggle('active',i===dateChoice);b.setAttribute('aria-selected',String(i===dateChoice))});dateSuggestions.children[dateChoice]?.scrollIntoView({block:'nearest'}); /* #54 */dateCompletion?.el.setAttribute('aria-activedescendant','dateSuggestion'+dateChoice)}
function acceptDateSuggestion(index=dateChoice){
 const token=dateCompletion;if(!token)return;if(token.inline)return acceptInlineDate(token,index);if(token.el.dataset.captureText)return acceptCaptureDate(token,index);const el=token.el,item=itemById(db,el.dataset.itemId||selected),current=titleDateToken(el);if(!item||!current||current.start!==token.start||current.end!==token.end)return closeDateSuggestions();
 closeDateSuggestions();item.title=el.value;checkpoint();resetEditorHistoryGroup();
 el.setRangeText('',token.start,token.end,'start');const caret=el.selectionStart;item.title=el.value;if(token.due)item.dueDate=token.dates[index];else addExplicitScheduledDate(item,token.dates[index]);touch(db,item);
 const inline=el.classList.contains('inlineEdit'),scroll=$('tree').scrollTop;el.dateRefreshing=true;el.dateScheduled=true;
 // Reuse all normal rendering and date-chip handlers, then restore the live title control.
 if(editorIsOpen())edit(item.id);else renderTree();renderCalendar();
 if(inline){let title=$('tree').querySelector(`.row[data-id="${item.id}"] .title`);if(!title){revealOutlineItem(item.id);title=$('tree').querySelector(`.row[data-id="${item.id}"] .title`)}if(title)title.replaceWith(el)}
 $('tree').scrollTop=scroll;el.dateRefreshing=false;el.focus({preventScroll:true});el.setSelectionRange(caret,caret);resizeDocumentTitle();rememberEditorLocation();
}
function bindDateAutocomplete(el){
 if(el!==$("richEditor")&&!el.dataset.captureText)bindTitlePreview(el);
 el.addEventListener('input',()=>{updateDateSuggestions(el);if(el!==$("richEditor"))titleMarkTrigger(el)});el.addEventListener('click',()=>updateDateSuggestions(el));
 el.addEventListener('keydown',e=>{if(e.isComposing)return;
 if(el.classList.contains('inlineEdit')&&el.dateScheduled&&(e.ctrlKey||e.metaKey)&&!e.altKey&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();e.stopImmediatePropagation();if(e.key.toLowerCase()==='y'||e.shiftKey)redo();else undo();return}
 if(dateCompletion?.el!==el)return;
 if(dateCompletion.calendar&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&!e.altKey&&!e.ctrlKey&&!e.metaKey){e.preventDefault();e.stopImmediatePropagation();moveTitleCalendar({ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key]);return}

 if(['Enter','Escape','ArrowDown','ArrowUp'].includes(e.key)&&!e.altKey&&!e.ctrlKey&&!e.metaKey){e.preventDefault();e.stopImmediatePropagation();if(e.key==='Escape')closeDateSuggestions();else if(e.key==='Enter'){if(!e.repeat)acceptDateSuggestion()}else{dateChoice=(dateChoice+(e.key==='ArrowDown'?1:-1)+dateCompletion.dates.length)%dateCompletion.dates.length;paintDateChoice()}}
 else if(['ArrowLeft','ArrowRight','Home','End','Tab'].includes(e.key))closeDateSuggestions();},true);
 el.addEventListener('blur',closeDateSuggestions);
}
// Enter, as if pressed, in a title or create field after a pick from its list; in a form (the Planner's Create
// dialog) a sent key does not submit, so the form is submitted when nothing took the key.
function sendTitleEnter(el){if(caretPopover||!el?.isConnected)return;const enter=new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,cancelable:true});el.dispatchEvent(enter);if(!enter.defaultPrevented&&el.form)el.form.requestSubmit()}
function restoreTitleControl(el,id,position,value){
 if(!el.isConnected&&el.classList.contains('inlineEdit')){startInlineEdit(id,{resume:true}); // the pick was its own Undo step
 el=$('tree').querySelector('.inlineEdit')}
 // The title as it was being typed, with its trailing space, so the next word isn't joined on.
 if(el&&value!=null&&el.value!==value&&el.value.trim()===value.trim())el.value=value;
 if(el){el.dateRefreshing=false;el.focus({preventScroll:true});el.setSelectionRange(position,position)}return el;
}
// Title marks with a list at the cursor: ^ chooses the item's parent, < what it comes after and > what it comes
// before ([[ stays the link trigger in the body). A mark opens its list at the start or after a space. In Quick
// Open a ">" as the very first character lists commands instead.
function titleParentTrigger(el){titleMarkTrigger(el)}
function titleMarkTrigger(el){
 const end=el.selectionStart;if(end!==el.selectionEnd||caretPopover||editorComposing)return;
 const mark=el.value[end-1],before=el.value[end-2];
 if(!['^','<','>'].includes(mark)||(before!==undefined&&!/\s/.test(before)))return;
 const capture=!!el.dataset.captureText,id=capture?null:(el.dataset.itemId||selected),item=id?itemById(db,id):null;
 if(capture&&mark==='>'&&!el.value.slice(0,end-1).trim())return;
 if(!capture&&!item)return;
 if(mark!=='^'&&item&&item.type!=='Todo')return;
 closeDateSuggestions();
 if(mark==='^'){openCaretPopover('titleParent',null,end-1,1,{input:el,trigger:'^',capture,itemId:id,title:capture?'Create under…':'Move under…'});return}
 openCaretPopover('titleOrder',null,end-1,1,{input:el,trigger:mark,capture,itemId:id,after:mark==='<',title:mark==='<'?'What comes before this':'What comes after this'});
}
// Quick Open's create text: the pickers only rewrite the typed marks; the item is made when it's created.
function acceptCaptureDate(token,index){
 const el=token.el,mark=token.due?'!':'@',date=token.dates[index].split('-').reverse().join('/');closeDateSuggestions();
 el.setRangeText(mark+date+' ',token.start,token.end,'end');el.focus();el.dispatchEvent(new Event('input',{bubbles:true}));
}
function chooseCaptureParent(p,choice){
 const el=p.input;if(!el.isConnected||!choice.item&&!choice.create)return;
 const title=String(choice.item?choice.item.title:choice.title||'').replace(/\s+/g,' ').trim();if(!title)return;
 el.setRangeText('^'+title+' ',p.start,el.selectionStart,'end');rememberCapturePick(el,choice.item?{id:choice.item.id,title}:{create:choice.create,title});
 el.focus();el.dispatchEvent(new Event('input',{bubbles:true}));
}
function chooseCaptureOrder(p,choice){
 const el=p.input;if(!el.isConnected)return;
 const title=String(choice.item?choice.item.title:choice.title||'').replace(/\s+/g,' ').trim();if(!title)return;
 el.setRangeText(p.trigger+title+' ',p.start,el.selectionStart,'end');
 rememberCapturePick(el,choice.item?{id:choice.item.id,title}:{create:choice.create,title});
 el.focus();el.dispatchEvent(new Event('input',{bubbles:true}));
}
// Chosen from the < or > list while a title is typed: link at once (one Undo step, a new item made first when
// a Create row was chosen) and take the mark and its search text out of the title.
function chooseTitleOrder(p,choice){
 const el=p.input,id=p.itemId,item=itemById(db,id);if(!item||!el.isConnected)return;
 const caret=el.selectionStart,title=el.value.slice(0,p.start)+el.value.slice(caret);
 el.dateRefreshing=true;checkpoint();resetEditorHistoryGroup();
 const other=choice.item||makeOrderItem(choice.title,choice.create,item.parentId);
 const ok=p.after?orderLinkRaw(other.id,id):orderLinkRaw(id,other.id);
 item.title=title.replace(/\s{2,}/g,' ').trim()||item.title;el.value=title;touch(db,item); // the field keeps its spaces while typing; the saved title doesn't, so saving it after needs no second Undo step
 
 if(ok)noteTitleMarkChange(el,(p.after?'after ':'before ')+(choice.item?'':'new '+typeLabel(choice.create||'Todo')+' ')+'“'+(other.title||'(untitled)')+'”');
 revealOutlineItem(id);if(editorIsOpen())edit(id);renderCalendar();
 queueMicrotask(()=>{const live=restoreTitleControl(el,id,p.start,title);if(live)updateTitlePreview(live);if(live&&p.enterAfter)sendTitleEnter(live)});
}
// Chosen from the ^ list: move the item, and take "^" and the search text out of its title.
function chooseTitleParent(p,choice){
 const el=p.input,id=p.itemId,item=itemById(db,id);if(!item||!el.isConnected)return;
 const caret=el.selectionStart,value=el.value,title=value.slice(0,p.start)+value.slice(caret);
 el.dateRefreshing=true;checkpoint();resetEditorHistoryGroup();
 let target=choice.item;
 if(choice.create){try{target=createItem(db,choice.create);placeNewItemFirst(db,target);target.title=choice.title||choice.label.replace(/^Create (Note|Task): “|”$/g,'');touch(db,target)}catch(error){toast(error.message);el.dateRefreshing=false;return}}
 try{const codes=codeMapBefore(activeItems(db).map(i=>i.id));moveItem(db,id,target.id);rememberChangedCodes(codes)}catch(error){toast(error.message);el.dateRefreshing=false;return}
 item.title=title.replace(/\s{2,}/g,' ').trim()||item.title;el.value=title;touch(db,item); // the field keeps its spaces while typing; the saved title doesn't, so saving it after needs no second Undo step
 noteTitleMarkChange(el,'under '+(target.title||'(untitled)'));revealOutlineItem(id);if(editorIsOpen())edit(id);renderCalendar();
 queueMicrotask(()=>{const live=restoreTitleControl(el,id,p.start,title);if(live)updateTitlePreview(live);if(live&&p.enterAfter)sendTitleEnter(live)});
}
