// Board view (the Boards app inside YTNH): the children of an item as cards on a grid of two fields.
// Opened with the Board button next to Calendar and Targets (Board's own icon). The cards are YTNH's own
// items: an adapter turns them into a Board document, Board's pure code (board/board-model.js, -query,
// -notes, -layout) places them, and this file draws the result. Plan: docs/hyperplan/ytnh-board-integration-mockups.html.
//
// Clicking a card selects its item, double-clicking opens it in the editor, right-click is the item menu, and the
// chip on a card with items inside opens that card's board. Dragging a card to another box changes its fields
// (one undo step); double-clicking a box adds a card there; Ctrl/Cmd+Enter or Space marks a Todo done.
// Dragging a card's edge stretches it over more weeks (Scheduled: a date in each), months, tags or a date
// field's range. The round handle on its right draws an arrow to another card: "this comes before that",
// kept on the item (item.precedes). A card dropped inside its own box keeps that spot (the view remembers it).
//
// Kept in the library (saved like everything else, one Undo step per change):
//   db.boardFields  = [{id, name, type: list|several|text|number|date|checkbox, values: [..]}]  the fields of every board
//   item.boardValues = {fieldId: value}                                                            an item's values
//   item.boardViews (db.boardTopViews for the top level) = {active, list: [{id, name, x, y, show: [fieldId]}]}

const BOARD_STATUSES=['Todo','Waiting for','On hold','Done','Cancelled'];
// Board's status colours (board/board-todo.js), so cards look as they do in the Boards app.
const BOARD_STATUS_COLORS={Todo:'#9fd0f2','Waiting for':'#ffe27a','On hold':'#f2b48e',Done:'#a8e0a1',Cancelled:'#d3d7de'};
// YTNH's own fields a board can be laid out by. Dates are grouped by day, week or month.
const BOARD_BUILTIN_AXES=[
 ['status','Status'],['scheduled-day','Scheduled · day'],['scheduled-week','Scheduled · week'],['scheduled-month','Scheduled · month'],
 ['due-day','Due · day'],['due-week','Due · week'],['due-month','Due · month'],['tags','Tags'],['type','Note or Todo']
];
const BOARD_BUILTIN_PROP={status:'todo-status','scheduled-day':'todo-scheduled','due-day':'todo-due','scheduled-week':'todo-scheduled','scheduled-month':'todo-scheduled','due-week':'todo-due','due-month':'todo-due',tags:'tags',type:'kind',none:null};
const BOARD_FIELD_TYPES=[['list','One from a list'],['several','Several from a list'],['text','Text'],['number','Number'],['date','Date'],['checkbox','Checkbox']];
const BOARD_DEFAULT_VIEW={id:'v1',name:'Status × Week',x:'status',y:'scheduled-week',show:[]};

// The board on show: an item id, or '' for the top level. It stays while the selection is one of its cards;
// an item with nothing inside shows the board it sits on.
let boardViewId=null;
let boardLastLayout=null,boardLastDoc=null;
const BOARD_ROOM='\u0000room'; // the hidden card that keeps rows free to drop into
const BOARD_SEP='\u0001';
const BOARD_COPY='\u0002'; // "<item id>\u0002<n>": a further card of an item (its Scheduled dates after a gap)
const boardItemIdOf=cardId=>String(cardId).split(BOARD_COPY)[0];
// Sorted dates grouped into runs of back-to-back bins.
function boardDateRuns(dates,bin){
 const Q=BoardQuery,runs=[];let prev=null;
 for(const d of [...new Set(dates.filter(validDate))].sort()){const k=Q.binKey(bin,d);if(prev!==null&&(k===prev||boardBinsBetween(bin,prev,k)===1))runs[runs.length-1].push(d);else runs.push([d]);prev=k}
 return runs;
}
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

// ---- Saved views, per board ----
function boardViewsStore(id=boardViewId){
 const owner=id?itemById(db,id):db,key=id?'boardViews':'boardTopViews';
 const raw=owner?.[key],list=Array.isArray(raw?.list)?raw.list.filter(v=>v&&typeof v.id==='string'):[];
 const data=list.length?{active:list.some(v=>v.id===raw.active)?raw.active:list[0].id,list}:{active:BOARD_DEFAULT_VIEW.id,list:[{...BOARD_DEFAULT_VIEW}]};
 return {owner,key,data};
}
function boardAxisOk(k){return k==='none'||boardAxisList().some(([id])=>id===k)}
function boardActiveView(){
 const {data}=boardViewsStore(),v=data.list.find(x=>x.id===data.active);
 return {...v,x:boardAxisOk(v.x)?v.x:BOARD_DEFAULT_VIEW.x,y:boardAxisOk(v.y)?v.y:BOARD_DEFAULT_VIEW.y,show:(Array.isArray(v.show)?v.show:[]).filter(id=>boardField(id)),arrows:v.arrows!==false,positions:v.positions&&typeof v.positions==='object'?v.positions:{}};
}
// One change to the views of the open board (one Undo step); the item's modified date is left alone.
function changeBoardViews(fn){
 const {owner,key,data}=boardViewsStore();if(!owner)return;
 const next=JSON.parse(JSON.stringify(data));
 if(fn(next)===false)return;
 checkpoint();owner[key]=next;db.updatedAt=now();markDirty();renderCalendarContents();
}
function changeActiveView(fn){changeBoardViews(d=>{const v=d.list.find(x=>x.id===d.active);return fn(v,d)})}
function boardAxes(){const v=boardActiveView();return {x:v.x,y:v.y}}
// Where a card sits in its box: {c, r} per card piece, kept per pair of axes (Board's own position keys).
function boardPositionKey(v){return (boardAxisProp(v.x)||'-')+'|'+(boardAxisProp(v.y)||'-')}
function boardPlace(v,piece,pos){
 const pk=boardPositionKey(v),all=v.positions||={},map=all[pk]||={};
 if(pos)map[piece]={c:Math.max(0,pos.c|0),r:Math.max(0,pos.r|0)};else delete map[piece];
 if(!Object.keys(map).length)delete all[pk];
 if(!Object.keys(all).length)delete v.positions;
}
// The open board's views changed as part of a larger change (the caller made the Undo step).
function boardViewsQuietly(fn){
 const {owner,key,data}=boardViewsStore();if(!owner)return;
 const next=JSON.parse(JSON.stringify(data));fn(next.list.find(x=>x.id===next.active),next);owner[key]=next;
}

// ---- Arrows: "comes before" links between items, kept on the earlier item (item.precedes = [ids]) ----
// The same link will later order Todos (one finishes before the next starts).
function boardArrowsAmong(ids){
 const on=new Set(ids),out=[];
 for(const id of ids)for(const to of itemById(db,id)?.precedes||[])if(on.has(to)&&to!==id)out.push({id:id+BOARD_SEP+to,from:id,to,type:'next'});
 return out;
}
function boardArrowChange(from,to,fn){
 const a=itemById(db,from),b=itemById(db,to);if(!a||!b||from===to)return false;
 if(editorIsOpen())syncModelFromRich();
 checkpoint();fn(a,b);
 for(const x of [a,b]){
   if(Array.isArray(x.precedes)&&!x.precedes.length)delete x.precedes;
   // An arrow's text lives on the earlier item, by the later one's id; it goes when the arrow goes.
   if(x.arrowLabels){for(const k of Object.keys(x.arrowLabels))if(!(x.precedes||[]).includes(k)||!x.arrowLabels[k])delete x.arrowLabels[k];if(!Object.keys(x.arrowLabels).length)delete x.arrowLabels}
 }
 touch(db,a);orderInvalidate();render();return true;
}
// A new arrow replaces one the other way round (two cards can't each come first).
function addBoardArrow(from,to){
 if((itemById(db,from)?.precedes||[]).includes(to))return false;
 if(!(itemById(db,to)?.precedes||[]).includes(from)&&orderMakesLoop(from,to)){toast('That would make a loop: “'+(itemById(db,to)?.title||'(untitled)')+'” already comes before “'+(itemById(db,from)?.title||'(untitled)')+'”.');return false}
 return boardArrowChange(from,to,(a,b)=>{a.precedes=[...(a.precedes||[]),to];b.precedes=(b.precedes||[]).filter(x=>x!==from)});
}
function removeBoardArrow(from,to){return boardArrowChange(from,to,a=>{a.precedes=(a.precedes||[]).filter(x=>x!==to)})}
function reverseBoardArrow(from,to){const t=boardArrowLabel(from,to);return boardArrowChange(from,to,(a,b)=>{a.precedes=(a.precedes||[]).filter(x=>x!==to);b.precedes=[...new Set([...(b.precedes||[]),from])];if(t)b.arrowLabels={...(b.arrowLabels||{}),[from]:t}})}
function boardArrowLabel(from,to){const t=itemById(db,from)?.arrowLabels?.[to];return typeof t==='string'?t:''}
function setBoardArrowLabel(from,to,text){
 const t=String(text||'').replace(/\s+/g,' ').trim().slice(0,200);if(t===boardArrowLabel(from,to))return false;
 return boardArrowChange(from,to,a=>{const m={...(a.arrowLabels||{})};if(t)m[to]=t;else delete m[to];a.arrowLabels=m});
}
function editBoardArrowLabel(from,to){
 boardAskName(boardArrowLabel(from,to)?'Arrow text':'Add text to the arrow','Save',boardArrowLabel(from,to),t=>setBoardArrowLabel(from,to,t),{allowEmpty:true});
}
// Moves one end of an arrow to another card (its text goes with it); one Undo step.
function moveBoardArrowEnd(from,to,end,card){
 const nf=end==='from'?card:from,nt=end==='to'?card:to;
 if(nf===nt||(nf===from&&nt===to))return false;
 if((itemById(db,nf)?.precedes||[]).includes(nt)){toast('That arrow is already there.');return false}
 const t=boardArrowLabel(from,to),a=itemById(db,from);
 // A loop is checked without the arrow being moved.
 const was=a.precedes;a.precedes=(was||[]).filter(x=>x!==to);const loop=orderMakesLoop(nf,nt);a.precedes=was;orderInvalidate();
 if(loop){toast('That would make a loop.');return false}
 if(editorIsOpen())syncModelFromRich();
 checkpoint();
 a.precedes=(a.precedes||[]).filter(x=>x!==to);if(a.arrowLabels)delete a.arrowLabels[to];
 const f=itemById(db,nf),g=itemById(db,nt);f.precedes=[...(f.precedes||[]),nt];g.precedes=(g.precedes||[]).filter(x=>x!==nf);
 if(t)f.arrowLabels={...(f.arrowLabels||{}),[nt]:t};
 for(const x of [a,f,g]){if(Array.isArray(x.precedes)&&!x.precedes.length)delete x.precedes;if(x.arrowLabels&&!Object.keys(x.arrowLabels).length)delete x.arrowLabels;touch(db,x)}
 boardSelectedArrow=nf+BOARD_SEP+nt;orderInvalidate();render();return true;
}
let boardSelectedArrow=null;

// ---- Stretching: which axes a card can be stretched along ----
// Scheduled (a date in each week or month it covers), the library's date fields (a range) and Tags (each tag
// it covers). Status, Due and single values can't cover more than one box.
function boardStretchable(axis){
 if(/^scheduled-/.test(axis)||axis==='tags')return true;
 return boardAxisField(axis)?.type==='date'; // several values show a copy in each box, as in Board
}
function setBoardAxes(next){changeActiveView(v=>{Object.assign(v,next)})}

// The axes: YTNH's fields, then the library's own fields ("f:id", dates "f:id:week" or "f:id:month").
function boardAxisList(){
 const out=[...BOARD_BUILTIN_AXES];
 for(const f of boardFields()){
   if(f.type==='date')out.push(['f:'+f.id+':day',f.name+' · day'],['f:'+f.id+':week',f.name+' · week'],['f:'+f.id+':month',f.name+' · month']);
   else out.push(['f:'+f.id,f.name]);
 }
 return out;
}
const boardAxisField=axis=>/^f:/.test(axis||'')?boardField(axis.split(':')[1]):null;
const boardAxisProp=axis=>axis==='none'?null:boardAxisField(axis)?'f_'+boardAxisField(axis).id:BOARD_BUILTIN_PROP[axis]??null;
const boardBin=axis=>/month$/.test(axis)?'month':/day$/.test(axis)?'day':'week';
const boardIsDateAxis=axis=>/^(scheduled|due)-/.test(axis)||boardAxisField(axis)?.type==='date';

// ---- Which board ----
// The items shown as cards: the children, with the items under a heading in place of the heading.
function boardItemsFor(id){
 const out=[];
 for(const x of childrenOf(db,id||null)){if(x.heading)out.push(...childrenOf(db,x.id).filter(c=>!c.heading));else out.push(x)}
 return out;
}
function boardOnItsCards(id){return !!id&&boardItemsFor(boardViewId).some(x=>x.id===id)}
// The board an item opens: its own when it has items inside, else the one it sits on (with it as a card).
function boardHomeOf(id){
 if(!id||childrenOf(db,id).length)return id||'';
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

// ---- YTNH items → a Board document ----
// Board's own Todo field ids, so the cards are Board's Todo cards; the library's fields follow as "f_<id>".
function boardDocFor(items,axes,show=[],positions={}){
 const M=BoardModel,Q=BoardQuery,P=(n,t,e)=>M.createProperty(n,t,e);
 const schedAxis=[axes.x,axes.y].find(k=>/^scheduled-/.test(k)),dueAxis=[axes.x,axes.y].find(k=>/^due-/.test(k));
 const tagSet=new Set();for(const it of items)for(const t of ownTags(it))tagSet.add(t);
 const fields=boardFields();
 const props=[
  P('Title','text',{id:'title'}),
  {...P('Status','text',{id:'todo-status',values:BOARD_STATUSES,colors:BOARD_STATUS_COLORS}),builtin:'status'},
  {...P('Scheduled','date',{id:'todo-scheduled',bin:schedAxis?boardBin(schedAxis):'week'}),builtin:'scheduled'},
  {...P('Due','date',{id:'todo-due',bin:dueAxis?boardBin(dueAxis):'week',deadline:{done:'todo-status',value:'Done'}}),builtin:'due'},
  P('Tags','tags',{id:'tags',values:[...tagSet].sort((a,b)=>a.localeCompare(b))}),
  P('Type','text',{id:'kind',values:['Note','Todo']})
 ];
 for(const f of fields){
   const axis=[axes.x,axes.y].find(a=>boardAxisField(a)?.id===f.id);
   const type=f.type==='list'||f.type==='several'||f.type==='text'?'text':f.type;
   props.push(P(f.name,type,{id:'f_'+f.id,values:f.type==='list'||f.type==='several'?f.values||[]:[],multi:f.type==='several',bin:f.type==='date'&&axis?boardBin(axis):'day'}));
 }
 const doc={version:M.VERSION,cards:[],views:[],activeView:null,connectionTypes:[],connections:[],bothEnds:true,properties:props};
 for(const it of items){
   const todo=it.type==='Todo',values={
     title:it.title||'Untitled','todo-status':todo?it.status||'Todo':'','todo-scheduled':'',
     'todo-due':canHaveDueDate(it)&&validDate(it.dueDate)?it.dueDate:'',tags:ownTags(it),kind:it.type};
   for(const f of fields){const v=boardValue(it,f.id);if(v!==undefined)values['f_'+f.id]=v}
   // Scheduled dates in back-to-back weeks (or months) are one card stretched over them; a gap starts another
   // card ("<id>\u0002<n>"). Board itself would show a copy in each box and never stretch them.
   const runs=boardDateRuns(it.scheduledDates||[],schedAxis?boardBin(schedAxis):'week');
   (runs.length?runs:[null]).forEach((run,n)=>doc.cards.push({id:n?it.id+BOARD_COPY+n:it.id,...(todo?{kind:'todo'}:{}),values:{...values,'todo-scheduled':run?run.length>1?{from:run[0],to:run[run.length-1]}:run[0]:''}}));
 }
 // Room to drop: a date axis runs to the current week (or month) and one past the last card. Hidden cards hold
 // those dates (Board makes the rows from every card but draws only the visible ones). They copy a value of the
 // cards for every other field, so they add no column of their own.
 const base={'todo-status':'Todo',kind:'Todo',tags:tagSet.size?[[...tagSet][0]]:[]};
 for(const f of fields){const pid='f_'+f.id,have=doc.cards.find(c=>c.values[pid]!==undefined);base[pid]=have?have.values[pid]:(f.type==='list'||f.type==='several')&&f.values?.length?(f.type==='several'?[f.values[0]]:f.values[0]):f.type==='checkbox'?false:undefined}
 const rooms=[];
 for(const axis of [axes.x,axes.y]){
   if(!boardIsDateAxis(axis))continue;
   const b=boardBin(axis),pid=boardAxisProp(axis),now=Q.binKey(b,today());
   const keys=doc.cards.flatMap(c=>{const v=c.values[pid];return v&&typeof v==='object'?[v.from,v.to]:validDate(v)?[v]:[]}).map(d=>Q.binKey(b,d)).sort();
   const first=keys[0]||now,last=keys[keys.length-1]||now;
   const end=Q.shiftDate(b,Q.binStart(b,last>now?last:now),1);
   // The current week is added at the start too when it is close (an old card shouldn't add months of rows).
   const start=now<first&&boardBinsBetween(b,now,first)<=8?Q.binStart(b,now):Q.binStart(b,first);
   if(b==='day'){
     // Days have no timeline of their own on a board: every day in between gets a room card (up to a year),
     // weekends only when they are shown in YTNH (or a card is on one).
     let last=end;while(weekendsHidden()&&isWeekendDateString(last))last=Q.shiftDate('day',last,1); // room past the last card on a shown day
     for(let d=start,n=0;d<=last&&n<370;d=Q.shiftDate('day',d,1),n++)if(!weekendsHidden()||!isWeekendDateString(d)||keys.includes(d))rooms.push({pid,d});
   }else for(const d of [start,end])rooms.push({pid,d});
 }
 rooms.forEach((r,i)=>{
   const values={title:'',...base,'todo-scheduled':'','todo-due':''};
   // The other date axis gets a date already on the board, so a room card adds rows on its own axis only.
   for(const o of rooms)if(o.pid!==r.pid)values[o.pid]=rooms.find(x=>x.pid===o.pid).d;
   values[r.pid]=r.d;
   doc.cards.push({id:BOARD_ROOM+i,kind:'todo',values});
 });
 const view=M.createView(doc,'Board');
 view.x=boardAxisProp(axes.x);view.y=boardAxisProp(axes.y);view.color='todo-status';view.inBox='manual';view.labels=show.map(id=>'f_'+id); // a line on the card for each field shown
 view.positions=JSON.parse(JSON.stringify(positions));
 view.hiddenCards=rooms.map((r,i)=>BOARD_ROOM+i);
 doc.views=[view];doc.activeView=view.id;
 return M.validate(doc);
}

// ---- Drawing ----
// The desktop app's security policy drops style="" written into HTML (Tauri adds a style nonce, which turns
// off 'unsafe-inline'), while styles set from script still apply: the board writes its positions as
// data-bv-style and copies them into each element's style here.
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
function boardApplyStyles(root){for(const e of root.querySelectorAll('[data-bv-style]')){e.style.cssText=e.dataset.bvStyle;e.removeAttribute('data-bv-style')}}
function boardCardHtml(item,r,piece,selectedId,show,stretch){
 const todo=item.type==='Todo',state=todo?item.status||'Todo':'',done=state==='Done'||state==='Cancelled';
 const meta=[];
 // The dates this card stands for (one run of back-to-back weeks); the item's other dates are other cards.
 const dates=(item.scheduledDates||[]).filter(validDate),run=boardLastDoc?.cards.find(c=>c.id===r.card)?.values['todo-scheduled'];
 const mine=run&&typeof run==='object'?`${displayDay(run.from)} → ${displayDay(run.to)}`:run?displayDay(run):'',more=dates.length-(run&&typeof run==='object'?dates.filter(d=>d>=run.from&&d<=run.to).length:run?1:0);
 if(mine)meta.push(`<span>Sched ${boardEsc(mine)}${more>0?` <span class="bvMore">+${more}</span>`:''}</span>`);
 if(canHaveDueDate(item)&&validDate(item.dueDate)){const late=!done&&item.dueDate<today();meta.push(`<span class="bvDue${late?' late':''}">⚑ Due ${boardEsc(displayDay(item.dueDate))}</span>`)}
 for(const t of ownTags(item).slice(0,3))meta.push(`<span class="bvTag">#${boardEsc(t)}</span>`);
 const fieldLines=show.map(boardField).filter(Boolean).map(f=>{const text=boardValueText(f,boardValue(item,f.id));return text?`<div class="bvField"><span>${boardEsc(f.name)}</span> ${boardEsc(f.type==='checkbox'?'✓':text)}</div>`:''}).join('');
 const inside=childrenOf(db,item.id).length;
 const edges=[...(stretch.x?['l','r']:[]),...(stretch.y?['t','b']:[])].map(e=>`<span class="bvEdge ${e}" data-edge="${e}" title="Drag to stretch"></span>`).join('');
 const color=todo?BOARD_STATUS_COLORS[state]||BOARD_STATUS_COLORS.Todo:'var(--line)';
 return `<div class="bvCard${done?' done':''}" role="button" tabindex="-1" data-board-card="${boardEsc(item.id)}" data-piece="${boardEsc(piece)}" data-box="${boardEsc(r.box)}" data-selected="${item.id===selectedId}" data-bv-style="left:${r.x}px;top:${r.y}px;width:${r.w}px;min-height:${r.h}px;--bv-c:${color}">
  <div class="bvTitle">${itemMarker(item)}<span>${boardEsc(item.title||'Untitled')}</span></div>
  ${meta.length?`<div class="bvMeta">${meta.join('')}</div>`:''}${fieldLines}
  ${inside?`<button type="button" class="bvInside" data-board-open="${boardEsc(item.id)}" title="Open the board of “${boardEsc(item.title||'Untitled')}”">▸ ${inside} inside</button>`:''}${edges}<span class="bvLink" data-board-link title="Drag to another card: this comes before it"></span></div>`;
}

let boardShowOpen=false; // the "Show on cards" list stays open while its boxes are ticked
function renderBoardView(w){
 boardViewEvents();boardSyncToSelection();
 const item=boardViewItem(),items=boardItemsFor(item?item.id:null),view=boardActiveView(),axes={x:view.x,y:view.y},{data:views}=boardViewsStore();
 // Another board (or the Board view just opened): start at its top left corner.
 if(w.dataset.boardFor!==boardViewId||w.dataset.boardShown!=='1'){w.dataset.boardScrollReset='1';queueMicrotask(()=>{if(w.dataset.boardScrollReset){delete w.dataset.boardScrollReset;w.scrollTop=0;w.scrollLeft=0}})}
 w.dataset.boardFor=boardViewId;w.dataset.boardShown='1';
 // The path from the top level down to this board.
 const path=[];for(let p=item;p;p=p.parentId?itemById(db,p.parentId):null)path.unshift(p);
 const crumbs=[`<button type="button" class="bvCrumb" data-board-open="">Top</button>`,...path.map((p,i)=>i===path.length-1?`<b>${boardEsc(p.title||'Untitled')}</b>`:`<button type="button" class="bvCrumb" data-board-open="${boardEsc(p.id)}">${boardEsc(p.title||'Untitled')}</button>`)].join('<span class="bvSep">›</span>');
 const axisList=boardAxisList();
 const select=(which,label)=>`<label class="bvAxis">${label}<select data-board-axis="${which}">${[...axisList,['none','Nothing']].map(([id,name])=>`<option value="${boardEsc(id)}"${axes[which]===id?' selected':''}>${boardEsc(name)}</option>`).join('')}</select></label>`;
 const viewSelect=`<label class="bvAxis">View<select data-board-view>${views.list.map(v=>`<option value="${boardEsc(v.id)}"${v.id===views.active?' selected':''}>${boardEsc(v.name||'View')}</option>`).join('')}<option disabled>──────</option><option value="__new">New view…</option><option value="__rename">Rename view…</option>${views.list.length>1?'<option value="__delete">Delete view</option>':''}</select></label>`;
 const fields=boardFields();
 const show=`<details class="bvShow"${boardShowOpen?' open':''}><summary>Show${view.show.length?` (${view.show.length})`:''}</summary><div class="bvShowList"><label><input type="checkbox" data-board-arrows${view.arrows?' checked':''}> Arrows</label><hr>${fields.length?fields.map(f=>`<label><input type="checkbox" data-board-show="${boardEsc(f.id)}"${view.show.includes(f.id)?' checked':''}> ${boardEsc(f.name)}</label>`).join(''):'<p>No fields yet.</p>'}<button type="button" data-board-fields>Fields…</button></div></details>`;
 const hint=items.length?'':`<span class="bvHint">Nothing in it yet. Double-click a box to add a card.</span>`;
 const bar=`<div class="bvBar"><nav class="bvPath" aria-label="Board path">${crumbs}</nav>${hint}<span class="bvSpace"></span>${viewSelect}${select('x','Columns')}${select('y','Rows')}${show}<button type="button" class="bvFull" data-board-full aria-pressed="${boardFocus}" title="${boardFocus?'Leave Focus Mode':'Focus Mode: the board fills the window'} (${shortcutText(IS_MAC?'Ctrl+Mod+F':'F11')})" aria-label="Focus Mode">${sidebarIcons.focus}</button></div>`;
 const doc=boardDocFor(items,axes,view.show,view.positions),L=BoardLayout,Q=BoardQuery;
 const lay=L.compute(doc,doc.views[0]);boardLastLayout=lay;boardLastDoc=doc;
 const byId=new Map(items.map(x=>[x.id,x])),hd=lay.hdr,parts=[];
 const count=(prop,key,axis)=>lay.visible.filter(c=>(axis==='x'?Q.cardKeys(prop,c,lay.xKeys):Q.cardKeys(prop,c,lay.yKeys)).includes(key)).length;
 const head=(prop,key)=>{
   if(prop?.type==='checkbox')return key==='true'?prop.name:'Not '+prop.name;
   if(prop?.id==='todo-status'&&key===Q.EMPTY)return 'Notes';
   // A day reads as YTNH writes days elsewhere: "Thu 17 Dec" (with the year when it isn't this year).
   if(prop?.type==='date'&&validDate(key)){const d=new Date(key+'T12:00:00'),f=o=>d.toLocaleDateString('en-GB',o);return f({weekday:'short'})+' '+d.getDate()+' '+f({month:'short'})+(d.getFullYear()!==new Date().getFullYear()?' '+d.getFullYear():'')}
   if(prop?.type==='date')return Q.label(prop,key).replace(/^\(empty\)$/,'No date');
   if(key===Q.EMPTY)return '(none)';
   return prop?.id==='tags'?'#'+key:Q.label(prop,key);
 };
 if(lay.xp){
   if(hd.colAxisH)parts.push(`<div class="bvAxisName x" data-bv-style="left:${lay.left}px;top:0;width:${lay.width-lay.left}px;height:${hd.colAxisH}px">${boardEsc(lay.xp.name)}</div>`);
   for(const col of lay.cols){const dot=lay.xp.id==='todo-status'&&BOARD_STATUS_COLORS[col.key]?`<span class="bvDot" data-bv-style="--bv-c:${BOARD_STATUS_COLORS[col.key]}"></span>`:'';
     parts.push(`<div class="bvHead col${col.key===Q.todayKey(lay.xp)?' today':''}" data-bv-style="left:${col.x}px;top:${hd.colAxisH}px;width:${col.w}px;height:${hd.colHeadH}px">${dot}<span>${boardEsc(head(lay.xp,col.key))}</span><span class="bvCount">${count(lay.xp,col.key,'x')}</span></div>`)}
 }
 if(lay.yp){
   if(hd.rowAxisW)parts.push(`<div class="bvAxisName y" data-bv-style="left:0;top:${lay.top}px;width:${hd.rowAxisW}px;height:${lay.height-lay.top}px"><span>${boardEsc(lay.yp.name)}</span></div>`);
   for(const row of lay.rows)parts.push(`<div class="bvHead row${row.key===Q.todayKey(lay.yp)?' today':''}" data-bv-style="left:${hd.rowAxisW}px;top:${row.y}px;width:${hd.rowHeadW}px;height:${row.h}px"><span>${boardEsc(head(lay.yp,row.key))}</span><span class="bvCount">${count(lay.yp,row.key,'y')}</span></div>`);
 }
 for(const b of lay.boxes.values())parts.push(`<div class="bvBox" data-board-box="${boardEsc(b.key)}" title="Double-click to add a card here" data-bv-style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"></div>`);
 const stretch={x:!!lay.xp&&boardStretchable(axes.x),y:!!lay.yp&&boardStretchable(axes.y)};
 // Arrows run in the gaps between cards, under them, so a card's edges and handles stay easy to grab.
 if(view.arrows)parts.push(boardArrowsSvg(lay,boardArrowsAmong(items.map(i=>i.id))));
 for(const [piece,r] of lay.cards){const it=byId.get(boardItemIdOf(r.card));if(it)parts.push(boardCardHtml(it,r,piece,selected,view.show,stretch))}
 w.innerHTML=`${bar}<div class="bvCanvas" data-bv-style="width:${lay.width+24}px;height:${lay.height+24}px">${parts.join('')}</div>`;
 boardApplyStyles(w);renderBoardPanel();
}

// Arrows routed by Board's own router (around cards, along the gaps), over the cards.
// The point halfway along a route (where an arrow's text goes).
function boardPathMiddle(p){
 const len=[];let total=0;for(let i=1;i<p.length;i++){const l=Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y);len.push(l);total+=l}
 let left=total/2;for(let i=1;i<p.length;i++){if(left<=len[i-1]){const t=len[i-1]?left/len[i-1]:0;return {x:Math.round(p[i-1].x+(p[i].x-p[i-1].x)*t),y:Math.round(p[i-1].y+(p[i].y-p[i-1].y)*t)}}left-=len[i-1]}
 return p[0];
}
function boardArrowsSvg(lay,conns){
 if(!conns.length)return '';
 const R=BoardRouter,{routes}=R.route(lay,conns);
 const out=routes.map(rt=>{
   const key=rt.from+BOARD_SEP+rt.to,sel=key===boardSelectedArrow,d=R.pathD(rt.points);
   const lines=R.runs(rt).map((run,i,all)=>{const pd=R.pathD(rt.points.slice(run.from,run.to+1));return `<path class="bvArrowLine${run.crossing?' crossing':''}" d="${pd}"${i===all.length-1?' marker-end="url(#bvArrowHead)"':''}/>`}).join('');
   const a=itemById(db,rt.from),b=itemById(db,rt.to),text=boardArrowLabel(rt.from,rt.to);
   const p=rt.points,mid=boardPathMiddle(p),[s,e]=[p[0],p[p.length-1]];
   const label=text?`<text class="bvArrowText" x="${mid.x}" y="${mid.y}" text-anchor="middle" dominant-baseline="central">${boardEsc(text)}</text>`:'';
   const ends=`<circle class="bvArrowEnd" data-arrow-end="from" cx="${s.x}" cy="${s.y}" r="5"><title>Drag to another card</title></circle><circle class="bvArrowEnd" data-arrow-end="to" cx="${e.x}" cy="${e.y}" r="5"><title>Drag to another card</title></circle>`;
   return `<g class="bvArrow${sel?' selected':''}" data-arrow="${boardEsc(key)}" tabindex="-1" role="button" aria-label="${boardEsc((a?.title||'Untitled')+' comes before '+(b?.title||'Untitled')+(text?': '+text:''))}"><path class="bvArrowHit" d="${d}"/>${lines}${label}${ends}</g>`;
 }).join('');
 return `<svg class="bvArrows" width="${lay.width}" height="${lay.height}"><defs><marker id="bvArrowHead" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" markerUnits="strokeWidth" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z"/></marker></defs>${out}</svg>`;
}

// ---- Changing items from the board ----
// A box is "column key \u0001 row key". Moving a card from one box to another changes the fields behind the two
// axes: Status, Scheduled (the dates in the box it left move by whole weeks or months, keeping the weekday),
// Due, Tags, or one of the library's fields. Each change says why when it can't be made.
function boardBinsBetween(bin,a,b){
 const Q=BoardQuery;
 if(bin==='week')return Math.round((new Date(Q.binStart('week',b)+'T12:00:00')-new Date(Q.binStart('week',a)+'T12:00:00'))/(7*864e5));
 if(bin==='day')return Math.round((new Date(b+'T12:00:00')-new Date(a+'T12:00:00'))/864e5);
 const [ya,ma]=a.split('-').map(Number),[yb,mb]=b.split('-').map(Number);return (yb*12+mb)-(ya*12+ma);
}
// A single date moved from bin a to bin b (from no date: the start, or for a deadline the end, of b).
function boardShiftOne(bin,date,a,b,{end=false}={}){
 const Q=BoardQuery;if(b===Q.EMPTY)return null;
 return a===Q.EMPTY||!validDate(date)?(end?Q.binEnd(bin,b):Q.binStart(bin,b)):Q.shiftDate(bin,date,boardBinsBetween(bin,a,b));
}
// What setting one axis from key a to key b does to an item: {set(item)}, {status}, or {why}.
function boardAxisChange(item,axis,a,b,run=[a]){
 if(a===b||axis==='none')return null;
 const Q=BoardQuery,EMPTY=Q.EMPTY,todo=item.type==='Todo';
 const f=boardAxisField(axis);
 if(f){
   if(f.type==='several'){const cur=boardValue(item,f.id)||[];return {set:it=>setBoardValue(it,f.id,[...cur.filter(v=>v!==a),...(b===EMPTY?[]:[b])])}}
   if(f.type==='checkbox')return {set:it=>setBoardValue(it,f.id,b==='true')};
   if(f.type==='number')return {set:it=>setBoardValue(it,f.id,b===EMPTY?'':Number(b))};
   if(f.type==='date'){
     const cur=boardValue(item,f.id),bin=boardBin(axis);
     // A range moves as a whole (its days kept); to No date it is cleared.
     if(cur&&typeof cur==='object'){if(b===EMPTY)return {set:it=>setBoardValue(it,f.id,'')};const n=boardBinsBetween(bin,a,b);return {set:it=>setBoardValue(it,f.id,{from:Q.shiftDate(bin,cur.from,n),to:Q.shiftDate(bin,cur.to,n)})}}
     const next=boardShiftOne(bin,cur,a,b);return {set:it=>setBoardValue(it,f.id,next||'')}}
   return {set:it=>setBoardValue(it,f.id,b===EMPTY?'':b)};
 }
 if(axis==='status'){
   if(!todo)return {why:'A Note has no status.'};
   if(b===EMPTY)return {why:'A Todo always has a status.'};
   return {status:b};
 }
 if(axis==='type')return {why:'Notes and Todos can’t be switched on the board.'};
 if(axis==='tags'){
   const own=normalizeTagList(item.explicitTags||[]);
   if(a!==EMPTY&&!own.includes(a))return {why:`#${a} is written in the text of “${item.title||'Untitled'}”. Change it there.`};
   const next=[...new Set([...own.filter(t=>t!==a),...(b===EMPTY?[]:[b])])];
   return {set:it=>{it.explicitTags=next}};
 }
 const bin=boardBin(axis);
 if(/^scheduled-/.test(axis)){
   if(isRecurringTodo(item))return {why:'A repeating Todo moves with its repeat settings.'};
   const dates=(item.scheduledDates||[]).filter(validDate);
   let next;
   if(a===EMPTY)next=[...dates,Q.binStart(bin,b)];
   else{const moving=dates.filter(d=>run.includes(Q.binKey(bin,d))),stay=dates.filter(d=>!run.includes(Q.binKey(bin,d)));
     next=b===EMPTY?stay:[...stay,...moving.map(d=>Q.shiftDate(bin,d,boardBinsBetween(bin,a,b)))]}
   next=[...new Set(next)].sort();
   return {set:it=>{it.scheduledDates=next}};
 }
 if(/^due-/.test(axis)){
   if(!canHaveDueDate(item))return {why:todo?'A repeating Todo has no Due date.':'A Note has no Due date.'};
   const next=boardShiftOne(bin,item.dueDate,a,b,{end:true});
   return {set:it=>{if(next)it.dueDate=next;else delete it.dueDate}};
 }
 return null;
}
// The changes for moving an item from box `from` to box `to`; {why} when one of them can't be made.
function boardMovePlan(item,from,to,piece=null){
 const axes=boardAxes(),[fx,fy]=from.split(BOARD_SEP),[tx,ty]=to.split(BOARD_SEP);
 // A stretched piece covers a run of keys; they all move by the same number of steps.
 const lay=boardLastLayout,sp=piece&&lay?.cards.get(piece)?.span;
 const runX=sp&&lay.xKeys?lay.xKeys.slice(sp.x0,sp.x1+1):[fx],runY=sp&&lay.yKeys?lay.yKeys.slice(sp.y0,sp.y1+1):[fy];
 const changes=[boardAxisChange(item,axes.x,fx,tx,runX),boardAxisChange(item,axes.y,fy,ty,runY)].filter(Boolean);
 const bad=changes.find(c=>c.why);
 return bad?{why:bad.why}:{changes};
}
function boardApply(item,changes){
 for(const c of changes){if(c.set)c.set(item);if(c.status)setItemCompletionStatus(item,c.status)}
 touch(db,item);
}
function boardMoveCard(id,from,to,{piece=null,place=null}={}){
 const item=itemById(db,id);if(!item||from===to)return false;
 const plan=boardMovePlan(item,from,to,piece);
 if(plan.why){toast(plan.why);return false}
 if(!plan.changes.length)return false;
 if(editorIsOpen())syncModelFromRich();
 checkpoint();boardApply(item,plan.changes);
 if(place?.slot)boardViewsQuietly(v=>{boardPlace(v,piece,null);boardPlace(v,String(piece).split('@')[0],place.slot)});
 selected=id;render();
 return true;
}
// A card moved inside its own box keeps the spot it was dropped on (onto another card: they swap).
function boardPlaceCard(piece,place){
 changeActiveView(v=>{
   if(place.swap){boardPlace(v,piece,place.swap.cell);boardPlace(v,place.swap.owner,place.swap.back)}
   else if(place.slot){const cur=boardLastLayout?.cards.get(piece)?.slot;if(cur&&cur.c===place.slot.c&&cur.r===place.slot.r)return false;boardPlace(v,piece,place.slot)}
   else return false;
 });
}
// A new card in a box: a Todo (a Note in the Notes column or "Note" of Note or Todo) with that box's values.
function boardAddCard(box,title){
 const Q=BoardQuery,axes=boardAxes(),[xk,yk]=box.split(BOARD_SEP);
 const note=(axes.x==='status'&&xk===Q.EMPTY)||(axes.y==='status'&&yk===Q.EMPTY)||(axes.x==='type'&&xk==='Note')||(axes.y==='type'&&yk==='Note');
 if(editorIsOpen())syncModelFromRich();
 checkpoint();
 const item=createItem(db,note?'Note':'Todo',boardViewId||null);item.title=title;
 const empty=Q.EMPTY+BOARD_SEP+Q.EMPTY,plan=boardMovePlan(item,empty,box);
 if(plan.changes)boardApply(item,plan.changes.filter(c=>!c.status||item.type==='Todo'));
 touch(db,item);selected=item.id;render();revealOutlineItem(item.id);
 return item;
}
function boardNewCardInput(boxEl){
 const canvas=boxEl.parentElement;canvas.querySelector('.bvNew')?.remove();
 const input=document.createElement('input');input.className='bvNew';input.placeholder='New card';input.setAttribute('aria-label','Title of the new card');
 input.style.left=(parseFloat(boxEl.style.left)+12)+'px';input.style.top=(parseFloat(boxEl.style.top)+12)+'px';
 canvas.append(input);input.focus();
 let done=false;const finish=save=>{if(done)return;done=true;const t=input.value.trim();input.remove();if(save&&t)boardAddCard(boxEl.dataset.boardBox,t)};
 input.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();finish(true)}else if(e.key==='Escape'){e.preventDefault();finish(false)}};
 input.onblur=()=>finish(true);
}

// Dragging a card: past a few pixels it follows the pointer and the box under it lights up.
function boardStartDrag(e,card){
 const w=$('calendarBody'),canvas=w.querySelector('.bvCanvas');if(!canvas||!boardLastLayout)return;
 const sx=e.clientX,sy=e.clientY,from=card.dataset.box,id=card.dataset.boardCard,piece=card.dataset.piece||id;let ghost=null,mark=null,target=null;
 const cr0=card.getBoundingClientRect(),grabX=sx-cr0.left,grabY=sy-cr0.top;
 const boxAt=(cx,cy)=>{const r=canvas.getBoundingClientRect();return BoardLayout.boxAt(boardLastLayout,cx-r.left,cy-r.top)};
 const move=ev=>{
   if(!ghost){if(Math.hypot(ev.clientX-sx,ev.clientY-sy)<5)return;
     ghost=card.cloneNode(true);ghost.classList.add('bvGhost');ghost.style.width=card.offsetWidth+'px';ghost.removeAttribute('data-board-card');document.body.append(ghost);
     card.classList.add('dragging');mark=document.createElement('div');mark.className='bvDrop';canvas.append(mark);document.body.classList.add('bvDragging')}
   ghost.style.left=(ev.clientX-12)+'px';ghost.style.top=(ev.clientY-12)+'px';
   const b=boxAt(ev.clientX,ev.clientY);target=b?b.key:null;
   if(b){Object.assign(mark.style,{left:b.x+'px',top:b.y+'px',width:b.w+'px',height:b.h+'px',display:''});const plan=target!==from&&boardMovePlan(itemById(db,id),from,target,piece);mark.classList.toggle('no',!!plan?.why)}else mark.style.display='none';
   // Near an edge the board scrolls.
   const r=w.getBoundingClientRect(),edge=40;
   if(ev.clientX>r.right-edge)w.scrollLeft+=14;else if(ev.clientX<r.left+edge+150)w.scrollLeft-=14;
   if(ev.clientY>r.bottom-edge)w.scrollTop+=14;else if(ev.clientY<r.top+edge+40)w.scrollTop-=14;
 };
 const end=ev=>{
   removeEventListener('pointermove',move);removeEventListener('pointerup',end);removeEventListener('keydown',esc,true);
   if(!ghost)return;
   ghost.remove();mark?.remove();card.classList.remove('dragging');document.body.classList.remove('bvDragging');
   w.dataset.boardDragged='1';setTimeout(()=>delete w.dataset.boardDragged,0);
   if(!ev||!target)return;
   const lay=boardLastLayout,box=lay.boxes.get(target),cr=canvas.getBoundingClientRect(),r=lay.cards.get(piece);
   const px=ev.clientX-cr.left-grabX,py=ev.clientY-cr.top-grabY;
   let place=null;
   if(box&&r?.kind==='single'){const sw=target===from&&BoardLayout.swapTarget(lay,box,piece,px,py);place=sw?{swap:sw}:{slot:BoardLayout.slotFor(lay,box,px,py,new Set([piece]))}}
   if(target===from){if(place)boardPlaceCard(piece,place)}
   else boardMoveCard(id,from,target,{piece,place});
 };
 const esc=ev=>{if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();target=null;end(null)}};
 addEventListener('pointermove',move);addEventListener('pointerup',end);addEventListener('keydown',esc,true);
}

// What stretching a card from boxes a0..b0 to a..b along an axis does: {set(item)} or {why}.
function boardStretchPlan(item,axis,keys,a0,b0,a,b){
 const Q=BoardQuery,EMPTY=Q.EMPTY;
 if(a===a0&&b===b0)return null;
 const old=keys.slice(a0,b0+1),want=keys.slice(a,b+1),dropped=old.filter(k=>!want.includes(k));
 if(old.includes(EMPTY))return {why:'Give it a value first; then it can be stretched.'};
 if(want.includes(EMPTY))return {why:'A card can’t be stretched into “No date” or “(none)”.'};
 if(/^scheduled-/.test(axis)){
   if(isRecurringTodo(item))return {why:'A repeating Todo moves with its repeat settings.'};
   const bin=boardBin(axis),dates=(item.scheduledDates||[]).filter(validDate),base=dates.filter(d=>old.includes(Q.binKey(bin,d))).sort()[0];
   // Every week (or month) it covers gets a date on the same weekday (day of the month) as its first one.
   const keep=dates.filter(d=>!dropped.includes(Q.binKey(bin,d))),have=new Set(keep.map(d=>Q.binKey(bin,d)));
   for(const k of want)if(!have.has(k))keep.push(Q.shiftDate(bin,base,boardBinsBetween(bin,Q.binKey(bin,base),k)));
   const next=[...new Set(keep)].sort();
   return {set:it=>{it.scheduledDates=next}};
 }
 if(axis==='tags'){
   const own=normalizeTagList(item.explicitTags||[]),text=dropped.find(t=>!own.includes(t));
   if(text)return {why:`#${text} is written in the text of “${item.title||'Untitled'}”. Change it there.`};
   const all=ownTags(item),next=[...new Set([...own.filter(t=>!dropped.includes(t)),...want.filter(t=>!all.includes(t))])];
   return {set:it=>{it.explicitTags=next}};
 }
 const f=boardAxisField(axis);
 if(f?.type==='several'){const cur=boardValue(item,f.id)||[];return {set:it=>setBoardValue(it,f.id,[...cur.filter(v=>!dropped.includes(v)),...want.filter(v=>!cur.includes(v))])}}
 if(f?.type==='date'){const prop=boardLastDoc.properties.find(p=>p.id==='f_'+f.id),v=Q.spanValue(prop,keys,boardValue(item,f.id),a,b);return {set:it=>setBoardValue(it,f.id,v)}}
 return {why:'This card can’t cover more than one box here.'};
}
// Dragging a card's edge stretches it over more boxes (or fewer); the boxes it will cover light up.
function boardStartStretch(e,card,edge){
 const w=$('calendarBody'),canvas=w.querySelector('.bvCanvas'),lay=boardLastLayout,piece=card.dataset.piece,r=lay?.cards.get(piece);if(!canvas||!r)return;
 const item=itemById(db,card.dataset.boardCard),across=edge==='l'||edge==='r',axis=across?boardAxes().x:boardAxes().y,keys=across?lay.xKeys:lay.yKeys;
 const sp=r.span,a0=across?sp.x0:sp.y0,b0=across?sp.x1:sp.y1;let a=a0,b=b0,moved=false;
 const mark=document.createElement('div');mark.className='bvDrop stretch';mark.style.display='none';canvas.append(mark);
 const move=ev=>{
   const cr=canvas.getBoundingClientRect(),i=across?BoardLayout.colIndexAt(lay,ev.clientX-cr.left):BoardLayout.rowIndexAt(lay,ev.clientY-cr.top);
   if(edge==='r'||edge==='b'){a=a0;b=Math.max(a0,i)}else{b=b0;a=Math.min(b0,i)}
   moved=true;document.body.classList.add('bvDragging');
   const C=lay.cols,Rw=lay.rows,[cx0,cx1]=across?[a,b]:[sp.x0,sp.x1],[ry0,ry1]=across?[sp.y0,sp.y1]:[a,b];
   Object.assign(mark.style,{display:'',left:C[cx0].x+'px',top:Rw[ry0].y+'px',width:(C[cx1].x+C[cx1].w-C[cx0].x)+'px',height:(Rw[ry1].y+Rw[ry1].h-Rw[ry0].y)+'px'});
   mark.classList.toggle('no',!!boardStretchPlan(item,axis,keys,a0,b0,a,b)?.why);
 };
 const end=ev=>{
   removeEventListener('pointermove',move);removeEventListener('pointerup',end);removeEventListener('keydown',esc,true);
   mark.remove();document.body.classList.remove('bvDragging');
   if(!moved)return;
   w.dataset.boardDragged='1';setTimeout(()=>delete w.dataset.boardDragged,0);
   if(!ev)return;
   const plan=boardStretchPlan(item,axis,keys,a0,b0,a,b);if(!plan)return;
   if(plan.why){toast(plan.why);return}
   if(editorIsOpen())syncModelFromRich();
   checkpoint();plan.set(item);touch(db,item);selected=item.id;render();
 };
 const esc=ev=>{if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();end(null)}};
 addEventListener('pointermove',move);addEventListener('pointerup',end);addEventListener('keydown',esc,true);
}
// Dragging from a card's arrow handle to another card draws an arrow: this one comes before that one.
function boardStartLink(e,card){
 const w=$('calendarBody'),canvas=w.querySelector('.bvCanvas'),lay=boardLastLayout,r=lay?.cards.get(card.dataset.piece);if(!canvas||!r)return;
 const from=card.dataset.boardCard,x0=r.x+r.w,y0=r.y+r.h/2;let target=null,moved=false;
 const line=document.createElementNS('http://www.w3.org/2000/svg','svg');line.setAttribute('class','bvLinkDraw');line.setAttribute('width',lay.width);line.setAttribute('height',lay.height);
 line.innerHTML=`<path d="M${x0},${y0}L${x0},${y0}" marker-end="url(#bvArrowHeadDraw)"/><defs><marker id="bvArrowHeadDraw" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" markerUnits="strokeWidth" orient="auto"><path d="M0,1 L10,5 L0,9 z"/></marker></defs>`;
 canvas.append(line);
 const mark=t=>{canvas.querySelectorAll('.bvLinkTarget').forEach(c=>c.classList.remove('bvLinkTarget'));t?.classList.add('bvLinkTarget')};
 const move=ev=>{
   moved=true;document.body.classList.add('bvDragging');
   const cr=canvas.getBoundingClientRect();line.firstChild.setAttribute('d',`M${x0},${y0}L${ev.clientX-cr.left},${ev.clientY-cr.top}`);
   const t=document.elementFromPoint(ev.clientX,ev.clientY)?.closest?.('[data-board-card]');
   target=t&&t.dataset.boardCard!==from?t:null;mark(target);
 };
 const end=ev=>{
   removeEventListener('pointermove',move);removeEventListener('pointerup',end);removeEventListener('keydown',esc,true);
   line.remove();mark(null);document.body.classList.remove('bvDragging');
   if(!moved)return;
   w.dataset.boardDragged='1';setTimeout(()=>delete w.dataset.boardDragged,0);
   if(ev&&target){const to=target.dataset.boardCard;if(!addBoardArrow(from,to))toast('That arrow is already there.')}
 };
 const esc=ev=>{if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();end(null)}};
 addEventListener('pointermove',move);addEventListener('pointerup',end);addEventListener('keydown',esc,true);
}
// Dragging a selected arrow's end handle to another card moves that end there.
function boardStartArrowEnd(e,key,end){
 const w=$('calendarBody'),canvas=w.querySelector('.bvCanvas'),lay=boardLastLayout;if(!canvas||!lay)return;
 const [from,to]=key.split(BOARD_SEP),g=w.querySelector(`[data-arrow="${CSS.escape(key)}"]`);
 const fixed=g?.querySelector(`[data-arrow-end="${end==='from'?'to':'from'}"]`);if(!fixed)return;
 const fx=+fixed.getAttribute('cx'),fy=+fixed.getAttribute('cy');let target=null,moved=false;
 const line=document.createElementNS('http://www.w3.org/2000/svg','svg');line.setAttribute('class','bvLinkDraw');line.setAttribute('width',lay.width);line.setAttribute('height',lay.height);
 line.innerHTML=`<path d="M${fx},${fy}L${fx},${fy}"${end==='to'?' marker-end':' marker-start'}="url(#bvArrowHeadMove)"/><defs><marker id="bvArrowHeadMove" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" markerUnits="strokeWidth" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z"/></marker></defs>`;
 const mark=t=>{canvas.querySelectorAll('.bvLinkTarget').forEach(c=>c.classList.remove('bvLinkTarget'));t?.classList.add('bvLinkTarget')};
 const move=ev=>{
   if(!moved){moved=true;canvas.append(line);g?.classList.add('moving');document.body.classList.add('bvDragging')}
   const cr=canvas.getBoundingClientRect(),x=ev.clientX-cr.left,y=ev.clientY-cr.top;
   line.firstChild.setAttribute('d',end==='to'?`M${fx},${fy}L${x},${y}`:`M${x},${y}L${fx},${fy}`);
   const t=document.elementFromPoint(ev.clientX,ev.clientY)?.closest?.('[data-board-card]');
   const id=t&&boardItemIdOf(t.dataset.boardCard);target=t&&id!==(end==='from'?to:from)?t:null;mark(target);
 };
 const finish=ev=>{
   removeEventListener('pointermove',move);removeEventListener('pointerup',finish);removeEventListener('keydown',esc,true);
   line.remove();mark(null);g?.classList.remove('moving');document.body.classList.remove('bvDragging');
   if(!moved)return;
   w.dataset.boardDragged='1';setTimeout(()=>delete w.dataset.boardDragged,0);
   if(ev&&target)moveBoardArrowEnd(from,to,end,boardItemIdOf(target.dataset.boardCard));
 };
 const esc=ev=>{if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();finish(null)}};
 addEventListener('pointermove',move);addEventListener('pointerup',finish);addEventListener('keydown',esc,true);
}
function paintBoardArrows(){$('calendarBody').querySelectorAll('[data-arrow]').forEach(g=>g.classList.toggle('selected',g.dataset.arrow===boardSelectedArrow))}
function boardArrowMenu(e,key,returnFocus){
 const [from,to]=key.split(BOARD_SEP);
 DailyPlanner.popup(e.clientX,e.clientY,[[boardArrowLabel(from,to)?'Edit text…':'Add text…',()=>editBoardArrowLabel(from,to)],['Reverse arrow',()=>reverseBoardArrow(from,to)],'-',['Delete arrow',()=>{boardSelectedArrow=null;removeBoardArrow(from,to)},{danger:true}]],returnFocus);
}

// ---- Views: new, rename, delete; what cards show ----
function boardAskName(title,label,value,fn,{allowEmpty=false}={}){
 modal(title,'',label,()=>{const v=$('boardNameInput')?.value.trim();if(v||allowEmpty)fn(v)});
 $('modalExtra').innerHTML=`<input id="boardNameInput" class="field" aria-label="Name" value="${boardEsc(value)}">`;
 const input=$('boardNameInput');input.focus();input.select();
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('modalOK').click()}};
}
function boardViewAction(value){
 const cur=boardActiveView();
 if(value==='__new')return boardAskName('New view','Create',cur.name+' copy',name=>changeBoardViews(d=>{const v={...cur,id:boardUid('v'),name};d.list.push(v);d.active=v.id}));
 if(value==='__rename')return boardAskName('Rename view','Rename',cur.name,name=>changeActiveView(v=>{v.name=name}));
 if(value==='__delete')return modal('Delete view',`Delete the view “${cur.name}”? The cards and their values stay.`,'Delete',()=>changeBoardViews(d=>{if(d.list.length<2)return false;d.list=d.list.filter(v=>v.id!==d.active);d.active=d.list[0].id}));
 changeBoardViews(d=>{if(d.active===value)return false;d.active=value});
}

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
 if(arrows){sec.insertAdjacentHTML('beforeend','<div class="bvSectionHead">Order</div>');sec.append(arrows)}
}

// ---- Events (one set of listeners) ----
function boardViewEvents(){
 const w=$('calendarBody');if(!w||w.dataset.boardEvents)return;w.dataset.boardEvents='1';
 const cardOf=e=>calendarMode==='board'?e.target.closest?.('[data-board-card]'):null;
 w.addEventListener('pointerdown',e=>{
   if(calendarMode!=='board'||e.button!==0||e.target.closest('button,select,input,summary,label'))return;
   const endHandle=e.target.closest?.('[data-arrow-end]');
   if(endHandle){e.preventDefault();e.stopPropagation();boardStartArrowEnd(e,endHandle.closest('[data-arrow]').dataset.arrow,endHandle.dataset.arrowEnd);return}
   const arrow=e.target.closest?.('[data-arrow]');
   if(arrow){e.preventDefault();boardSelectedArrow=arrow.dataset.arrow;paintBoardArrows();arrow.focus({preventScroll:true});activePane='calendar';return}
   if(boardSelectedArrow){boardSelectedArrow=null;paintBoardArrows()}
   const edge=e.target.closest?.('[data-edge]'),link=e.target.closest?.('[data-board-link]');
   if((edge||link)&&cardOf(e)){e.preventDefault();e.stopPropagation();const c=cardOf(e);if(edge)boardStartStretch(e,c,edge.dataset.edge);else boardStartLink(e,c);return}
   const card=cardOf(e);if(card){e.preventDefault();card.focus({preventScroll:true});activePane='calendar';boardStartDrag(e,card)}
 });
 w.addEventListener('click',e=>{
   if(calendarMode!=='board'||w.dataset.boardDragged)return;
   if(e.target.closest?.('[data-board-fields]')){e.preventDefault();boardShowOpen=false;w.querySelector('.bvShow[open]')?.removeAttribute('open');openBoardFieldsDialog();return}
   if(e.target.closest?.('[data-board-full]')){e.stopPropagation();setBoardFocus(!boardFocus);return}
   const open=e.target.closest?.('[data-board-open]');if(open){e.stopPropagation();openBoardOf(open.dataset.boardOpen);return}
   const card=cardOf(e);if(!card)return;e.stopPropagation();
   selectAndReveal(card.dataset.boardCard);paintBoardSelection();
 });
 w.addEventListener('toggle',e=>{if(e.target.classList?.contains('bvShow'))boardShowOpen=e.target.open},true);
 // The Show list closes on a click elsewhere or Escape.
 const closeShow=()=>{boardShowOpen=false;w.querySelector('.bvShow[open]')?.removeAttribute('open')};
 document.addEventListener('pointerdown',e=>{if(boardShowOpen&&!e.target.closest?.('.bvShow'))closeShow()},true);
 document.addEventListener('keydown',e=>{if(boardShowOpen&&e.key==='Escape'&&w.querySelector('.bvShow[open]')){e.preventDefault();e.stopPropagation();closeShow()}},true);
 w.addEventListener('dblclick',e=>{
   if(calendarMode!=='board'||e.target.closest('[data-board-open],.bvNew'))return;
   const arrow=e.target.closest?.('[data-arrow]');if(arrow){e.stopPropagation();const [a,b]=arrow.dataset.arrow.split(BOARD_SEP);editBoardArrowLabel(a,b);return}
   const card=cardOf(e);if(card){e.stopPropagation();openSelectedInFullEditor(card.dataset.boardCard);return}
   const box=e.target.closest?.('[data-board-box]');if(box){e.stopPropagation();boardNewCardInput(box)}
 });
 // On a selected card: Ctrl/Cmd+Enter or Space marks a Todo done or not done; Enter opens it.
 w.addEventListener('keydown',e=>{
   const arrow=calendarMode==='board'&&e.target.closest?.('[data-arrow]');
   if(arrow){
     if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();e.stopPropagation();const [a,b]=arrow.dataset.arrow.split(BOARD_SEP);boardSelectedArrow=null;removeBoardArrow(a,b)}
     else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();boardSelectedArrow=null;paintBoardArrows()}
     else if(e.key==='Enter'||e.key==='F2'){e.preventDefault();e.stopPropagation();const [a,b]=arrow.dataset.arrow.split(BOARD_SEP);editBoardArrowLabel(a,b)}
     return;
   }
   // Ctrl/Cmd+Down opens the board inside the selected card; Ctrl/Cmd+Up goes up to the board outside, with the
   // card you came from selected (as in the Boards app).
   if(calendarMode==='board'&&(e.key==='ArrowUp'||e.key==='ArrowDown')&&(IS_MAC?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey)&&!e.altKey&&!e.shiftKey){
     e.preventDefault();e.stopPropagation();if(e.repeat)return;
     if(e.key==='ArrowDown'){
       const c=cardOf(e)||w.querySelector(`[data-board-card="${CSS.escape(selected||'')}"]`),it=c&&itemById(db,boardItemIdOf(c.dataset.boardCard));
       if(!it)return toast('Select a card first.');
       openBoardOf(it.id);boardFocusFirstCard();return;
     }
     const cur=boardViewItem();if(!cur)return toast('This is the top level.');
     let up=cur.parentId||'';while(up&&itemById(db,up)?.heading)up=itemById(db,up).parentId||'';
     openBoardOf(up);selected=cur.id;paintBoardSelection();revealOutlineItem(cur.id);
     w.querySelector(`[data-board-card="${CSS.escape(cur.id)}"]`)?.focus({preventScroll:false});return;
   }
   const card=cardOf(e);if(!card)return;const item=itemById(db,card.dataset.boardCard);if(!item)return;
   if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey||e.code==='Space'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){
     e.preventDefault();e.stopPropagation();if(e.repeat||item.type!=='Todo')return;selected=item.id;if(editorIsOpen())syncModelFromRich();checkpoint();setItemCompletionStatus(item,toggledTodoStatus(item));touch(db,item);render();
     queueMicrotask(()=>w.querySelector(`[data-board-card="${CSS.escape(item.id)}"]`)?.focus({preventScroll:true}));return}
   if(e.key==='Enter'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){e.preventDefault();e.stopPropagation();openSelectedInFullEditor(item.id)}
 });
 w.addEventListener('contextmenu',e=>{const arrow=calendarMode==='board'&&e.target.closest?.('[data-arrow]');if(arrow){e.preventDefault();e.stopPropagation();boardSelectedArrow=arrow.dataset.arrow;paintBoardArrows();boardArrowMenu(e,arrow.dataset.arrow,arrow);return}
 const card=cardOf(e);if(!card)return;const item=itemById(db,card.dataset.boardCard);if(!item)return;e.preventDefault();e.stopPropagation();selectAndReveal(item.id);paintBoardSelection();itemMenu(e,item)});
 w.addEventListener('change',e=>{
   if(calendarMode!=='board')return;
   const axis=e.target.closest?.('[data-board-axis]');if(axis){setBoardAxes({[axis.dataset.boardAxis]:axis.value});return}
   const view=e.target.closest?.('[data-board-view]');if(view){const v=view.value;boardViewAction(v);if(v.startsWith('__'))view.value=boardViewsStore().data.active;return}
   if(e.target.closest?.('[data-board-arrows]')){boardShowOpen=true;const on=e.target.checked;changeActiveView(v=>{v.arrows=on});return}
   const show=e.target.closest?.('[data-board-show]');if(show){boardShowOpen=true;const id=show.dataset.boardShow,on=show.checked;changeActiveView(v=>{const list=(v.show||[]).filter(x=>x!==id);v.show=on?[...list,id]:list})}
 });
}
function paintBoardSelection(){$('calendarBody').querySelectorAll('[data-board-card]').forEach(c=>c.dataset.selected=String(c.dataset.boardCard===selected));renderBoardPanel()}

// A new selection opens that item's board, unless it is one of the cards on the board (only when the Board view shows).
function boardViewFollowSelection(){
 if(calendarMode!=='board'||!db||editorIsOpen())return;
 const w=$('calendarBody');if(!w||w.classList.contains('hidden'))return;
 const before=boardViewId;boardSyncToSelection();
 if(w.dataset.boardFor===boardViewId&&before===boardViewId){paintBoardSelection();return}
 renderCalendarContents();updateCalendarPeriodTitle();
}
// Entering the Board view starts at the selected item's board.
// After opening a board from the keyboard the focus stays on the board: on its first card, or the board itself.
function boardFocusFirstCard(){const w=$('calendarBody'),c=w.querySelector('[data-board-card]');(c||w).focus({preventScroll:true})}
function enterBoardView(){boardViewId=null;boardViewEvents()}

// ---- The panel beside the board ----
// The sidebar button (and Mod+Shift+D, Mod+\) on the board opens a panel beside it with the selected card's
// properties: title, status, dates, tags, board fields and order. Each change is its own Undo step; it never
// goes through the editor, which isn't open while the board is shown.
const BOARD_PANEL_KEY='ytnh-board-panel';
let boardPanelOpen=(()=>{try{return localStorage.getItem(BOARD_PANEL_KEY)==='true'}catch{return false}})();
function boardPanelShown(){return boardPanelOpen&&calendarMode==='board'&&!$('calendarBody')?.classList.contains('hidden')}
function setBoardPanel(on){
 boardPanelOpen=!!on;try{localStorage.setItem(BOARD_PANEL_KEY,String(boardPanelOpen))}catch{}
 if(boardPanelOpen)window.dailyPlanner?.suspend();
 renderBoardPanel();
 if(boardPanelOpen)queueMicrotask(()=>$('boardPanel')?.querySelector('input,select,button')?.focus({preventScroll:true}));
}
function boardPanelToggleLabel(){
 const t=$('plannerToggle');if(!t)return;
 if(calendarMode==='board'){const on=boardPanelShown();t.title=(on?'Hide':'Show')+' the card panel';t.setAttribute('aria-pressed',String(on))}
 else{const on=!$('dailyPlanner')?.hidden&&!!$('dailyPlanner');t.title=on?'Hide Daily Planner':'Show Daily Planner';t.setAttribute('aria-pressed',String(on))}
 t.setAttribute('aria-label',t.title);t.dataset.tip=t.title;t.removeAttribute('title'); // the toolbar's own tooltip shows it
}
function boardPanelChange(item,fn){
 if(editorIsOpen())syncModelFromRich();
 checkpoint();fn(item);touch(db,item);render();
}
function boardPanelSignature(item){return JSON.stringify([item?.id,item,db?.updatedAt,boardFields().length])}
function renderBoardPanel(){
 const body=$('calendarBody');if(!body)return;
 let p=$('boardPanel');
 const shown=boardPanelShown();
 $('layout').classList.toggle('board-panel',shown);boardPanelToggleLabel();
 if(!shown){if(p){p.hidden=true;p.dataset.sig=''}return}
 if(!p){p=document.createElement('aside');p.id='boardPanel';p.className='boardPanel';p.setAttribute('aria-label','Card');body.after(p);boardPanelEvents(p)}
 p.hidden=false;p.style.top=body.offsetTop+'px';
 const item=selected&&itemById(db,selected)&&!itemById(db,selected).archived?itemById(db,selected):null;
 // Typing in the panel isn't interrupted by a redraw that changes nothing it shows.
 const sig=boardPanelSignature(item);if(p.dataset.sig===sig&&p.contains(document.activeElement))return;p.dataset.sig=sig;
 p.innerHTML='';
 const head=document.createElement('div');head.className='bpHead';
 head.innerHTML=`<span class="bpHeading">Card</span><button type="button" class="bpClose" data-bp-close aria-label="Close the card panel" title="Close">✕</button>`;
 p.append(head);
 if(!item){p.insertAdjacentHTML('beforeend','<p class="bpEmpty">Select a card to see its properties here.</p>');return}
 const todo=item.type==='Todo',sec=(label,el)=>{const s=document.createElement('section');s.className='bpSection';s.innerHTML=`<div class="bpLabel">${boardEsc(label)}</div>`;if(typeof el==='string')s.insertAdjacentHTML('beforeend',el);else if(el)s.append(el);p.append(s);return s};
 sec('Title',`<div class="bpTitleRow">${itemMarker(item)}<input class="field bpTitle" data-bp="title" aria-label="Title" value="${boardEsc(item.title||'')}" placeholder="Untitled"></div>`);
 const actions=document.createElement('div');actions.className='bpActions';
 const kids=childrenOf(db,item.id).length;
 actions.innerHTML=`<button type="button" data-bp-open-editor>Open in editor</button>${kids?`<button type="button" data-board-open="${boardEsc(item.id)}">▸ ${kids} inside</button>`:''}`;
 p.append(actions);
 if(todo)sec('Status',`<select class="field" data-bp="status" aria-label="Status">${TODO_STATUSES.map(s=>`<option${(item.status||'Todo')===s?' selected':''}>${boardEsc(s)}</option>`).join('')}</select>`);
 if(isRecurringTodo(item))sec('Scheduled','<p class="bpNote">Repeats. Change its dates in the editor.</p>');
 else{
   const dates=(item.scheduledDates||[]).filter(validDate).sort();
   sec('Scheduled',`<div class="bpChips">${dates.map(d=>`<span class="bpChip">${boardEsc(displayDay(d))}<button type="button" data-bp-unschedule="${d}" aria-label="Remove ${boardEsc(displayDay(d))}">✕</button></span>`).join('')}<button type="button" class="bpAdd" data-bp-schedule>+ Date</button></div>`);
 }
 if(canHaveDueDate(item)){
   const due=validDate(item.dueDate)?item.dueDate:'';
   sec('Due',`<div class="bpChips">${due?`<span class="bpChip${!['Done','Cancelled'].includes(item.status)&&due<today()?' late':''}">⚑ ${boardEsc(displayDay(due))}<button type="button" data-bp-undue aria-label="Remove the due date">✕</button></span>`:''}<button type="button" class="bpAdd" data-bp-due>${due?'Change':'+ Due date'}</button></div>`);
 }
 const own=normalizeTagList(item.explicitTags||[]),inline=ownTags(item).filter(t=>!own.includes(t));
 sec('Tags',`<div class="bpChips">${own.map(t=>`<span class="bpChip">#${boardEsc(t)}<button type="button" data-bp-untag="${boardEsc(t)}" aria-label="Remove #${boardEsc(t)}">✕</button></span>`).join('')}${inline.map(t=>`<span class="bpChip inline" title="Written in the text">#${boardEsc(t)}</span>`).join('')}<input class="field bpTagInput" data-bp="tag" aria-label="Add tag" placeholder="Add tag"></div>`);
 if(boardFields().length)sec('Board fields',boardValuesEditor(item));
 const order=orderPropertiesEditor(item);if(order)sec('Order',order);
}
function boardPanelEvents(p){
 const item=()=>selected&&itemById(db,selected);
 p.addEventListener('click',e=>{
   const it=item(),b=e.target.closest('button');if(!b)return;
   if(b.matches('[data-bp-close]')){setBoardPanel(false);$('calendarBody').focus({preventScroll:true});return}
   if(!it)return;
   if(b.matches('[data-bp-open-editor]')){openSelectedInFullEditor(it.id);return}
   if(b.matches('[data-board-open]')){openBoardOf(b.dataset.boardOpen);return}
   if(b.dataset.bpUnschedule){const d=b.dataset.bpUnschedule;boardPanelChange(it,x=>{x.scheduledDates=(x.scheduledDates||[]).filter(y=>y!==d)});return}
   if(b.matches('[data-bp-undue]')){setDueDates([it.id],null);return}
   if(b.dataset.bpUntag){const t=b.dataset.bpUntag;boardPanelChange(it,x=>{x.explicitTags=normalizeTagList(x.explicitTags||[]).filter(y=>y!==t)});return}
   if(b.matches('[data-bp-schedule],[data-bp-due]')){
     const due=b.matches('[data-bp-due]');
     datePickerPopup({value:due?it.dueDate||today():today(),anchorRect:()=>b.getBoundingClientRect(),label:due?'Due date':'Add a scheduled date',onPick:d=>{
       if(due)setDueDates([it.id],d);
       else if(!(it.scheduledDates||[]).includes(d))boardPanelChange(it,x=>{x.scheduledDates=[...(x.scheduledDates||[]),d].sort()});
     }});
   }
 });
 p.addEventListener('change',e=>{
   const it=item();if(!it)return;const k=e.target.dataset.bp;
   if(k==='title'){const v=e.target.value.trim();if(v!==(it.title||''))boardPanelChange(it,x=>{x.title=v})}
   else if(k==='status'&&e.target.value!==(it.status||'Todo')){const v=e.target.value;if(editorIsOpen())syncModelFromRich();checkpoint();setItemCompletionStatus(it,v);touch(db,it);cancelCompletionGrace(it.id);render()}
 });
 p.addEventListener('keydown',e=>{
   const it=item();if(!it)return;
   if(e.target.dataset.bp==='title'&&e.key==='Enter'){e.preventDefault();e.target.blur()}
   if(e.target.dataset.bp==='title'&&e.key==='Escape'){e.preventDefault();e.stopPropagation();e.target.value=it.title||'';e.target.blur()}
   if(e.target.dataset.bp==='tag'&&e.key==='Enter'){
     e.preventDefault();const add=normalizeTagList(e.target.value.split(',')),own=normalizeTagList(it.explicitTags||[]);
     const next=[...new Set([...own,...add])];if(next.length!==own.length)boardPanelChange(it,x=>{x.explicitTags=next});
     queueMicrotask(()=>$('boardPanel')?.querySelector('[data-bp="tag"]')?.focus());
   }
 });
}
// On the board the sidebar button opens this panel instead of the Daily Planner.
document.addEventListener('click',e=>{
 if(!e.target.closest?.('#plannerToggle')||calendarMode!=='board'||$('calendarBody')?.classList.contains('hidden'))return;
 e.preventDefault();e.stopImmediatePropagation();setBoardPanel(!boardPanelShown());
},true);
document.addEventListener('keydown',e=>{
 if(e.code!=='Backslash'||e.shiftKey||e.altKey||!(IS_MAC?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey)||!boardPanelReachable()||isTextEntry(e.target))return;
 e.preventDefault();e.stopImmediatePropagation();setBoardPanel(!boardPanelShown());
},true);
function boardPanelReachable(){return calendarMode==='board'&&!$('calendarBody')?.classList.contains('hidden')&&!$('modalbg')?.classList.contains('open')}
