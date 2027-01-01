"use strict";
// Project tasks (Alt+6, or a click on PROJECTS in the Outline): the Tasks of all your Projects in one table, with the
// features of the Boards app's Tasks page. Columns: click a heading to sort, drag it to move the column, drag its right
// edge to resize it (double-click: automatic), right-click it or press + to add and hide columns, your own fields too.
// Rows: Tasks inside a Task (▸ 1/3 opens them below it), what it comes after (⧗) and before (→), editing in place, and
// several at once with Mod+click or Shift+click. A click shows a Task beside the list; Esc goes back one step at a time.
const PT_KEY='ytnh-project-tasks';
const PT_GROUPS=[['1-overdue','Late','red'],['2-today','Today',''],['3-week','This week',''],['4-later','Later',''],['5-none','No date',''],['6-done','Done this week','ok']];
const PT_GROUP_BY=[['when','When'],['outline','Structure'],['project','Project'],['status','Status'],['flat','None']];
const PT_STATUSES=['Todo','Waiting for','On hold','Done','Cancelled'],PT_OFF=['Done','Cancelled','On hold'];
const PT_DATES=[['overdue','Late'],['today','Today'],['next7','Next 7 days'],['month','This month'],['none','No date']];
// The nearest Project above an item, or null.
function nearestProjectId(i){return nearestOutlineProject(i)?.id||null}

const ProjectTasks=(()=>{
 const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}};
 const store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
 const forget=k=>{try{localStorage.removeItem(k)}catch{}};
 // A small element builder: el('div',{class,data-…,onclick},children…). Styles go through the element, never as HTML (CSP).
 function el(tag,props,...kids){
   const n=document.createElement(tag);
   for(const [k,v] of Object.entries(props||{})){
     if(v===null||v===undefined||v===false)continue;
     if(k==='class')n.className=v;else if(k==='html')n.innerHTML=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);
     else if(['value','checked','selected','disabled','hidden'].includes(k))n[k]=v;else n.setAttribute(k,v===true?'':String(v));
   }
   n.append(...kids.flat(Infinity).filter(x=>x!==null&&x!==undefined&&x!==false));return n;
 }
 const saved=(()=>{const v=read(PT_KEY,{});return v&&typeof v==='object'?v:{}})();
 const cleanFilter=f=>{const o={};if(!f||typeof f!=='object')return o;
   const st=Array.isArray(f.status)?f.status.filter(s=>PT_STATUSES.includes(s)):[];if(st.length)o.status=st;
   if(PT_DATES.some(d=>d[0]===f.date))o.date=f.date;if(['ready','waiting'].includes(f.wait))o.wait=f.wait;
   for(const k of ['ms','hideInactive','hideRepeating'])if(f[k])o[k]=true;return o};
 const st={
   group:PT_GROUP_BY.some(g=>g[0]===saved.group)?saved.group:'when',project:typeof saved.project==='string'?saved.project:'*',
   sort:saved.sort&&typeof saved.sort.key==='string'?{key:saved.sort.key,dir:saved.sort.dir===-1?-1:1}:{key:'when',dir:1},
   shut:new Set(Array.isArray(saved.shut)?saved.shut:['4-later','5-none']),full:!saved.windowed,allOpen:!!saved.allOpen,filter:cleanFilter(saved.filter),
   subs:new Set(),subsShut:new Set(),words:'',picked:new Set(),anchor:null,side:null,outlineKeys:[],pop:null,filterOpen:false
 };
 const save=()=>store(PT_KEY,{group:st.group,project:st.project,sort:st.sort,shut:[...st.shut].slice(-500),windowed:!st.full,allOpen:st.allOpen,filter:st.filter});

 // ---------- the window ----------
 const root=el('div',{id:'projectTasks',role:'dialog','aria-modal':'true','aria-label':'Project tasks',hidden:true,tabindex:'-1'});
 const box=el('div',{class:'ptBox'}),head=el('div',{class:'ptHead'}),filterRow=el('div',{class:'ptFilters',hidden:true,role:'group','aria-label':'Filter'}),main=el('div',{class:'ptMain'}),body=el('div',{class:'ptBody'});
 const side=el('aside',{id:'ptSide',hidden:true,'aria-label':'The selected Task'}),sideTabs=el('div',{class:'itemPanelTabs',role:'tablist','aria-label':'The selected Task'}),sideBox=el('div',{class:'bxCard'});
 side.append(sideTabs,el('div',{class:'itemPanelScroll',role:'tabpanel'},sideBox));main.append(body,side);box.append(head,filterRow,main);root.append(box);document.body.append(root);
 boardPanelEvents(sideBox);
 let returnFocus=null,sideDrawn='';
 const isOpen=()=>!root.hidden;
 const finished=i=>['Done','Cancelled'].includes(i.status),name=i=>i?.title||'(untitled)';
 const isTask=i=>i.type==='Todo'&&!i.heading&&!i.target&&!i.archived;

 // ---------- what is listed ----------
 const lastGroup=new Map();
 const projects=()=>outlineProjectList().filter(p=>!finished(p)).sort((a,b)=>name(a).localeCompare(name(b)));
 // The Tasks directly or deeper inside one, without those of a Project in it.
 function inside(i){
   const out=[],seen=new Set([i.id]),walk=(id,depth)=>{for(const k of childrenOf(db,id)){if(seen.has(k.id)||k.archived)continue;seen.add(k.id);if(isOutlineProject(k))continue;if(isTask(k))out.push({i:k,depth});walk(k.id,depth+(isTask(k)?1:0))}};
   walk(i.id,1);return out;
 }
 function rowOf(i,p,t){
   const subs=inside(i).map(s=>s.i).filter(s=>s.status!=='Cancelled'&&!isRecurringTodo(s));
   const g=completionGrace.has(i.id)&&lastGroup.has(i.id)?lastGroup.get(i.id):whenGroupOf(i,t);
   return {i,p,g,w:itemWhen(i,t),t,done:finished(i),late:g==='1-overdue'&&!finished(i),subDone:subs.filter(s=>s.status==='Done').length,subTotal:subs.length,
     after:orderAfterItems(i),next:orderBeforeItems(i),waits:orderWaitsFor(i),warn:orderWarning(i)};
 }
 function allRows(){
   const t=today(),open=new Map(projects().map(p=>[p.id,p])),rows=[];
   for(const i of activeItems(db)){
     if(!isTask(i))continue;const pid=nearestProjectId(i),p=pid?open.get(pid):null;
     if(st.project===''?pid:!p||(st.project!=='*'&&st.project!==pid))continue;
     const r=rowOf(i,p,t);if(!PT_GROUPS.some(x=>x[0]===r.g))continue;
     lastGroup.set(i.id,r.g);rows.push(r);
   }
   return rows;
 }
 function passes(r){
   const f=st.filter,i=r.i,held=completionGrace.has(i.id);
   if(f.hideInactive&&PT_OFF.includes(i.status)&&!held)return false;
   if(f.hideRepeating&&isRecurringTodo(i))return false;
   if(f.status&&!f.status.includes(i.status)&&!held)return false;
   if(f.ms&&!isMilestone(i))return false;
   if(f.wait==='ready'&&(finished(i)||i.status!=='Todo'||r.waits.length))return false;
   if(f.wait==='waiting'&&(finished(i)||!(r.waits.length||i.status==='Waiting for')))return false;
   if(f.date){
     const d=r.w?.date,t=r.t;
     if(f.date==='overdue'?r.g!=='1-overdue':f.date==='none'?!!d:r.done||!d||(f.date==='today'?d!==t:f.date==='next7'?d<t||d>whenShift(t,6):d.slice(0,7)!==t.slice(0,7)))return false;
   }
   return true;
 }
 const words=()=>st.words.toLocaleLowerCase().split(/\s+/).filter(Boolean);
 function found(r,list){const text=[name(r.i),r.p?name(r.p):'',r.i.status,...inheritedTags(db,r.i).map(t=>'#'+t)].join(' ').toLocaleLowerCase();return list.every(w=>text.includes(w))}
 const filterCount=()=>{const f=st.filter;return (f.status?.length||0)+['date','wait','ms','hideInactive','hideRepeating'].filter(k=>f[k]).length};

 // ---------- the table's columns ----------
 const TB_GAP=10,TB_ADD=26,LEAD=22,wide=v=>Math.round(Math.max(50,Math.min(1000,v)));
 let tb=null;
 const none=v=>v===null||v===undefined||v==='';
 function compare(a,b,dir){return none(a)||none(b)?none(a)-none(b):dir*(typeof a==='number'&&typeof b==='number'?a-b:String(a).localeCompare(String(b)))}
 function columns(rows){
   const by=k=>st.group===k?'the groups':'',fixed=[
     {k:'title',label:'Task',min:180},
     {k:'project',label:'Project',min:90,max:180,off:by('project'),auto:st.group==='outline'||(st.project!=='*')},
     {k:'status',label:'Status',min:70,max:92,off:by('status'),auto:!rows.some(r=>!['Todo','Done'].includes(r.i.status))},
     {k:'when',label:'Date',min:104,max:140,num:true},
     {k:'due',label:'Due',min:84,max:104},{k:'sched',label:'Scheduled',min:84,max:130},
     {k:'after',label:'Comes after',min:90,max:180},{k:'next',label:'Comes before',min:90,max:180},
     {k:'subs',label:'Tasks inside',min:64,max:90,num:true,desc:true},{k:'tags',label:'Tags',min:80,max:150},
     {k:'done',label:'Done on',min:84,max:104,desc:true},{k:'created',label:'Created',min:84,max:104,desc:true},{k:'changed',label:'Changed',min:84,max:104,desc:true}];
   const used=new Set(fixed.map(c=>c.label.toLowerCase()));
   return [...fixed,...boardFields().map(f=>({k:'f:'+f.id,field:f,label:used.has(String(f.name||'').toLowerCase())?f.name+' (field)':f.name||'Field',min:64,max:f.type==='checkbox'?80:f.type==='number'?90:140,num:f.type==='number'}))];
 }
 const COLS=PT_KEY+'-columns',WIDTHS=PT_KEY+'-widths',DEFAULT=['project','status','when'];
 function table(rows){
   const all=columns(rows),by=new Map(all.map(c=>[c.k,c])),s=read(COLS,null)||{},w=read(WIDTHS,null);
   const t={all,raw:Array.isArray(s.order)?s.order.filter((k,i,l)=>typeof k==='string'&&l.indexOf(k)===i):[...DEFAULT],pin:Array.isArray(s.pin)?s.pin:[],widths:w&&typeof w==='object'?w:{}};
   t.changed=!!s.order||Object.keys(t.widths).length>0;
   t.shown=[all[0],...t.raw.map(k=>by.get(k)).filter(c=>c&&c!==all[0]&&!c.off&&(!c.auto||t.pin.includes(c.k)))];
   if(!by.has(st.sort.key))st.sort={key:'when',dir:1};
   return t;
 }
 function applyWidths(){
   const set=c=>Number(tb.widths[c.k])>0?wide(Number(tb.widths[c.k])):0,first=c=>c===tb.all[0];
   body.style.setProperty('--pt-cols',[LEAD+'px',...tb.shown.map(c=>set(c)?set(c)+'px':first(c)?`minmax(${c.min}px,1fr)`:`minmax(${c.min}px,${c.max}px)`),TB_ADD+'px'].join(' '));
   body.style.setProperty('--pt-min',LEAD+TB_GAP+tb.shown.reduce((q,c)=>q+(set(c)||c.min)+TB_GAP,0)+TB_ADD+12+'px');
 }
 function changeColumns(fn){const o={order:[...tb.raw],pin:[...tb.pin]};fn(o);store(COLS,o);render()}
 function addColumn(c,after=null){changeColumns(o=>{if(c.auto&&!o.pin.includes(c.k))o.pin.push(c.k);if(o.order.includes(c.k))return;const i=after?o.order.indexOf(after):-1;o.order.splice(after===tb.all[0].k?0:i<0?o.order.length:i+1,0,c.k)})}
 function hideColumn(c){if(st.sort.key===c.k){st.sort={key:'when',dir:1};save()}changeColumns(o=>{o.order=o.order.filter(k=>k!==c.k);o.pin=o.pin.filter(k=>k!==c.k)})}
 // Column k goes before column `to` (null: last).
 function moveColumn(k,to){if(k!==to)changeColumns(o=>{o.order=o.order.filter(x=>x!==k);const i=to?o.order.indexOf(to):-1;o.order.splice(i<0?o.order.length:i,0,k)})}
 function autoWidth(k){delete tb.widths[k];store(WIDTHS,tb.widths);render()}
 function sortBy(c,dir){st.sort={key:c.k,dir};save();render()}
 function resetColumns(){forget(COLS);forget(WIDTHS);st.sort={key:'when',dir:1};save();render()}
 // Every column with a tick at those that show; it stays open to tick several.
 function chooseColumns(anchor,after=null){
   const list=()=>[{heading:'Columns'},...tb.all.slice(1).map(c=>({value:c.k,label:c.label+(c.off?' ('+c.off+')':''),on:tb.shown.includes(c),off:c.off})),...(tb.changed?[{separator:true},{value:'\u0000',label:'Reset columns and widths'}]:[])];
   const open=()=>{const at=anchor.isConnected?anchor:body.querySelector('.ptAddCol');if(!at)return;
     const menu=ocMenu(at,list(),{checks:true,label:'Columns',onPick:v=>{
       if(v==='\u0000'){queueMicrotask(resetColumns);return}
       const c=tb.all.find(x=>x.k===v);if(!c||c.off)return true;
       const top=menu.scrollTop;if(tb.shown.includes(c))hideColumn(c);else addColumn(c,after);
       queueMicrotask(()=>{const next=open();if(next){next.scrollTop=top;next.querySelector(`[data-oc-choice="${CSS.escape(v)}"]`)?.focus({preventScroll:true})}});return true;
     }});
     menu.classList.add('ptColumnsMenu');for(const c of tb.all)if(c.off){const b=menu.querySelector(`[data-oc-choice="${CSS.escape(c.k)}"]`);if(b)b.disabled=true}return menu};
   return open();
 }
 function columnMenu(c,x,y,back){
   const i=tb.shown.indexOf(c),first=i===0,out=[['Sort ↑',()=>sortBy(c,1)],['Sort ↓',()=>sortBy(c,-1)],'-'];
   if(i>1)out.push(['Move left',()=>moveColumn(c.k,tb.shown[i-1].k)]);
   if(!first&&i<tb.shown.length-1)out.push(['Move right',()=>moveColumn(c.k,tb.shown[i+2]?.k||null)]);
   if(Number(tb.widths[c.k])>0)out.push(['Automatic width',()=>autoWidth(c.k)]);
   if(!first)out.push(['Hide column',()=>hideColumn(c)]);
   out.push('-',['Add or hide columns…',()=>chooseColumns(body.querySelector(`.ptCol[data-col="${CSS.escape(c.k)}"]`)||back,c.k)]);
   if(tb.changed)out.push(['Reset columns and widths',resetColumns]);
   DailyPlanner.popup(x,y,out,back);
 }
 function heading(c,i){
   const on=st.sort.key===c.k;let dragged=false;
   const b=el('button',{type:'button',class:'ptCol'+(on?' on':'')+(c.num?' num':''),'data-col':c.k,'aria-sort':on?(st.sort.dir>0?'ascending':'descending'):'none',
     'data-tip':c.label+': click to sort'+(i?', drag to move':'')+', right-click for more',
     onclick:()=>{if(dragged){dragged=false;return}sortBy(c,on?-st.sort.dir:c.desc?-1:1)},
     oncontextmenu:e=>{e.preventDefault();e.stopPropagation();const r=b.getBoundingClientRect(),key=!e.clientX&&!e.clientY;columnMenu(c,key?r.left:e.clientX,key?r.bottom:e.clientY,b)}},
     el('span',{},c.label+(on?(st.sort.dir>0?' ↑':' ↓'):'')));
   const grip=el('span',{class:'ptGrip','aria-hidden':'true',onclick:e=>e.stopPropagation(),ondblclick:e=>{e.stopPropagation();autoWidth(c.k)}});
   grip.addEventListener('pointerdown',e=>{
     if(e.button)return;e.preventDefault();e.stopPropagation();hideFormatTooltip();
     const x0=e.clientX,was=parseFloat(getComputedStyle(b.parentElement).gridTemplateColumns.split(' ')[i+1]);let moved=false;grip.setPointerCapture(e.pointerId);
     const move=ev=>{if(!moved&&Math.abs(ev.clientX-x0)<2)return;moved=true;tb.widths[c.k]=wide(was+ev.clientX-x0);applyWidths()};
     const end=()=>{grip.removeEventListener('pointermove',move);for(const k of ['pointerup','pointercancel'])grip.removeEventListener(k,end);if(moved){store(WIDTHS,tb.widths);tb.changed=true}};
     grip.addEventListener('pointermove',move);for(const k of ['pointerup','pointercancel'])grip.addEventListener(k,end);
   });
   b.append(grip);
   if(i)b.addEventListener('pointerdown',e=>{
     if(e.button||e.pointerType==='touch')return;const x0=e.clientX;let to;dragged=false;
     const heads=()=>[...b.parentElement.querySelectorAll('.ptCol')],clear=()=>heads().forEach(n=>n.classList.remove('dropL','dropR'));
     const move=ev=>{
       if(!dragged&&Math.abs(ev.clientX-x0)<6)return;
       if(!dragged){dragged=true;b.setPointerCapture(ev.pointerId);b.classList.add('dragging');hideFormatTooltip()}
       clear();const all=heads(),n=all.findIndex((h,j)=>{const r=h.getBoundingClientRect();return j>0&&ev.clientX<r.left+r.width/2});
       to=n<0?null:tb.shown[n].k;all[n<0?all.length-1:n].classList.add(n<0?'dropR':'dropL');
     };
     // Esc: the column stays where it was.
     const cancel=ev=>{if(!dragged||ev.key!=='Escape')return;ev.preventDefault();ev.stopImmediatePropagation();to=undefined;clear();b.classList.remove('dragging');removeEventListener('pointermove',move)};
     const end=ev=>{
       st.dragCancel=null;for(const k of ['pointermove','pointerup','pointercancel'])removeEventListener(k,k==='pointermove'?move:end);
       if(!dragged)return;b.classList.remove('dragging');clear();
       if(ev.type==='pointerup'&&to!==undefined&&to!==c.k&&to!==(tb.shown[i+1]?.k??null))setTimeout(()=>moveColumn(c.k,to));else setTimeout(()=>{dragged=false});
     };
     st.dragCancel=cancel;addEventListener('pointermove',move);addEventListener('pointerup',end);addEventListener('pointercancel',end);
   });
   return b;
 }

 // ---------- sorting and grouping ----------
 function sorted(rows){
   const {key,dir}=st.sort,col=tb.all.find(c=>c.k===key),i=r=>r.i;
   const val={title:r=>name(i(r)).toLocaleLowerCase(),project:r=>r.p?name(r.p).toLocaleLowerCase():'',status:r=>PT_STATUSES.indexOf(i(r).status),when:r=>r.w?.date,due:r=>dueDateOf(i(r)),sched:r=>ocFirstScheduled(i(r)),
     after:r=>r.after[0]&&name(r.after[0]).toLocaleLowerCase(),next:r=>r.next[0]&&name(r.next[0]).toLocaleLowerCase(),subs:r=>r.subTotal?r.subDone/r.subTotal:null,tags:r=>inheritedTags(db,i(r))[0],done:r=>i(r).status==='Done'?i(r).doneAt:'',created:r=>i(r).createdAt,changed:r=>i(r).updatedAt}[key]
     ||(r=>fieldSort(col.field,boardValue(i(r),col.field.id)));
   return [...rows].sort((a,b)=>compare(val(a),val(b),dir)||(a.w?.date||'9').localeCompare(b.w?.date||'9')||name(a.i).localeCompare(name(b.i)));
 }
 function fieldSort(f,v){
   if(none(v))return null;
   if(f.type==='number')return v;if(f.type==='checkbox')return v?0:1;if(f.type==='date')return typeof v==='object'?v.from:v;
   if(f.type==='list'&&f.values?.includes(v))return f.values.indexOf(v);
   return boardValueText(f,v).toLocaleLowerCase();
 }
 function groupsOf(rows){
   if(st.group==='when')return PT_GROUPS.map(([key,label,tone])=>({key,label,tone,rows:rows.filter(r=>r.g===key)})).filter(g=>g.rows.length);
   if(st.group==='flat')return rows.length?[{key:'all',label:null,rows}]:[];
   const by=new Map();
   for(const r of rows){const p=st.group==='project',k=p?r.p?.id||'':r.i.status;if(!by.has(k))by.set(k,{key:st.group+'|'+k,label:p?(r.p?name(r.p):'No project'):k,order:p?(r.p?0:1):PT_STATUSES.indexOf(k),rows:[]});by.get(k).rows.push(r)}
   return [...by.values()].sort((a,b)=>a.order-b.order||a.label.localeCompare(b.label));
 }
 function toggleFold(id){if(st.shut.has(id))st.shut.delete(id);else st.shut.add(id);save();render()}
 // Structure: the rows nested as in the Outline. An item above them that isn't one of the rows is a faint row, a
 // Project with its progress.
 function structure(rows){
   const top={kids:new Map()},byId=new Map(rows.map(r=>[r.i.id,r])),node=(parent,i)=>{if(!parent.kids.has(i.id))parent.kids.set(i.id,{i,kids:new Map(),row:byId.get(i.id)||null});return parent.kids.get(i.id)};
   for(const r of rows){
     const chain=[r.i];for(let p=itemById(db,r.i.parentId);p&&!chain.includes(p);p=itemById(db,p.parentId))chain.unshift(p);
     let at=top;for(const i of chain)at=node(at,i);
   }
   st.outlineKeys=[];const collect=n=>{for(const k of n.kids.values())if(k.kids.size){st.outlineKeys.push('outline|'+k.i.id);collect(k)}};collect(top);
   const out=[],walk=(n,depth)=>{
     const kids=[...n.kids.values()],ctx=kids.filter(k=>!k.row).sort((a,b)=>name(a.i).localeCompare(name(b.i))),items=sorted(kids.filter(k=>k.row).map(k=>k.row)).map(r=>n.kids.get(r.i.id));
     for(const k of [...ctx,...items]){
       const id='outline|'+k.i.id,open=words().length>0||!st.shut.has(id),fold=k.kids.size?{open,id}:null;
       out.push(k.row?taskRow(k.row,{depth,outline:true,fold}):contextRow(k.i,depth,fold));if(open)walk(k,depth+1);
     }
   };
   walk(top,0);return out;
 }
 const twisty=fold=>fold?el('button',{type:'button',class:'ptTwisty',tabindex:'-1','aria-expanded':String(fold.open),'aria-label':fold.open?'Fold':'Unfold',onclick:e=>{e.stopPropagation();toggleFold(fold.id)}},fold.open?'▾':'▸'):el('span',{class:'ptTwisty'});
 function indent(node,depth){if(depth)node.style.setProperty('padding-left',depth*18+'px');return node}
 function contextRow(i,depth,fold){
   const p=isOutlineProject(i)?projectProgress(i):null;
   return el('div',{class:'ptRow ptContext',role:'group',tabindex:'0','data-pt-row':i.id,'aria-label':name(i),onclick:()=>showBeside(i.id),ondblclick:()=>openInEditor(i.id),oncontextmenu:e=>itemMenu(e,i)},
     el('span',{class:'ptMark',html:itemMarker(i)}),
     indent(el('div',{class:'ptMain1'},el('div',{class:'ptTitle'},twisty(fold),el('span',{class:'ptName'},name(i)),p?.total?el('span',{class:'ptRoll'},p.done+'/'+p.total):null)),depth));
 }

 // ---------- a row ----------
 const day=ds=>validDate(ds)?outlineRowDay(ds):'';
 function dateText(r){return r.i.status==='Done'&&validDate(r.i.doneAt)?'done '+day(r.i.doneAt).toLowerCase().replace(/ ([a-z])/,(m,c)=>' '+c.toUpperCase()):projectTaskDay(r.i,r.t)}
 // A chip that lists items in a small menu; a click on one shows it here, beside the list.
 function chip(cls,label,tip,list){
   return el('button',{type:'button',class:'ptChip '+cls,tabindex:'-1','data-tip':tip,onclick:e=>{e.stopPropagation();const r=e.currentTarget.getBoundingClientRect();
     DailyPlanner.popup(r.left,r.bottom+4,list.map(x=>[(finished(x)?'✓ ':'○ ')+name(x)+(itemWhen(x)?'  ·  '+projectTaskDay(x,today()):''),()=>showBeside(x.id)]),e.currentTarget)}},label);
 }
 const subsOpen=id=>st.allOpen?!st.subsShut.has(id):st.subs.has(id);
 function taskRow(r,{depth=0,sub=false,outline=false,fold=null}={}){
   const {i,p}=r,parent=itemById(db,i.parentId),where=!outline&&!sub&&parent&&parent.id!==p?.id?'↳ in '+name(parent):'';
   // A cell that can be changed here: a button; Enter or a click opens its editor.
   const cell=(cls,col,label,tip,edit)=>el('button',{type:'button',class:'ptEdit '+cls,tabindex:'-1','data-col':col,'data-tip':tip,onclick:e=>{e.stopPropagation();hideFormatTooltip();edit(e.currentTarget)}},label);
   const plain=(c,text,cls='')=>el('span',{class:'ptText'+(c.num?' num':'')+cls,'data-col':c.k},text);
   const value=(c,text,edit,tip='Click to change',cls='')=>cell('ptText'+(c.num?' num':'')+(text?cls:' none'),c.k,text||'—',(text?text+' · ':'')+tip,edit);
   const dates=a=>editDates(i,a),order=a=>{const q=a.getBoundingClientRect();DailyPlanner.popup(q.left,q.bottom+4,orderMenuActions(i),a)};
   const cells={
     project:()=>p?el('button',{type:'button',class:'ptProject',tabindex:'-1','data-col':'project','data-tip':'Open the Project',onclick:e=>{e.stopPropagation();openInEditor(p.id)}},name(p)):el('span',{class:'ptText none','data-col':'project'},'No project'),
     status:()=>cell('ptStatus'+(i.status==='Todo'||i.status==='Done'?' quiet':''),'status',i.status,'Status: click to change',a=>ocEditValue(i,'status',a,()=>focusRow(i.id,'status'))),
     when:()=>cell('ptWhen'+(r.late||r.warn&&!r.done?' late':'')+(dateText(r)?'':' none'),'when',(r.warn&&!r.done?'⚠ ':'')+(dateText(r)||'—'),(r.warn&&!r.done?r.warn.replace(/⚠ /g,'')+'\n':'')+'Due and Scheduled dates: click to change',dates),
     due:c=>value(c,day(dueDateOf(i)),dates,undefined,r.late&&dueDateOf(i)&&dueDateOf(i)<r.t?' late':''),
     sched:c=>{if(isRecurringTodo(i))return plain(c,'Repeats');const ds=[...(i.scheduledDates||[])].filter(validDate).sort();return value(c,ds.length?day(ds[0])+(ds.length>1?' +'+(ds.length-1):''):'',dates)},
     after:c=>value(c,r.after.map(name).join(', '),order),next:c=>value(c,r.next.map(name).join(', '),order),
     subs:c=>plain(c,r.subTotal?r.subDone+'/'+r.subTotal:''),tags:c=>plain(c,inheritedTags(db,i).map(t=>'#'+t).join(' ')),
     done:c=>plain(c,i.status==='Done'?day(i.doneAt):''),created:c=>plain(c,day(stampDay(i.createdAt))),changed:c=>plain(c,day(stampDay(i.updatedAt)))
   };
   const other=c=>{const f=c.field,v=boardValue(i,f.id);return value(c,none(v)?'':f.type==='date'&&typeof v==='string'?day(v):boardValueText(f,v),a=>editField(i,f,a))};
   const chips=[
     r.subTotal?(outline?el('span',{class:'ptChip sub','data-tip':r.subDone+' of '+r.subTotal+' Tasks inside done'},r.subDone+'/'+r.subTotal)
       :el('button',{type:'button',class:'ptChip sub',tabindex:'-1','aria-expanded':String(subsOpen(i.id)),'data-tip':r.subDone+' of '+r.subTotal+' Tasks inside done · show them here',onclick:e=>{e.stopPropagation();toggleSubs(i.id)}},(subsOpen(i.id)?'▾ ':'▸ ')+r.subDone+'/'+r.subTotal)):null,
     r.waits.length?chip('wait','⧗ after '+(r.waits.length===1?name(r.waits[0]):r.waits.length),'Comes after '+r.waits.map(name).join(', '),r.after):null,
     !r.done&&r.next.length?chip('next','→ '+r.next.length+' next','Comes before '+r.next.map(name).join(', '),r.next):null];
   const hosts=inlineTodoHosts(i.id).length;
   return el('div',{class:'ptRow'+(r.done?' isDone':'')+(sub?' sub':'')+(r.waits.length?' waiting':'')+(st.picked.has(i.id)?' picked':'')+(st.side===i.id?' beside':''),role:'group',tabindex:'0','data-pt-row':i.id,'aria-label':name(i),
     onmousedown:e=>{if(e.shiftKey)e.preventDefault()},onclick:e=>rowClick(e,i.id),ondblclick:()=>openInEditor(i.id),oncontextmenu:e=>rowMenu(e,i)},
     el('span',{class:'ptMark',html:itemMarker(i),onclick:e=>e.stopPropagation(),ondblclick:e=>e.stopPropagation()}),
     indent(el('div',{class:'ptMain1'},el('div',{class:'ptTitle'},outline?twisty(fold):null,el('span',{class:'ptName'},name(i)),
       hosts?el('button',{type:'button',class:'ptNote',tabindex:'-1','aria-label':'Show it in the note it is written in','data-tip':'Written in a note: show it there','data-shortcut':'Alt+I',onclick:e=>{e.stopPropagation();close();showInlineTodoInEditor(i.id)}},'≡'):null,
       el('button',{type:'button',class:'ptRename',tabindex:'-1','aria-label':'Rename '+name(i),'data-tip':'Rename','data-shortcut':'F2',onclick:e=>{e.stopPropagation();rename(i,e.currentTarget.closest('.ptRow').querySelector('.ptName'))}},'✎'),
       isMilestone(i)?el('span',{class:'ptTag'},'◆ '+weekLabel(i.milestone.targetWeek).replace(/ \d{4}$/,'')):null,isRecurringTodo(i)?el('span',{class:'ptTag','data-tip':'Repeats'},'↻'):null,chips),
       where?el('div',{class:'ptWhere'},where):null),depth),
     tb.shown.slice(1).map(c=>(cells[c.k]||other)(c)));
 }
 function toggleSubs(id){const set=st.allOpen?st.subsShut:st.subs;if(set.has(id))set.delete(id);else set.add(id);render()}
 const allShown=()=>st.group==='outline'?!st.outlineKeys.some(k=>st.shut.has(k)):st.allOpen;
 function expandAll(){
   const show=!allShown();
   if(st.group==='outline')for(const k of st.outlineKeys)if(show)st.shut.delete(k);else st.shut.add(k);
   else{st.allOpen=show;st.subs.clear();st.subsShut.clear()}
   save();render();
 }

 // ---------- editing in place ----------
 // A small box under a cell; Enter or Save keeps the change, Esc or a click elsewhere drops it.
 function popBox(anchor,content,{onSave,width=280,back}){
   closePop();
   const pop=el('form',{class:'ptPop',onsubmit:e=>{e.preventDefault();if(onSave()!==false)closePop(true)}},content,
     el('div',{class:'ptPopButtons'},el('button',{type:'button',onclick:()=>closePop(true)},'Cancel'),el('button',{type:'submit',class:'primary'},'Save')));
   document.body.append(pop);const r=anchor.getBoundingClientRect(),w=Math.min(width,innerWidth-16);
   pop.style.width=w+'px';pop.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+'px';
   pop.style.top=(r.bottom+4+pop.offsetHeight<=innerHeight?r.bottom+4:Math.max(8,r.top-4-pop.offsetHeight))+'px';
   const outside=e=>{if(!pop.contains(e.target)&&!e.target.closest?.('.toolbarDatePopup'))closePop()};
   document.addEventListener('pointerdown',outside,true);st.pop={pop,outside,back};
   pop.querySelector('input:not([type=date]),textarea')?.focus();pop.querySelector('input:not([type=date]),textarea')?.select?.();return pop;
 }
 function closePop(refocus=false){if(!st.pop)return;const {pop,outside,back}=st.pop;st.pop=null;document.removeEventListener('pointerdown',outside,true);document.querySelector('.toolbarDatePopup')?.dismiss?.();pop.remove();if(refocus)queueMicrotask(back)}
 function change(i,fn){if(editorIsOpen())syncModelFromRich();checkpoint();fn(i);touch(db,i);globalThis.render();if(editorIsOpen()&&selected===i.id)edit(i.id)}
 function rename(i,anchor){
   const input=el('input',{class:'field',value:i.title||'','aria-label':'Title'});
   popBox(anchor,[input],{width:360,back:()=>focusRow(i.id),onSave:()=>{const t=input.value.replace(/\s+/g,' ').trim();if(!t){input.focus();return false}if(t!==i.title)change(i,x=>{x.title=t})}});
 }
 function dateInput(label,value){
   const input=el('input',{type:'date',class:'field','aria-label':label,min:'1900-01-01',max:'2150-12-31'}),line=el('div',{class:'ptPopDate'},el('span',{class:'ptPopLabel'},label),input);
   input.value=value||'';const set=v=>()=>{input.value=v};
   line.append(el('div',{class:'ptPopQuick'},el('button',{type:'button',onclick:()=>set(today())()},'Today'),el('button',{type:'button',onclick:()=>set(whenShift(today(),1))()},'Tomorrow'),el('button',{type:'button',onclick:set('')},'None')));
   return {input,line,wrong:()=>!!line.querySelector('[aria-invalid=true]')};
 }
 function editDates(i,anchor){
   if(isRecurringTodo(i))return toast('A repeating Task’s dates are set in its Repeat settings.');
   const all=[...(i.scheduledDates||[])].filter(validDate).sort(),many=all.length>1,due=dateInput('Due date',dueDateOf(i)),sched=many?null:dateInput('Scheduled date',all[0]);
   const pop=popBox(anchor,[due.line,sched?sched.line:el('p',{class:'ptHint'},'Scheduled on '+all.length+' days: change those beside the list.')],{back:()=>focusRow(i.id,anchor.dataset.col),onSave:()=>{
     document.activeElement?.blur?.();if(due.wrong()||sched?.wrong())return false;
     const nd=due.input.value||null,ns=sched?sched.input.value||null:undefined;
     // Both in one Undo step; then the question about Tasks that come after it, once.
     const setSched=ns!==undefined&&ns!==(all[0]||null),setDue=nd!==(dueDateOf(i)||null);if(!setSched&&!setDue)return;
     const ask=orderDateWatch([i.id]);change(i,x=>{if(setDue){if(nd)x.dueDate=nd;else delete x.dueDate}if(setSched)x.scheduledDates=ns?[ns]:[]});ask();
   }});
   pop.querySelectorAll('input[type=date]').forEach(n=>dayFirstField(n,{popup:true}));pop.querySelector('.dayFirstText')?.focus();
 }
 // One of your own fields (Settings → Board), changed in its column.
 function editField(i,f,anchor){
   const v=boardValue(i,f.id),back=()=>focusRow(i.id,'f:'+f.id),put=x=>{change(i,it=>setBoardValue(it,f.id,x))};
   if(f.type==='checkbox'){put(!v);queueMicrotask(back);return}
   if(f.type==='list'&&f.values?.length)return ocEditValue(i,'f:'+f.id,anchor,back);
   if(f.type==='date'&&v&&typeof v==='object')return openBoardValuesDialog(i);
   if(f.type==='date'){const d=dateInput(f.name,v);const pop=popBox(anchor,[d.line],{back,onSave:()=>{document.activeElement?.blur?.();if(d.wrong())return false;if((d.input.value||undefined)!==v)put(d.input.value||undefined)}});dayFirstField(d.input,{popup:true});pop.querySelector('.dayFirstText')?.focus();return}
   const several=f.type==='several',was=several?(v||[]).join(', '):none(v)?'':String(v),input=el('input',{class:'field',value:was,'aria-label':f.name,placeholder:several?'Values, separated by commas':''});
   const known=several?[...new Set([...(f.values||[]),...activeItems(db).flatMap(x=>boardValue(x,f.id)||[])])].slice(0,20):[],split=()=>input.value.split(',').map(s=>s.trim()).filter(Boolean);
   popBox(anchor,[el('label',{class:'ptPopLabel'},f.name,input),known.length?el('div',{class:'ptPopQuick'},known.map(k=>el('button',{type:'button',onclick:()=>{const now=split();input.value=(now.includes(k)?now.filter(x=>x!==k):[...now,k]).join(', ');input.focus()}},k))):null],{back,onSave:()=>{
     if(input.value===was)return;const t=input.value.trim();
     if(f.type==='number'&&t&&!Number.isFinite(Number(t.replace(',','.')))){toast('“'+t+'” is not a number.');input.focus();return false}
     put(several?split():t);
   }});
 }

 // ---------- choosing rows ----------
 const rowIds=()=>[...body.querySelectorAll('.ptRow:not(.ptContext)')].map(r=>r.dataset.ptRow);
 function rowClick(e,id){
   if(e.metaKey||e.ctrlKey||e.shiftKey){
     if(e.shiftKey){const ids=rowIds(),a=ids.indexOf(st.anchor||st.side||id),b=ids.indexOf(id);for(const x of ids.slice(Math.min(a<0?b:a,b),Math.max(a,b)+1))st.picked.add(x)}
     else{if(!st.picked.size&&st.side)st.picked.add(st.side);if(st.picked.has(id))st.picked.delete(id);else st.picked.add(id);st.anchor=id}
     paintPicked();focusRow(id);return;
   }
   if(e.target.closest('button'))return;
   st.picked.clear();st.anchor=id;paintPicked();showBeside(id);
 }
 function paintPicked(){for(const r of body.querySelectorAll('.ptRow')){r.classList.toggle('picked',st.picked.has(r.dataset.ptRow));r.classList.toggle('beside',r.dataset.ptRow===st.side)}paintSum()}
 function rowMenu(e,i){
   if(e.target.closest('.itemMarker'))return;
   if(st.picked.size>1&&st.picked.has(i.id)){
     // The Outline's menu for several items works on its selection.
     selected=i.id;multiSelected=new Set(st.picked);if(outlineGroupMenu(e,rowIds().filter((id,n,l)=>st.picked.has(id)&&l.indexOf(id)===n),e.currentTarget))return;
   }
   itemMenu(e,i,{returnFocus:e.currentTarget});
 }
 function focusRow(id,col=null){
   const row=body.querySelector(`.ptRow[data-pt-row="${CSS.escape(id)}"]`);if(!row){root.focus({preventScroll:true});return}
   (col&&row.querySelector(`button[data-col="${CSS.escape(col)}"]`)||row).focus({preventScroll:true});
 }

 // ---------- a Task beside the list ----------
 function showBeside(id){
   const i=itemById(db,id);if(!i)return;
   if(editorIsOpen())syncModelFromRich();
   selected=id;multiSelected.clear();if(editorIsOpen())edit(id,{keepSearch:true});paintOutlineSelection();
   st.side=id;sideDrawn='';paintSide();paintPicked();focusRow(id);body.querySelector('.ptRow.beside')?.scrollIntoView({block:'nearest'});
 }
 function hideBeside(){const id=st.side;st.side=null;paintSide();paintPicked();if(id)focusRow(id)}
 function paintSide(){
   const i=st.side&&itemById(db,st.side)&&!itemById(db,st.side).archived?itemById(db,st.side):null;if(!i)st.side=null;
   side.hidden=!i;box.classList.toggle('hasSide',!!i);if(!i){sideBox.replaceChildren();sideDrawn='';return}
   const key=JSON.stringify([i.id,itemPanelTab,db.updatedAt,i.updatedAt,i.status]);if(key===sideDrawn)return;
   // Someone is typing here: drawn again once they leave the field.
   if(sideDrawn.startsWith('["'+i.id+'"')&&sideBox.contains(document.activeElement)&&isTextEntry(document.activeElement))return;
   sideTabs.replaceChildren(...ITEM_PANEL_TABS.map(([k,label])=>el('button',{type:'button',role:'tab','aria-selected':String(k===itemPanelTab),tabindex:k===itemPanelTab?'0':'-1',onclick:()=>{setItemPanelTab(k);sideDrawn='';paintSide()}},label)),
     el('button',{type:'button',class:'ptSideClose','aria-label':'Close the Task','data-tip':'Close the Task','data-shortcut':'Escape',onclick:hideBeside},'×'));
   const scroll=side.querySelector('.itemPanelScroll'),same=sideBox.dataset.item===i.id,y=scroll.scrollTop;
   sideBox.dataset.item=i.id;fillItemPanel(sideBox,i);scroll.scrollTop=same?y:0;sideDrawn=key;
 }
 side.addEventListener('focusout',()=>setTimeout(()=>{if(isOpen())paintSide()}));
 function openInEditor(id){if(!itemById(db,id))return;close();openSelectedInFullEditor(id)}

 // ---------- the head ----------
 let search=null,sum=null,filterButton=null,expandButton=null,open=0,late=0;
 function select(label,options,value,onPick){const s=el('select',{class:'ptSelect','aria-label':label,onchange:e=>onPick(e.target.value)},options.map(([k,l])=>el('option',{value:k},l)));s.value=value;return s}
 function paintHead(){
   const list=projects();if(st.project!=='*'&&st.project!==''&&!list.some(p=>p.id===st.project)){st.project='*';save()}
   const had=head.contains(document.activeElement)?document.activeElement:null,key=had?.dataset.pt||(had===search?'search':'');
   if(!search)search=el('input',{type:'search',class:'ptSearch',placeholder:'Search','aria-label':'Search these Tasks','data-pt':'search','data-tip':'Search these Tasks','data-shortcut':'/',oninput:()=>{st.words=search.value;render()}});
   const n=filterCount(),sel=(k,node)=>{node.dataset.pt=k;return node};
   filterButton=el('button',{type:'button',class:'ptButton'+(n?' on':''),'data-pt':'filter','aria-expanded':String(st.filterOpen),'data-tip':n?n+(n===1?' filter is on':' filters are on'):'Filter','data-shortcut':'Alt+Shift+F',onclick:()=>{st.filterOpen=!st.filterOpen;paintFilters();filterButton.setAttribute('aria-expanded',String(st.filterOpen))}},'Filter'+(n?' · '+n:''));
   expandButton=el('button',{type:'button',class:'ptButton','data-pt':'expand',hidden:true,onclick:expandAll});sum=el('span',{class:'ptSum'});
   head.replaceChildren(el('h2',{},'Project tasks'),
     sel('project',select('Project',[['*','All projects'],...list.map(p=>[p.id,name(p)]),['','No project']],st.project,v=>{st.project=v;save();render()})),filterButton,search,sum,el('span',{class:'ptSpace'}),expandButton,
     sel('group',select('Group by',PT_GROUP_BY.map(([k,l])=>[k,'Group: '+l]),st.group,v=>{st.group=v;save();render()})),
     el('button',{type:'button',class:'ptIcon','data-pt':'full','aria-pressed':String(st.full),'aria-label':st.full?'Exit full screen':'Full screen','data-tip':st.full?'Exit full screen':'Full screen',onclick:()=>{st.full=!st.full;save();render()}},st.full?'⤡':'⤢'),
     el('button',{type:'button',class:'ptIcon','data-pt':'close','aria-label':'Close','data-tip':'Close','data-shortcut':'Alt+6',onclick:close},'×'));
   if(key)head.querySelector(`[data-pt="${key}"]`)?.focus({preventScroll:true});
 }
 function paintSum(){if(!sum)return;sum.replaceChildren(st.picked.size>1?st.picked.size+' selected':open+' open',...(st.picked.size>1||!late?[]:[' · ',el('span',{class:'late'},late+' late')]))}
 function setFilter(fn){const f=JSON.parse(JSON.stringify(st.filter));fn(f);st.filter=cleanFilter(f);save();render()}
 // Saved filters: the filter and the Project under a name, on this computer.
 const SAVED=PT_KEY+'-filters',savedFilters=()=>{const l=read(SAVED,[]);return Array.isArray(l)?l.filter(s=>s&&typeof s.name==='string'&&s.filter):[]};
 const isNow=s=>JSON.stringify(cleanFilter(s.filter))===JSON.stringify(cleanFilter(st.filter))&&(s.project??'*')===st.project;
 function paintFilters(){
   filterRow.hidden=!st.filterOpen;if(!st.filterOpen){filterRow.replaceChildren();return}
   const f=st.filter,at=filterRow.contains(document.activeElement)?document.activeElement.dataset.chip:null;
   const chipOf=(key,label,on,fn)=>el('button',{type:'button',class:'ptFilterChip'+(on?' on':''),'aria-pressed':String(!!on),'data-chip':key,onclick:()=>setFilter(fn)},label);
   const one=(k,v,label)=>chipOf(k+':'+v,label,f[k]===v,x=>{if(x[k]===v)delete x[k];else x[k]=v});
   const part=(label,...chips)=>el('div',{class:'ptFilterPart'},el('b',{},label),chips),list=savedFilters();
   filterRow.replaceChildren(...[
     list.length?part('Saved',list.map(s=>el('span',{class:'ptSaved'},el('button',{type:'button',class:'ptFilterChip'+(isNow(s)?' on':''),'aria-pressed':String(isNow(s)),'data-chip':'s:'+s.name,onclick:()=>{st.filter=cleanFilter(s.filter);const p=s.project??'*';st.project=p==='*'||p===''||projects().some(x=>x.id===p)?p:'*';save();render()}},s.name),
       el('button',{type:'button',class:'ptSavedX','aria-label':'Remove the saved filter '+s.name,onclick:()=>{store(SAVED,savedFilters().filter(x=>x.name!==s.name));paintFilters()}},'×')))):null,
     part('Status',PT_STATUSES.filter(s=>s!=='Cancelled').map(s=>chipOf('status:'+s,s,f.status?.includes(s),x=>{const on=x.status?.includes(s);x.status=on?x.status.filter(y=>y!==s):[...(x.status||[]),s];if(!on&&PT_OFF.includes(s))delete x.hideInactive}))),
     part('Date',PT_DATES.map(([v,l])=>one('date',v,l))),
     part('Only',one('wait','ready','Ready to start'),one('wait','waiting','Waiting'),chipOf('ms','Milestones',f.ms,x=>{x.ms=!x.ms})),
     part('Hide',chipOf('hideInactive','Done and on hold',f.hideInactive,x=>{x.hideInactive=!x.hideInactive;if(x.hideInactive)x.status=(x.status||[]).filter(s=>!PT_OFF.includes(s))}),chipOf('hideRepeating','Repeating',f.hideRepeating,x=>{x.hideRepeating=!x.hideRepeating})),
     el('div',{class:'ptFilterPart ptFilterEnd'},filterCount()?el('button',{type:'button',class:'ptLink',onclick:()=>{st.filter={};save();render()}},'Clear all'):null,
       filterCount()&&!list.some(isNow)?el('button',{type:'button',class:'ptLink',onclick:saveFilter},'Save this filter…'):null)].filter(Boolean));
   if(at)filterRow.querySelector(`[data-chip="${CSS.escape(at)}"]`)?.focus({preventScroll:true});
 }
 function saveFilter(){
   DailyPlanner.form('Save this filter',[['name','Name','text','']],v=>{const n=v.name.trim();if(!n)throw Error('Enter a name.');
     store(SAVED,[...savedFilters().filter(s=>s.name.toLowerCase()!==n.toLowerCase()),{name:n,filter:st.filter,project:st.project}]);paintFilters()});
 }

 // ---------- drawing ----------
 function render(){if(!isOpen())return;if(!db){close();return}withLookups(draw)}
 function draw(){
   const active=document.activeElement,row=body.contains(active)?active.closest('.ptRow'):null,colFocus=body.contains(active)&&active.closest('.ptCols')?(active.dataset.col||'+'):null;
   const at=row?{id:row.dataset.ptRow,n:[...body.querySelectorAll('.ptRow')].indexOf(row),col:active!==row?active.dataset.col||null:null,marker:!!active.closest('.itemMarker')}:null,top=body.scrollTop,left=body.scrollLeft;
   paintHead();
   const all=allRows(),list=words(),rows=all.filter(r=>passes(r)&&(!list.length||found(r,list)));
   open=rows.filter(r=>!r.done).length;late=rows.filter(r=>r.late).length;
   tb=table(rows);applyWidths();
   const parts=[el('div',{class:'ptCols'},el('span'),tb.shown.map(heading),el('button',{type:'button',class:'ptAddCol','aria-label':'Add or hide columns','data-tip':'Add or hide columns','aria-haspopup':'listbox',onclick:e=>{hideFormatTooltip();document.querySelector('.ptColumnsMenu')?ocCloseMenu():chooseColumns(e.currentTarget)}},'+'))];
   let subs=false;
   if(st.group==='outline')parts.push(...structure(rows));
   else for(const g of groupsOf(rows)){
     const isShown=g.label===null||list.length>0||!st.shut.has(g.key);
     if(g.label!==null)parts.push(el('button',{type:'button',class:'ptGroup'+(g.tone?' '+g.tone:''),'aria-expanded':String(isShown),'data-group':g.key,onclick:()=>{toggleFold(g.key);body.querySelector(`.ptGroup[data-group="${CSS.escape(g.key)}"]`)?.focus({preventScroll:true})}},el('span',{class:'ptTwisty'},isShown?'▾':'▸'),g.label+' · '+g.rows.length));
     if(g.key==='1-overdue'&&g.label!==null)parts.at(-1).oncontextmenu=e=>lateHeadMenu(e,g.rows.map(r=>r.i.id));
     for(const r of isShown?sorted(g.rows):[]){
       parts.push(taskRow(r));if(r.subTotal)subs=true;
       if(r.subTotal&&subsOpen(r.i.id))for(const s of inside(r.i))parts.push(taskRow(rowOf(s.i,r.p,r.t),{depth:s.depth,sub:true}));
     }
   }
   if(!rows.length)parts.splice(0,parts.length,el('p',{class:'ptEmpty'},all.length?(list.length?'Nothing matches “'+st.words.trim()+'”.':'The filter hides every Task here.')
     :st.project==='*'&&!projects().length?'No open Projects. Mark an item as a Project to see its Tasks here.':'No Tasks to do here.'));
   expandButton.hidden=!(st.group==='outline'?st.outlineKeys.length&&rows.length:subs);
   const shown=allShown();expandButton.textContent=shown?'Collapse all':'Expand all';expandButton.dataset.tip=st.group==='outline'?(shown?'Fold everything':'Unfold everything'):(shown?'Hide the Tasks inside Tasks':'Show the Tasks inside Tasks');expandButton.dataset.shortcut='Alt+Shift+E';
   box.classList.toggle('full',st.full);root.classList.toggle('full',st.full);
   for(const id of [...st.picked])if(!itemById(db,id))st.picked.delete(id);
   body.replaceChildren(...parts);body.scrollTop=top;body.scrollLeft=left;paintFilters();paintSide();paintPicked();
   if(colFocus)body.querySelector(colFocus==='+'?'.ptAddCol':`.ptCol[data-col="${CSS.escape(colFocus)}"]`)?.focus({preventScroll:true});
   if(at){
     const now=[...body.querySelectorAll('.ptRow')],to=now.find((r,n)=>r.dataset.ptRow===at.id&&n===at.n)||now.find(r=>r.dataset.ptRow===at.id)||now[Math.min(at.n,now.length-1)];
     if(to)(at.marker&&to.dataset.ptRow===at.id&&to.querySelector('.itemMarker')||at.col&&to.querySelector(`button[data-col="${CSS.escape(at.col)}"]`)||to).focus({preventScroll:true});else root.focus({preventScroll:true});
   }
 }
 // A change anywhere draws the list again; a Task just finished stays for the Outline's two seconds.
 let timer=0,again=0;
 function refresh(){
   if(!isOpen())return;clearTimeout(timer);
   timer=setTimeout(()=>{if(!isOpen())return;render();clearTimeout(again);if(completionGrace.size)again=setTimeout(refresh,2300)},30);
 }
 function show(){
   if(!db){toast('Open or create a library first.');return}
   if(isOpen())return;if($('modalbg').classList.contains('open'))closeModalShell();
   returnFocus=document.activeElement;if(editorIsOpen())syncModelFromRich();
   root.hidden=false;st.picked.clear();st.side=null;st.anchor=null;render();root.focus({preventScroll:true});
 }
 function close(){
   if(!isOpen())return;closePop();ocCloseMenu();hideFormatTooltip();root.hidden=true;st.side=null;st.filterOpen=false;st.words='';if(search)search.value='';body.replaceChildren();sideBox.replaceChildren();
   if(returnFocus?.isConnected)returnFocus.focus?.({preventScroll:true});returnFocus=null;
 }

 // ---------- keys ----------
 // Called before the app's own keys (app.html) while the window is open; true: done with it.
 function onKey(e){
   if(!isOpen()||e.isComposing||$('modalbg').classList.contains('open')||document.querySelector('dialog[open],.planMenu,.ocMenu,.toolbarDatePopup,.orderMenu'))return;
   if(e.key==='Escape'&&st.dragCancel){st.dragCancel(e);if(e.defaultPrevented)return}
   const stop=()=>{e.preventDefault();e.stopImmediatePropagation()};
   if(e.key==='Escape'){
     stop();
     if(st.pop)closePop(true);else if(document.activeElement===search&&search.value){search.value='';st.words='';render()}
     else if(st.picked.size){st.picked.clear();paintPicked()}else if(st.side)hideBeside();
     else if(st.filterOpen){st.filterOpen=false;paintFilters();filterButton.setAttribute('aria-expanded','false');filterButton.focus()}else close();
     return;
   }
   if(st.pop?.pop.contains(e.target))return;
   // Tab stays inside the window (the Calendar behind it has its own Tab).
   if(e.key==='Tab'&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
     e.stopImmediatePropagation();const now=document.activeElement,list=[...root.querySelectorAll('button,input,select,textarea,[tabindex]')].filter(n=>n.tabIndex>=0&&!n.disabled&&n.getClientRects().length),a=list[0],z=list.at(-1);
     const to=!root.contains(now)?a:e.shiftKey&&(now===a||now===root)?z:!e.shiftKey&&now===z?a:null;if(to){e.preventDefault();to.focus()}return;
   }
   const mod=IS_MAC?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey,plain=!e.metaKey&&!e.ctrlKey&&!e.altKey,typing=isTextEntry(e.target)||e.target.matches?.('select');
   if(mod&&!e.altKey&&!e.shiftKey&&e.code==='KeyF'){stop();if(!e.repeat){search.focus();search.select()}return}
   if(e.altKey&&e.shiftKey&&!e.metaKey&&!e.ctrlKey&&!typing){
     const run={KeyE:expandAll,KeyF:()=>filterButton.click(),KeyD:()=>setFilter(x=>{x.hideInactive=!x.hideInactive;if(x.hideInactive)x.status=(x.status||[]).filter(s=>!PT_OFF.includes(s))}),KeyR:()=>setFilter(x=>{x.hideRepeating=!x.hideRepeating})}[e.code];
     if(run){stop();if(!e.repeat)run()}else e.stopImmediatePropagation();return;
   }
   if(typing){if(e.target===search&&plain&&['Enter','ArrowDown'].includes(e.key)){stop();body.querySelector('.ptRow')?.focus()}return}
   if(e.key==='/'&&plain){stop();search.focus();search.select();return}
   if(side.contains(e.target))return;
   const row=e.target.closest?.('.ptRow')||null,id=row?.dataset.ptRow||st.side,i=id?itemById(db,id):null;
   if(plain&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)&&!head.contains(e.target)&&!filterRow.contains(e.target)){
     stop();const rows=[...body.querySelectorAll('.ptRow')];if(!rows.length)return;
     const now=row?rows.indexOf(row):rows.findIndex(r=>r.dataset.ptRow===st.side),n=e.key==='Home'?0:e.key==='End'?rows.length-1:now<0?0:Math.max(0,Math.min(rows.length-1,now+(e.key==='ArrowDown'?1:-1)));
     // From a cell the arrow keys stay in its column; with a Task open beside the list, it follows.
     const col=row&&e.target!==row?e.target.dataset?.col:null,to=rows[n],into=col&&to.querySelector(`button[data-col="${CSS.escape(col)}"]`);
     if(st.side&&!col)showBeside(to.dataset.ptRow);const live=body.querySelectorAll('.ptRow')[n];(into&&into.isConnected?into:live).focus({preventScroll:true});live.scrollIntoView({block:'nearest'});return;
   }
   if(row&&plain&&['ArrowLeft','ArrowRight'].includes(e.key)){
     stop();const twist=e.target===row?row.querySelector('button.ptTwisty,.ptChip.sub[aria-expanded]'):null,openNow=twist?.getAttribute('aria-expanded')==='true';
     if(twist&&openNow!==(e.key==='ArrowRight')){twist.click();focusRow(id);return}
     const cells=[row,...row.querySelectorAll('button[data-col]')],at=cells.indexOf(e.target);cells[Math.max(0,Math.min(cells.length-1,at+(e.key==='ArrowRight'?1:-1)))].focus({preventScroll:true});return;
   }
   if(i&&(row?e.target===row:document.activeElement===root)){
     const done=()=>{if(isTask(i))applyTodoStatus(i,toggledTodoStatus(i))};
     if(e.key==='Enter'&&plain){stop();if(!e.repeat)e.shiftKey?openInEditor(id):showBeside(id);return}
     if(e.key===' '&&plain||e.key==='Enter'&&mod&&!e.shiftKey&&!e.altKey){stop();if(!e.repeat)done();return}
     if(e.key==='F2'&&plain){stop();if(row)rename(i,row.querySelector('.ptName'));return}
     if((e.key==='ContextMenu'||e.key==='F10'&&e.shiftKey)&&row){stop();const r=row.getBoundingClientRect();itemMenu({clientX:r.left+40,clientY:r.bottom,preventDefault(){},stopPropagation(){}},i,{returnFocus:row});return}
   }
   if(i&&mod&&!e.shiftKey&&['ArrowLeft','ArrowRight'].includes(e.key)){stop();if(e.key==='ArrowLeft')selectAndReveal(id);else if(relevantCalendarDate(i)){close();selected=id;showItemInCalendar(i)}else toast('This Task has no date yet.');return}
   if(i&&mod&&e.altKey&&!e.shiftKey&&e.code==='KeyA'){stop();chooseOrder(id,true);return}
   if(i&&e.altKey&&plain===false&&!mod&&!e.shiftKey&&e.code==='KeyI'&&inlineTodoHosts(id).length){stop();close();showInlineTodoInEditor(id);return}
   // Keys that work everywhere pass (views, Quick Open, save, undo, text size, settings, the menu's full screen);
   // the Outline's own (delete, move, new item) must not act on what is behind this window.
   const everywhere=/^Digit[1-6]$/.test(e.code)&&(modAltHeld(e)||e.altKey&&!mod&&!e.shiftKey)||mod&&!e.altKey&&(e.code==='Digit0'||['KeyK','KeyS','KeyZ','KeyY','KeyO','Comma','Equal','Minus','NumpadAdd','NumpadSubtract','KeyC','KeyQ','KeyW','KeyH','KeyM'].includes(e.code)&&!(e.code==='KeyC'&&e.shiftKey));
   if(everywhere||['Shift','Meta','Control','Alt'].includes(e.key))return;
   if(['Enter',' '].includes(e.key)&&e.target.closest?.('button,.itemMarker,select'))return;
   // Backspace would leave the page in some browsers.
   if(e.key==='Backspace')e.preventDefault();
   e.stopImmediatePropagation();
 }
 // With Mod or Shift a click chooses the row, also on a cell that can be changed.
 body.addEventListener('click',e=>{
   const row=(e.metaKey||e.ctrlKey||e.shiftKey)&&e.detail&&!e.target.closest('.itemMarker')&&e.target.closest('.ptRow:not(.ptContext)');
   if(row){e.preventDefault();e.stopPropagation();rowClick(e,row.dataset.ptRow)}
 },true);
 root.addEventListener('mousedown',e=>{if(e.target===root){e.preventDefault();close()}});
 return {show,close,toggle:()=>isOpen()?close():show(),refresh,render,onKey,repaintSide:()=>{if(isOpen()){sideDrawn='';paintSide()}},get isOpen(){return isOpen()},state:st};
})();

// The list follows every change, and gives way when you go to an item, a view or another pane.
for(const [key,after] of [['markDirty',()=>ProjectTasks.refresh()],['render',()=>ProjectTasks.refresh()]]){const base=window[key];window[key]=function(...a){const r=base.apply(this,a);after();return r}}
for(const key of ['openSelectedInFullEditor','selectAndReveal','showItemInCalendar','showItemInPlanner','focusAppArea','setView']){const base=window[key];if(typeof base==='function')window[key]=function(...a){ProjectTasks.close();return base.apply(this,a)}}
{const base=itemPanelRepaint;itemPanelRepaint=function(...a){const r=base.apply(this,a);ProjectTasks.repaintSide();return r}}
