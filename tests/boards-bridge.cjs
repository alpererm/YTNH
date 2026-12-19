// The translator between the library and a Boards document (boards-bridge.js): items become cards with their
// values, "comes before" links become arrows; changes made on the Boards side come back into the items as one
// Undo step, and building again gives the same document.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const r=await page.evaluate(()=>{
  autosaveEnabled=false;installDatabase(createEmptyDatabase());
  const M=BoardModel,out={};
  db.boardFields=[{id:'fprio',name:'Priority',type:'list',values:['High','Low']}];
  const p=createItem(db,'Note');p.title='Project';p.boardViews={active:'v9',list:[{id:'v9',name:'Status × Week',x:'status',y:'scheduled-week',show:['fprio']}]};
  const h=createItem(db,'Note',p.id);h.title='Section';h.heading=true;
  const a=createItem(db,'Todo',h.id);a.title='Install valves';a.scheduledDates=['2026-12-21','2026-12-22'];a.dueDate='2026-12-30';a.explicitTags=['site'];a.content='Check #urgent';setBoardValue(a,'fprio','High');
  const b=createItem(db,'Todo',p.id);b.title='Order valves';b.precedes=[a.id];b.arrowLabels={[a.id]:'needs'};
  const c=createItem(db,'Note',p.id);c.title='Notes from the call';
  const x=createItem(db,'Todo',p.id);x.title='Old';a.precedes=[x.id];x.archived=true;
  render();
  const ids={p:p.id,h:h.id,a:a.id,b:b.id,c:c.id,x:x.id};
  // ---- build ----
  const doc=BoardsBridge.build(p.id),card=id=>doc.cards.find(k=>k.id===id);
  out.board=doc.board;out.headingCard=!!card(h.id);out.archivedCard=!!card(x.id);
  out.a={parent:card(a.id).parent,kind:card(a.id).kind,status:card(a.id).values['todo-status'],sched:card(a.id).values['todo-scheduled'],due:card(a.id).values['todo-due'],tags:card(a.id).values.tags,prio:card(a.id).values.fprio};
  out.c={kind:card(c.id).kind||null};
  out.arrows=doc.connections.map(k=>[k.from===b.id?'b':k.from,k.to===a.id?'a':k.to,k.type,k.label||'']);
  out.view={x:doc.views[0].x,y:doc.views[0].y,labels:doc.views[0].labels,active:doc.activeView};
  // ---- nothing changed: no Undo step ----
  const undoBefore=undoStack.length;
  out.noChange=BoardsBridge.apply(doc,JSON.parse(JSON.stringify(doc))).changed;out.undoSame=undoStack.length===undoBefore;
  // ---- changes on the Boards side ----
  const next=JSON.parse(JSON.stringify(doc)),nc=id=>next.cards.find(k=>k.id===id);
  nc(a.id).values.title='Install the valves';
  nc(a.id).values['todo-status']='Done';
  nc(a.id).values['todo-scheduled']=['2026-12-28'];
  nc(a.id).values.tags=['urgent'];                 // "site" taken off; "urgent" is written in the text
  nc(a.id).values.fprio='Low';
  delete nc(a.id).parent;                         // moved to the top level
  next.cards=next.cards.filter(k=>k.id!==c.id);   // deleted
  const made=M.addCard(next,{title:'Pressure test'});made.kind='todo';made.values['todo-status']='Todo';made.parent=p.id;
  M.addConnection(next,a.id,made.id,'before');
  M.addConnection(next,b.id,made.id,'relates');
  const k=next.connections.find(k=>k.from===b.id&&k.to===a.id);k.label='after the order';k.toSide='l';
  next.properties.push(M.createProperty('Crew','text',{id:'pcrew',values:['North','South']}));
  nc(b.id).values.pcrew='North';
  next.views[0].labels=['todo-due'];
  const res=BoardsBridge.apply(doc,M.validate(next));
  const A=itemById(db,a.id),B=itemById(db,b.id),N=itemById(db,made.id);
  out.res={changed:res.changed,created:res.created.length,deleted:res.deleted.length,undo:undoStack.length-undoBefore};
  out.A={title:A.title,status:A.status,sched:A.scheduledDates,tags:A.explicitTags,prio:boardValue(A,'fprio'),parent:A.parentId};
  out.C=!!itemById(db,c.id)?.archived;
  out.N=N&&{type:N.type,title:N.title,parent:N.parentId===p.id};
  out.links={aPrecedes:A.precedes,label:B.arrowLabels?.[a.id],side:B.arrowMeta?.[a.id]?.toSide,relates:(db.boardsData.arrows||[]).map(z=>[z.from===b.id,z.to===made.id,z.type])};
  out.crew={field:boardFields().find(f=>f.id==='pcrew'),value:boardValue(B,'pcrew')};
  out.views=itemById(db,p.id).boardsViews?.views?.[0]?.labels;
  // ---- building again gives what Boards had ----
  const again=BoardsBridge.build(p.id),strip=d=>({cards:d.cards.map(c=>({id:c.id,kind:c.kind,parent:c.parent,values:Object.fromEntries(Object.entries(c.values).sort(([x],[y])=>x.localeCompare(y)))})).sort((a,b)=>a.id.localeCompare(b.id)),conns:d.connections.map(k=>({id:k.id,from:k.from,to:k.to,type:k.type,label:k.label,toSide:k.toSide})).sort((a,b)=>a.id.localeCompare(b.id)),views:d.views});
  const want=strip(M.validate(next)),got=strip(again);
  out.roundCards=JSON.stringify(got.cards)===JSON.stringify(want.cards)||{got:got.cards.filter((c,i)=>JSON.stringify(c)!==JSON.stringify(want.cards[i])),want:want.cards.filter((c,i)=>JSON.stringify(c)!==JSON.stringify(got.cards[i]))};
  out.roundConns=JSON.stringify(got.conns)===JSON.stringify(want.conns)||{got:got.conns,want:want.conns};
  out.roundViews=JSON.stringify(got.views)===JSON.stringify(want.views);
  // ---- one Undo takes it all back ----
  undo();
  const A2=itemById(db,a.id);
  out.undone={title:A2.title,status:A2.status,parent:A2.parentId===h.id,c:!itemById(db,c.id)?.archived,n:!itemById(db,made.id),field:!boardFields().some(f=>f.id==='pcrew'),arrows:!(db.boardsData?.arrows||[]).length};
  return out;
 });
 const ok=(v,msg)=>assert.ok(v,msg+': '+JSON.stringify(r,null,1).slice(0,3000));
 assert.equal(r.board,r.board);ok(r.board,'opens the project’s board');
 assert.equal(r.headingCard,false,'headings are not cards');assert.equal(r.archivedCard,false,'archived items are not cards');
 ok(r.a.parent&&r.a.kind==='todo'&&r.a.status==='Todo','the Todo sits on the project (its heading steps aside)');
 assert.deepEqual(r.a.sched,['2026-12-21','2026-12-22']);assert.equal(r.a.due,'2026-12-30');
 assert.deepEqual([...r.a.tags].sort(),['site','urgent']);assert.equal(r.a.prio,'High');
 assert.equal(r.c.kind,null,'a Note is a note card');
 assert.deepEqual(r.arrows,[['b','a','before','needs']],'the link is an arrow with its text; the one to the archived item is left out');
 ok(r.view.x==='todo-status'&&r.view.y==='todo-scheduled'&&r.view.active==='v9','the board’s old view comes along');
 assert.deepEqual(r.view.labels,['fprio']);
 assert.equal(r.noChange,false);assert.ok(r.undoSame,'no Undo step when nothing changed');
 assert.deepEqual(r.res,{changed:true,created:1,deleted:1,undo:1},'one Undo step');
 assert.deepEqual(r.A,{title:'Install the valves',status:'Done',sched:['2026-12-28'],tags:[],prio:'Low',parent:null});
 assert.equal(r.C,true,'the deleted card’s item is in Recently deleted');
 assert.deepEqual(r.N,{type:'Todo',title:'Pressure test',parent:true});
 ok(r.links.aPrecedes?.length===2,'the arrow from A is a link, and the one to the archived item stays');
 assert.equal(r.links.label,'after the order');assert.equal(r.links.side,'l');
 assert.deepEqual(r.links.relates,[[true,true,'relates']],'a Relates to arrow is kept for the board only');
 ok(r.crew.field?.type==='list'&&r.crew.value==='North','a new property is a board field');
 assert.deepEqual(r.views,['todo-due'],'the view is saved on the project');
 assert.equal(r.roundCards,true,'cards round trip: '+JSON.stringify(r.roundCards).slice(0,1500));
 assert.equal(r.roundConns,true,'arrows round trip: '+JSON.stringify(r.roundConns).slice(0,1500));
 assert.equal(r.roundViews,true,'views round trip');
 assert.deepEqual(r.undone,{title:'Install valves',status:'Todo',parent:true,c:true,n:true,field:true,arrows:true});
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
