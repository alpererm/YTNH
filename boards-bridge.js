// The translator between YTNH's library and a Boards document, for the Boards interface running inside YTNH
// (boards-embed.js, boards-host.js).
//
//   BoardsBridge.build(open)      the library as one Boards document, showing the board of item `open` ('' or
//                                 null: the top level). Every active item is a card (headings step aside: their
//                                 items sit on the heading's parent), "comes before" links are arrows. A heading
//                                 opened as a board is the one exception: it is that board, holding only its section.
//   BoardsBridge.apply(prev,next) writes what changed between two Boards documents back into the library, as one
//                                 Undo step; returns {changed, created, deleted}.
//
// What goes where:
//   card ↔ item               title, Note/Todo (card.kind 'todo'), Status, Scheduled (several dates), Due,
//                             Milestone (a week), Project (a month range), Tags (the ones not written in the
//                             text), repeat rules and occurrences, board fields (Boards properties with the
//                             field's id), the card it sits in (parentId)
//   ordered arrows ↔ links    an arrow of a type that orders (Before) is a "comes before" link: item.precedes,
//                             its text in item.arrowLabels, its id, type and sides in item.arrowMeta
//   other arrows              (Relates to…) are drawn on the board only: db.boardsData.arrows
//   arrow types, the bins and colours of the built-in properties: db.boardsData
//   views                     each board's own: item.boardsViews, db.boardsData.topViews for the top level
//   a card on other boards    item.boardsAlso; the day a todo was done: item.doneAt
//   built-in property bins, colours, defaults, and field defaults: db.boardsData.props
// Not carried (left alone in YTNH): a card's notes, links, picture and files; assigned people; linked copies.
const BoardsBridge=(()=>{
 const M=()=>BoardModel,T=()=>BoardTodo;
 const clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const store=()=>db.boardsData&&typeof db.boardsData==='object'?db.boardsData:{};
 const writable=()=>{if(!db.boardsData||typeof db.boardsData!=='object')db.boardsData={};return db.boardsData};
 const BUILTIN_IDS=new Set(['title','tags']);
 const isField=pid=>!BUILTIN_IDS.has(pid)&&!/^todo-|^proj-/.test(pid);
 const FIELD_TO_PROP={list:'text',several:'text',text:'text',number:'number',date:'date',checkbox:'checkbox'};
 const dateOf=v=>{const d=M().startOf(v);return validDate(d)?d:''};
 // Every date of a value: one date, several, or a range (its two ends).
 const datesOf=v=>[...new Set((Array.isArray(v)?v:M().isRange(v)?[v.from,v.to]:[v]).map(dateOf).filter(Boolean))].sort();

 // ---- the library as a Boards document ----
 function cardsInScope(open=''){
  const items=db.items.filter(i=>!i.archived),byId=new Map(items.map(i=>[i.id,i]));
  const parentOf=i=>{let p=i.parentId?byId.get(i.parentId):null;while(p&&p.heading&&p.id!==open)p=p.parentId?byId.get(p.parentId):null;return p?p.id:null};
  return {items:items.filter(i=>!i.heading||i.id===open).sort((a,b)=>(a.order||0)-(b.order||0)),parentOf};
 }
 function properties(items){
  const P=(n,t,e)=>M().createProperty(n,t,e),saved=store().props||{};
  const out=[P('Title','text',{id:'title'})];
  for(const b of T().BUILTIN){if(b.key==='assigned')continue;const p=P(b.key==='target'?'Project':b.name,b.type,{...b.extra,id:b.id});p.builtin=b.key;out.push(p)}
  const tags=new Set();for(const it of items)for(const t of ownTags(it))tags.add(t);
  out.push(P('Tags','tags',{id:'tags',values:[...tags].sort((a,b)=>a.localeCompare(b))}));
  for(const f of boardFields())out.push(P(f.name,FIELD_TO_PROP[f.type]||'text',{id:f.id,values:f.type==='list'||f.type==='several'?f.values||[]:[],multi:f.type==='several',colors:f.colors||{}}));
  for(const p of out){const s=saved[p.id];if(!s)continue;if(p.type==='date'&&s.bin)p.bin=s.bin;if(s.colors&&typeof s.colors==='object')p.colors={...s.colors};if('default' in s)p.default=s.default}
  // Scheduled and Due group by week unless the board says otherwise.
  for(const id of ['todo-scheduled','todo-due'])if(!saved[id]?.bin){const p=out.find(x=>x.id===id);if(p)p.bin='week'}
  return out;
 }
 function cardOf(it,parent){
  const todo=it.type==='Todo',v={title:it.title||'',tags:ownTags(it),'todo-scheduled':(it.scheduledDates||[]).filter(validDate).slice().sort()};
  if(todo){
   v['todo-status']=it.status||'Todo';
   if(canHaveDueDate(it)&&validDate(it.dueDate))v['todo-due']=it.dueDate;
   const week=it.milestone&&milestoneMonday(it.milestone.targetWeek);if(week)v['todo-milestone']=week;
   if(it.target)v['todo-target']=it.target.startMonth===it.target.endMonth?it.target.startMonth+'-01':{from:it.target.startMonth+'-01',to:it.target.endMonth+'-01'};
  }
  for(const f of boardFields()){const x=boardValue(it,f.id);if(x!==undefined)v[f.id]=clone(x)}
  const c={id:it.id,values:v,notes:'',links:[],image:''};
  if(todo){c.kind='todo';if(it.recurrence)c.recurrence=clone(it.recurrence);if(it.occurrenceStates&&Object.keys(it.occurrenceStates).length)c.occurrenceStates=clone(it.occurrenceStates)}
  if(parent)c.parent=parent;
  if(Array.isArray(it.boardsAlso)&&it.boardsAlso.length)c.also=it.boardsAlso.slice();
  if(todo&&it.statusBeforeDone)c.statusBeforeDone=it.statusBeforeDone;
  if(todo&&it.status==='Done'&&validDate(it.doneAt))c.doneAt=it.doneAt;
  return c;
 }
 function connections(items,ids){
  const out=[];
  for(const it of items)for(const to of it.precedes||[]){
   if(!ids.has(to))continue;const meta=it.arrowMeta?.[to]||{};
   const k={id:meta.id||'k'+it.id+'-'+to,type:meta.type||'before',from:it.id,to};
   if(meta.fromSide)k.fromSide=meta.fromSide;if(meta.toSide)k.toSide=meta.toSide;
   const label=it.arrowLabels?.[to];if(typeof label==='string'&&label)k.label=label;
   out.push(k);
  }
  for(const a of store().arrows||[])if(ids.has(a.from)&&ids.has(a.to))out.push(clone(a));
  return out;
 }
 // A board's saved views; a board YTNH showed before gets its old views, as near as Boards can show them.
 function viewsOf(key){
  const owner=key?itemById(db,key):null,saved=key?owner?.boardsViews:store().topViews;
  if(saved&&Array.isArray(saved.views)&&saved.views.length)return clone(saved);
  const old=key?owner?.boardViews:db?.boardTopViews,list=Array.isArray(old?.list)?old.list:[];
  const axis=a=>a==='status'?'todo-status':/^scheduled-/.test(a)?'todo-scheduled':/^due-/.test(a)?'todo-due':a==='tags'?'tags':/^f:/.test(a||'')?a.split(':')[1]:null;
  const views=(list.length?list:[{id:'v1',name:'Status × Week',x:'status',y:'scheduled-week',show:[]}]).map(o=>({
   id:String(o.id||'v1'),name:String(o.name||'Board'),x:axis(o.x),y:axis(o.y),inBox:'manual',color:'todo-status',labels:(o.show||[]).filter(id=>boardField(id)),total:null,
   filter:{text:'',terms:[],match:'all'},positions:{},arrows:{},arrowType:'before',calc:null}));
  return {views,activeView:views.some(v=>v.id===old?.active)?old.active:views[0].id};
 }
 function build(open=''){
  const {items,parentOf}=cardsInScope(open),ids=new Set(items.map(i=>i.id));
  open=open&&ids.has(open)?open:'';
  const d=store();
  const doc={version:M().VERSION,properties:properties(items),cards:items.map(it=>cardOf(it,parentOf(it))),connectionTypes:clone(d.arrowTypes)||undefined,bothEnds:true};
  doc.connections=connections(items,ids);
  const here=viewsOf(open);doc.views=here.views;doc.activeView=here.activeView;
  if(open)doc.board=open;
  // The other boards with views of their own wait in doc.boards, as Boards keeps them.
  const boards={};
  if(open&&(d.topViews||db.boardTopViews))boards['']=viewsOf('');
  for(const it of items)if(it.id!==open&&(it.boardsViews||it.boardViews))boards[it.id]=viewsOf(it.id);
  if(Object.keys(boards).length)doc.boards=boards;
  return M().validate(doc);
 }

 // ---- a changed Boards document back into the library ----
 function fieldValue(type,v){
  if(M().isEmpty(v))return undefined;
  if(type==='several')return (Array.isArray(v)?v:[v]).map(x=>String(M().startOf(x)));
  if(type==='date')return M().isRange(v)?{from:v.from,to:v.to}:v;
  if(type==='checkbox')return v===true||v==='true';
  if(type==='number'){const n=Number(M().startOf(v));return Number.isFinite(n)?n:undefined}
  return String(M().startOf(v));
 }
 function fieldTypeOf(p,old){
  if(p.type==='tags')return 'several';
  if(p.type!=='text')return p.type;
  if(p.multi)return 'several';
  if(old==='list'||old==='text')return old==='text'&&p.values?.length?'list':old;
  return p.values?.length?'list':'text';
 }
 function apply(prev,next){
  const ops=[],created=[],deleted=[];
  const prevCards=new Map(prev.cards.map(c=>[c.id,c])),nextCards=new Map(next.cards.map(c=>[c.id,c]));
  // Properties: board fields, and the bins and colours of the built-in ones.
  const prevProps=new Map(prev.properties.map(p=>[p.id,p]));
  for(const p of next.properties){
   const o=prevProps.get(p.id);
   if(!isField(p.id)){
    if(o&&(o.bin!==p.bin||!same(o.colors,p.colors)||!same(o.default,p.default)))ops.push(()=>{const d=writable();d.props={...(d.props||{}),[p.id]:{bin:p.bin,colors:clone(p.colors),...(M().isEmpty(p.default)?{}:{default:clone(p.default)})}}});
    continue;
   }
   if(p.type==='level')continue;
   if(!o||o.name!==p.name||o.type!==p.type||o.multi!==p.multi||!same(o.values,p.values)||!same(o.colors,p.colors)||o.bin!==p.bin||!same(o.default,p.default))ops.push(()=>{
    const list=[...boardFields()],i=list.findIndex(f=>f.id===p.id),old=list[i];
    const f={...(old||{}),id:p.id,name:p.name.trim()||'Field',type:fieldTypeOf(p,old?.type)};
    if(f.type==='list'||f.type==='several')f.values=[...(p.values||[])];else delete f.values;
    if(Object.keys(p.colors||{}).length)f.colors=clone(p.colors);else delete f.colors;
    if(i<0)list.push(f);else list[i]=f;db.boardFields=list;
    {const d=writable(),e={...(d.props?.[p.id]||{})};if(p.type==='date'&&p.bin)e.bin=p.bin;if(M().isEmpty(p.default))delete e.default;else e.default=clone(p.default);d.props={...(d.props||{}),[p.id]:e};if(!Object.keys(e).length)delete d.props[p.id]}
   });
  }
  for(const o of prev.properties)if(isField(o.id)&&!next.properties.some(p=>p.id===o.id))ops.push(()=>{
   db.boardFields=boardFields().filter(f=>f.id!==o.id);
   for(const it of db.items)if(it.boardValues&&o.id in it.boardValues){delete it.boardValues[o.id];touch(db,it)}
  });
  // Cards: new ones (parents first), changed ones, deleted ones.
  const parentOk=id=>id&&(itemById(db,id)&&!itemById(db,id).archived);
  const add=c=>{
   if(itemById(db,c.id))return;
   if(c.parent&&nextCards.has(c.parent)&&!prevCards.has(c.parent))add(nextCards.get(c.parent));
   const it=createItem(db,c.kind==='todo'?'Todo':'Note',parentOk(c.parent)?c.parent:null);
   it.id=c.id;it.title='';created.push(it.id);
   if(!it.parentId&&typeof placeNewItemFirst==='function')placeNewItemFirst(db,it);
   writeCard(it,null,c);
  };
  for(const c of next.cards){
   const o=prevCards.get(c.id);
   if(!o)ops.push(()=>add(c));
   else if(!same(o,c))ops.push(()=>{const it=itemById(db,c.id);if(it)writeCard(it,o,c)});
  }
  for(const o of prev.cards)if(!nextCards.has(o.id))ops.push(()=>{
   const it=itemById(db,o.id);if(!it||it.archived)return;deleted.push(o.id);
   if(typeof forgetPins==='function')forgetPins(db,new Set([it.id,...descendants(db,it.id,true).map(x=>x.id)]));
   if(!trashSubtree(db,it.id))trashLinkedBranch(db,it.id);
  });
  // Arrows and their types.
  if(!same(prev.connectionTypes,next.connectionTypes))ops.push(()=>{writable().arrowTypes=clone(next.connectionTypes)});
  if(!same(prev.connections,next.connections)||!same(prev.connectionTypes,next.connectionTypes))ops.push(()=>writeArrows(next));
  // Views, per board.
  const viewsByKey=doc=>{const m=new Map(Object.entries(doc.boards||{}).map(([k,b])=>[k,{views:b.views,activeView:b.activeView}]));m.set(M().boardKey(doc.board),{views:doc.views,activeView:doc.activeView});return m};
  const pv=viewsByKey(prev),nv=viewsByKey(next);
  for(const [key,v] of nv)if(!same(pv.get(key),v))ops.push(()=>{
   if(!key){writable().topViews=clone(v);return}
   const it=itemById(db,key);if(it&&!it.archived){it.boardsViews=clone(v);touch(db,it)}
  });
  if(!ops.length)return {changed:false,created,deleted};
  if(typeof editorIsOpen==='function'&&editorIsOpen())syncModelFromRich();
  checkpoint();
  for(const op of ops)op();
  for(const [it,plan] of markPlans.splice(0))applyCapturePlan(it,plan);
  if(typeof orderInvalidate==='function')orderInvalidate();
  db.updatedAt=now();markDirty();
  return {changed:true,created,deleted};
 }
 // One card's values into its item (o: the card before, null for a new one).
 // Marks typed in card titles during one write, applied after it (writeCard).
 const markPlans=[];
 function writeCard(it,o,c){
  const v=c.values,was=o?.values||{},changed=k=>!o||!same(was[k],v[k]);
  if(changed('title'))it.title=String(v.title||'').trim()||'Untitled';
  const kind=c.kind==='todo'?'Todo':'Note';
  // A title typed on the board reads the same marks as Quick Open (^ < > @ ! #); they act once all of this
  // write is done, so the card's own dates and parent don't overwrite them.
  if(changed('title')&&typeof parseCaptureTitle==='function'&&/(^|\s)[\^<>@!]\S/.test(it.title)){
   const plan=parseCaptureTitle(it.title,kind);
   if(plan.parent||plan.parentCreate||plan.after.length||plan.before.length||plan.dates.length||plan.due){it.title=plan.title||it.title;markPlans.push([it,plan])}
  }
  if(it.type!==kind&&(!o||(o.kind==='todo')!==(c.kind==='todo'))){it.type=kind;if(kind==='Todo'&&!it.status)it.status='Todo'}
  if(o&&c.parent!==o.parent){const p=c.parent&&itemById(db,c.parent)&&!itemById(db,c.parent).archived?c.parent:null;if(p!==it.parentId)moveItem(db,it.id,p)}
  if(changed('todo-scheduled'))it.scheduledDates=datesOf(v['todo-scheduled']);
  if(it.type==='Todo'){
   if(!same(o?.recurrence,c.recurrence))it.recurrence=clone(c.recurrence)||null;
   if(!same(o?.occurrenceStates,c.occurrenceStates))it.occurrenceStates=clone(c.occurrenceStates)||{};
   if(changed('todo-status')){const s=TODO_STATUSES.includes(v['todo-status'])?v['todo-status']:'Todo';if(s!==it.status)setItemCompletionStatus(it,s)}
   if(changed('todo-due')){const d=M().isRange(v['todo-due'])?dateOf(v['todo-due'].to):dateOf(v['todo-due']);it.dueDate=d||null}
   if(changed('todo-milestone')){const d=dateOf(v['todo-milestone']);it.milestone=d?{targetWeek:isoWeekKey(d)}:null;if(it.milestone)it.target=null}
   if(changed('todo-target')){const t=v['todo-target'],a=dateOf(t),b=M().isRange(t)?dateOf(t.to):a;it.target=a?{startMonth:a.slice(0,7),endMonth:(b||a).slice(0,7)}:null;if(it.target)it.milestone=null}
  }
  if(!same(o?.also,c.also)){if(c.also?.length)it.boardsAlso=c.also.slice();else delete it.boardsAlso}
  if(it.type==='Todo'){
   if(c.statusBeforeDone&&it.status==='Done')it.statusBeforeDone=c.statusBeforeDone;
   if(it.status==='Done'&&validDate(c.doneAt))it.doneAt=c.doneAt;else if(it.status!=='Done')delete it.doneAt;
  }
  if(changed('tags')){
   const inline=new Set(inlineTags(it)),want=normalizeTagList((Array.isArray(v.tags)?v.tags:[v.tags]).filter(Boolean).map(t=>String(t).replace(/\s+/g,'-')));
   it.explicitTags=want.filter(t=>!inline.has(t));
  }
  for(const f of boardFields())if(f.id in v||f.id in was){if(changed(f.id))setBoardValue(it,f.id,fieldValue(f.type,v[f.id]))}
  touch(db,it);
 }
 // The arrows of the whole document: ordered ones are "comes before" links, the others board-only arrows.
 // Links to items the document doesn't hold (archived ones) are kept.
 function writeArrows(next){
  const ordered=new Set(next.connectionTypes.filter(t=>t.ordered).map(t=>t.id)),ids=new Set(next.cards.map(c=>c.id));
  const want=new Map();
  for(const k of next.connections){
   if(!ordered.has(k.type))continue;
   if(!want.has(k.from))want.set(k.from,[]);want.get(k.from).push(k);
  }
  for(const c of next.cards){
   const it=itemById(db,c.id);if(!it)continue;
   const list=want.get(c.id)||[],keep=(it.precedes||[]).filter(to=>!ids.has(to));
   const precedes=[...new Set([...keep,...list.map(k=>k.to)])];
   const labels={},meta={};
   for(const to of keep){if(it.arrowLabels?.[to])labels[to]=it.arrowLabels[to];if(it.arrowMeta?.[to])meta[to]=it.arrowMeta[to]}
   for(const k of list){if(k.label)labels[k.to]=k.label;const m={id:k.id};if(k.type!=='before')m.type=k.type;if(k.fromSide)m.fromSide=k.fromSide;if(k.toSide)m.toSide=k.toSide;meta[k.to]=m}
   const tidy=o=>Object.keys(o).length?o:undefined;
   if(!same(it.precedes||[],precedes)||!same(it.arrowLabels||undefined,tidy(labels))||!same(it.arrowMeta||undefined,tidy(meta))){
    if(precedes.length)it.precedes=precedes;else delete it.precedes;
    if(tidy(labels))it.arrowLabels=labels;else delete it.arrowLabels;
    if(tidy(meta))it.arrowMeta=meta;else delete it.arrowMeta;
    touch(db,it);
   }
  }
  const d=writable(),outside=(d.arrows||[]).filter(a=>!ids.has(a.from)||!ids.has(a.to));
  d.arrows=[...outside,...next.connections.filter(k=>!ordered.has(k.type)).map(clone)];
 }
 return {build,apply,cardOf,properties};
})();
