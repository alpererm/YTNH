"use strict";
// The preview line: how a Todo will look once it is made, shown while its title is typed. The same shape as
// Quick Open's Create row (status box, the title without its marks, then what the marks do) under a title in the
// Outline or editor, under an inline Todo while its braces are open, in the Daily Planner's Create dialog and
// under a new card on the board. It follows every key and goes once the item is made.
function markPreviewHTML({marker='',title='',summary=[],warn=[],label='',key=''}){
 const parts=[...warn.map(w=>`<span class="mpWarn">${esc(w)}</span>`),...summary.map(x=>esc(x))].join(' · ');
 return `${label?`<span class="mpLabel">${esc(label)}</span>`:''}<span class="mpMarker" aria-hidden="true">${marker}</span><span class="mpMain"><span class="mpTitle">${esc(title||'(untitled)')}</span>${parts?`<span class="mpSub">${parts}</span>`:''}</span>${key?`<kbd class="mpKey">${esc(key)}</kbd>`:''}`;
}
function makeMarkPreview(){const el=document.createElement('div');el.className='markPreview';el.setAttribute('role','status');el.setAttribute('aria-live','polite');return el}
// A stand-in item for the status box of something not made yet.
function previewMarker(type='Todo',status='Todo',kind=''){
 const fake={id:'',type,status,title:''};if(kind==='Milestone')fake.milestone={targetWeek:isoWeekKey(today())};if(kind==='Target'){const m=today().slice(0,7);fake.target={startMonth:m,endMonth:m}}
 return itemMarker(fake,{passive:true});
}
// The plan's preview for a typed title (Quick Open, Planner, board): parse it and say what it will do.
function planPreview(text,type='Todo',chosen=null,{label='',key='',status='Todo',extra=[]}={}){
 const plan=parseCaptureTitle(text,type,chosen);plan.status=status;
 const summary=[...captureSummary(plan),...extra];
 const title=plan.tags.length?plan.title.replace(/(^|\s)#[\p{L}\p{N}_][\p{L}\p{N}_/-]*/gu,'').replace(/\s+/g,' ').trim():plan.title;
 return {plan,html:markPreviewHTML({marker:previewMarker(type,status),title,summary,warn:plan.warn,label:label||'New '+type,key})};
}

// ---- Titles typed in the Outline or the editor ----
// There the marks act as soon as an entry is picked from their list, so the preview shows the item as it now is:
// for a new row everything it has; for an existing title only what this edit changed.
const titleMarkChanges=new Map();
function titlePreviewOwner(el){return el?.dataset.itemId||selected}
function noteTitleMarkChange(el,text){const id=titlePreviewOwner(el);if(!id)return;const list=titleMarkChanges.get(id)||[];list.push(text);titleMarkChanges.set(id,list)}
// One floating preview for titles: it sits under the field, outside the row, so the field keeps its width.
const titlePreview=makeMarkPreview();titlePreview.classList.add('titlePreview','hidden');queueMicrotask(()=>document.body.append(titlePreview));
let titlePreviewField=null;
function titlePreviewOf(el){return titlePreviewField===el&&!titlePreview.classList.contains('hidden')?titlePreview:null}
function clearTitlePreview(el){if(!el||titlePreviewField===el){titlePreview.classList.add('hidden');titlePreviewField=null}}
// Marks left in the text (the list was closed with Esc) stay part of the title: say so before Enter.
function unchosenTitleMarks(el){
 const out=[],open=caretPopover?.input===el?caretPopover.start:-1;
 for(const m of String(el.value).matchAll(/(^|\s)([\^<>])(\S[^\^<>@!#]*)/g)){const at=m.index+m[1].length;if(at===open)continue;out.push(m[2]+m[3].trim()+': not chosen, stays in the title')}
 return out;
}
function updateTitlePreview(el){
 if(!el?.isConnected||el.dataset.captureText||el===$('richEditor'))return;
 const id=titlePreviewOwner(el),item=itemById(db,id);if(!item){clearTitlePreview(el);return}
 const fresh=outlineCreation?.id===id&&el.classList.contains('inlineEdit'),changes=titleMarkChanges.get(id)||[];
 const tags=inlineTags({title:el.value,content:''}),warn=item.type==='Todo'||!/(^|\s)[<>]/.test(el.value)?unchosenTitleMarks(el):[];
 if(!changes.length&&!warn.length&&!(fresh&&tags.length)){clearTitlePreview(el);return}
 let summary;
 if(fresh){
   const parent=itemById(db,item.parentId),name=x=>x.title||'(untitled)';
   summary=[...(item.type==='Todo'&&item.status!=='Todo'?[item.status]:[]),...(parent?['under '+name(parent)]:[]),
     ...orderAfterItems(item).map(x=>'after '+name(x)),...orderBeforeItems(item).map(x=>'before '+name(x)),
     ...(item.scheduledDates||[]).map(d=>'on '+displayDay(d)),...(item.dueDate?['due '+displayDay(item.dueDate)]:[]),...(tags.length?[tags.map(t=>'#'+t).join(' ')]:[])];
 }else summary=[...changes,...(tags.length?[tags.map(t=>'#'+t).join(' ')]:[])];
 const title=String(el.value).replace(/(^|\s)#[\p{L}\p{N}_][\p{L}\p{N}_/-]*/gu,'').replace(/\s+/g,' ').trim();
 const pv=titlePreview;titlePreviewField=el;
 pv.innerHTML=markPreviewHTML({marker:itemMarker(item,{passive:true}),title,summary,warn,label:fresh?'New '+(item.type==='Todo'?orderKindOf(item):'Note'):'Changes',key:'↵'});
 // Hidden while a list at the cursor is open for this field; it comes back when the list closes.
 if(caretPopover?.input===el){pv.classList.add('hidden');return}
 pv.classList.remove('hidden');const r=el.getBoundingClientRect(),h=pv.offsetHeight;
 Object.assign(pv.style,{left:Math.max(8,Math.min(r.left,innerWidth-pv.offsetWidth-8))+'px',top:(r.bottom+4+h<innerHeight?r.bottom+4:Math.max(8,r.top-h-4))+'px'});
}
function bindTitlePreview(el){
 if(el.dataset.titlePreview)return;el.dataset.titlePreview='1';
 el.addEventListener('input',()=>updateTitlePreview(el));
 el.addEventListener('blur',()=>{if(el.dateRefreshing)return;titleMarkChanges.delete(titlePreviewOwner(el));clearTitlePreview(el)});
}

// ---- A card title typed on the board ----
// The marks act when the title is saved (boards-bridge.js); until then the preview floats under the card.
const boardCardPreview=makeMarkPreview();boardCardPreview.classList.add('boardCardPreview','hidden');
queueMicrotask(()=>document.body.append(boardCardPreview));
function boardTitleEditor(target){return target?.closest?.('.bx-root .card .title[contenteditable="true"]')||null}
function updateBoardCardPreview(title){
 const text=title?.innerText||'';
 if(!title||!/(^|\s)[\^<>@!#]\S/.test(text)){boardCardPreview.classList.add('hidden');return}
 const card=title.closest('.card'),item=itemById(db,card?.dataset.id),type=item?.type||'Todo';
 boardCardPreview.innerHTML=planPreview(text.replace(/\s+/g,' '),type,null,{label:item?'Card':'New card',key:'↵',status:item?.status||'Todo'}).html;
 const r=card.getBoundingClientRect();boardCardPreview.classList.remove('hidden');
 const h=boardCardPreview.offsetHeight;
 Object.assign(boardCardPreview.style,{left:Math.max(8,Math.min(r.left,innerWidth-boardCardPreview.offsetWidth-8))+'px',top:(r.bottom+6+h<innerHeight?r.bottom+6:Math.max(8,r.top-h-6))+'px'});
}
document.addEventListener('input',e=>{const t=boardTitleEditor(e.target);if(t)updateBoardCardPreview(t)},true);
document.addEventListener('focusout',e=>{if(boardTitleEditor(e.target))boardCardPreview.classList.add('hidden')},true);
// A row closed with Escape or Enter removes its field without a blur event, so the preview also checks itself:
// it goes when its field leaves the page or focus moves elsewhere.
function dropStaleTitlePreview(){if(titlePreviewField&&(!titlePreviewField.isConnected||document.activeElement!==titlePreviewField&&!caretPopover))clearTitlePreview()}
for(const type of ['focusin','keyup','pointerdown'])document.addEventListener(type,()=>queueMicrotask(dropStaleTitlePreview),true);
