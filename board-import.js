// Import a Boards app file (.board.json) into the library, once: its cards become Notes and Todos inside a new
// Note, cards inside cards become items inside items, its own fields become board fields (reused when the
// library already has one with the same name and type), its arrows become "comes before" links and its views
// become saved views of the new item's board. One Undo step. Menu: ☰ → Import → Import Board File….
const BoardImport=(()=>{
 const FIELD_OF={number:'number',date:'date',checkbox:'checkbox'};
 // How a Board property is kept: a YTNH field (title, status, scheduled, due, milestone, target, tags), a board
 // field (its type), or left out (levels are worked out from arrows on the board; they aren't values).
 function role(p){
   if(p.id==='title')return {to:'title'};
   if(p.builtin==='status'||p.id==='todo-status')return {to:'status'};
   if(p.builtin==='scheduled'||p.id==='todo-scheduled')return {to:'scheduled'};
   if(p.builtin==='due'||p.id==='todo-due')return {to:'due'};
   if(p.builtin==='milestone'||p.id==='todo-milestone')return {to:'milestone'};
   if(p.builtin==='target'||p.id==='todo-target')return {to:'target'};
   if(p.builtin==='assigned'||p.id==='todo-assigned')return null; // YTNH isn't shared: no one to assign to
   if(p.type==='tags'&&/^tags?$/i.test(p.name.trim()))return {to:'tags'};
   if(p.type==='level')return null;
   if(p.type==='tags')return {field:'several'};
   if(p.type==='text')return {field:p.multi?'several':p.values?.length?'list':'text'};
   return {field:FIELD_OF[p.type]||'text'};
 }
 const dateOf=v=>{const d=BoardModel.startOf(v);return validDate(d)?d:''};
 const datesOf=v=>(Array.isArray(v)?v:[v]).map(dateOf).filter(Boolean);
 // A Board value in the form a board field keeps (see boardCleanValue).
 function fieldValue(type,v){
   if(BoardModel.isEmpty(v))return undefined;
   if(type==='several')return (Array.isArray(v)?v:[v]).map(x=>String(BoardModel.startOf(x)));
   if(type==='date')return BoardModel.isRange(v)?{from:v.from,to:v.to}:v;
   if(type==='checkbox')return v===true||v==='true';
   if(type==='number')return Number(BoardModel.startOf(v));
   return String(BoardModel.startOf(v));
 }
 // A Board view axis (a property id and its date grouping) as a YTNH board axis.
 function axisOf(doc,pid,roles,fieldIds){
   if(!pid)return 'none';
   const p=doc.properties.find(x=>x.id===pid),r=p&&roles.get(p.id);if(!r)return null;
   const grain=p.bin==='month'||p.bin==='quarter'||p.bin==='year'?'month':'week';
   if(r.to==='status')return 'status';
   if(r.to==='scheduled')return 'scheduled-'+grain;
   if(r.to==='due')return 'due-'+grain;
   if(r.to==='tags')return 'tags';
   if(r.field){const id=fieldIds.get(p.id);return r.field==='date'?`f:${id}:${grain}`:'f:'+id}
   return null;
 }

 // Reads the file's text and adds everything under a new Note (inside `parentId`, or at the top).
 // Returns {item, cards, fields, arrows, views}.
 function run(text,name,parentId=null){
   let data;try{data=JSON.parse(text)}catch{throw Error('This isn’t a board file: it isn’t JSON.')}
   if(!data||typeof data!=='object'||!Array.isArray(data.cards)||!Array.isArray(data.properties))throw Error('This isn’t a board file from the Boards app.');
   delete data.lock;delete data.editors;
   const doc=BoardModel.validate(data);
   const roles=new Map(doc.properties.map(p=>[p.id,role(p)]));
   if(editorIsOpen())syncModelFromRich();
   checkpoint();
   // Board fields: reuse one with the same name and type; a list gets the file's values added.
   const fields=[...boardFields()],fieldIds=new Map();let newFields=0;
   for(const p of doc.properties){
     const r=roles.get(p.id);if(!r?.field)continue;
     let f=fields.find(x=>x.name.toLowerCase()===p.name.trim().toLowerCase()&&x.type===r.field);
     if(!f){f={id:boardUid('f'),name:p.name.trim()||'Field',type:r.field};fields.push(f);newFields++}
     if(r.field==='list'||r.field==='several'){
       const seen=new Set([...(f.values||[]),...(p.values||[]).map(String)]);
       for(const c of doc.cards){const v=fieldValue(r.field,c.values[p.id]);for(const x of r.field==='several'?v||[]:v!==undefined?[v]:[])seen.add(x)}
       f.values=[...seen];
     }
     fieldIds.set(p.id,f.id);
   }
   if(fields.length)db.boardFields=fields;
   // The new Note, then the cards: parents before the cards inside them, in the file's order.
   const home=createItem(db,'Note',parentId);home.title=(name||'Board').replace(/\.board\.json$|\.json$/i,'')||'Board';
   if(typeof doc.notes==='string'&&doc.notes.trim())home.content=doc.notes;
   const made=new Map(),byId=new Map(doc.cards.map(c=>[c.id,c]));
   const place=c=>{
     if(made.has(c.id))return made.get(c.id);
     made.set(c.id,null); // guards against a loop of parents
     const parent=c.parent&&byId.has(c.parent)?place(byId.get(c.parent)):null;
     const todo=c.kind==='todo',it=createItem(db,todo?'Todo':'Note',(parent||home).id);
     it.title=String(c.values.title||'').trim()||'Untitled';
     if(c.notes)it.content=c.notes;
     const tags=[],values={};
     for(const p of doc.properties){
       const r=roles.get(p.id),v=c.values[p.id];if(!r||BoardModel.isEmpty(v))continue;
       if(r.to==='status'&&todo)it.status=TODO_STATUSES.includes(v)?v:'Todo';
       else if(r.to==='scheduled')it.scheduledDates=[...new Set([...(it.scheduledDates||[]),...datesOf(v)])].sort();
       else if(r.to==='due'&&todo&&dateOf(v))it.dueDate=BoardModel.isRange(v)?v.to:dateOf(v);
       else if(r.to==='tags')tags.push(...(Array.isArray(v)?v:[v]).map(String));
       // Board's Milestone is a week and its Project a month range, as YTNH's own.
       else if(r.to==='milestone'&&todo&&dateOf(v))it.milestone={targetWeek:BoardQuery.binKey('week',dateOf(v))};
       else if(r.to==='target'&&todo&&dateOf(v)){const a=dateOf(v),b=BoardModel.isRange(v)&&validDate(v.to)?v.to:a;it.target={startMonth:a.slice(0,7),endMonth:b.slice(0,7)}}
       else if(r.field){const x=fieldValue(r.field,v);if(x!==undefined)values[fieldIds.get(p.id)]=x}
     }
     if(tags.length)it.explicitTags=normalizeTagList(tags.map(t=>t.replace(/\s+/g,'-')));
     for(const [k,v] of Object.entries(values))setBoardValue(it,k,v);
     if(it.type==='Todo'&&it.status==='Done')setItemCompletionStatus(it,'Done',{quiet:true});
     touch(db,it);made.set(c.id,it);return it;
   };
   for(const c of doc.cards)place(c);
   // Arrows: "comes before" links between the new items.
   let arrows=0;
   for(const k of doc.connections){const a=made.get(k.from),b=made.get(k.to);if(a&&b&&a!==b&&!(a.precedes||[]).includes(b.id)){a.precedes=[...(a.precedes||[]),b.id];if(typeof k.label==='string'&&k.label.trim())a.arrowLabels={...(a.arrowLabels||{}),[b.id]:k.label.trim().slice(0,200)};arrows++}}
   if(typeof orderInvalidate==='function')orderInvalidate();
   // Views: the ones whose columns and rows YTNH can show, with the fields their cards show.
   const list=[];
   for(const v of doc.views){
     const x=axisOf(doc,v.x,roles,fieldIds),y=axisOf(doc,v.y,roles,fieldIds);if(!x||!y)continue;
     const show=(v.labels||[]).map(id=>fieldIds.get(id)).filter(Boolean);
     list.push({id:boardUid('v'),name:String(v.name||'View'),x,y,show});
   }
   if(list.length){const active=doc.views.findIndex(v=>v.id===doc.activeView);home.boardViews={active:(list[Math.max(0,Math.min(active,list.length-1))]||list[0]).id,list}}
   touch(db,home);db.updatedAt=now();markDirty();
   return {item:home,cards:made.size,fields:newFields,arrows,views:list.length};
 }
 function pick(){
   return new Promise(resolve=>{
     const input=document.createElement('input');input.type='file';input.accept='.json,application/json';
     input.onchange=async()=>{const f=input.files?.[0];resolve(f?{name:f.name,text:await f.text()}:null)};
     input.oncancel=()=>resolve(null);input.click();
   });
 }
 async function choose(){
   if(!db)return;
   const file=await pick();if(!file)return;
   try{
     const r=run(file.text,file.name,null);
     selected=r.item.id;boardViewId=r.item.id;calendarMode='board';showCalendar();setView('calendar');render();revealOutlineItem(r.item.id);
     toast(`Imported ${r.cards} card${r.cards===1?'':'s'}${r.arrows?`, ${r.arrows} arrow${r.arrows===1?'':'s'}`:''}${r.views?` and ${r.views} view${r.views===1?'':'s'}`:''} into “${r.item.title}”.`);
   }catch(e){toast(e.message||String(e))}
 }
 function install(){
   const menu=document.getElementById('calendarMenu');if(!menu||document.getElementById('importBoardFile'))return;
   const b=document.createElement('button');b.type='button';b.id='importBoardFile';b.textContent='Import Board File…';
   b.onclick=()=>{$('appMenu').open=false;choose()};
   const md=document.getElementById('importMarkdownFolder');if(md)md.after(b);else menu.prepend(b);
 }
 install();
 return {run,choose,role};
})();
