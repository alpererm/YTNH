// What the Board stores beyond item values survives writing into the library, saving and opening it again:
// a card's own "show on card", a card on other boards, hidden cards, text sizes, arrow types and Relates to
// arrows with text, property colours (a removed one stays removed), date grouping, defaults, the status
// before Done and the day a todo was done. The board's own notes are not kept (YTNH keeps notes in items).
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const r=await page.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());
  const p=createItem(db,'Note');p.title='P';const a=createItem(db,'Todo',p.id);a.title='A';const c=createItem(db,'Todo',p.id);c.title='C';const n=createItem(db,'Note',p.id);n.title='N';
  a.precedes=[c.id];
  const prev=BoardsBridge.build(p.id),next=JSON.parse(JSON.stringify(prev)),M=BoardModel;
  const card=id=>next.cards.find(x=>x.id===id),v=next.views[0];
  card(a.id).show=['todo-due'];card(a.id).also=[''];
  card(c.id).values['todo-status']='Done';card(c.id).statusBeforeDone='Waiting for';card(c.id).doneAt='2026-12-01';
  v.hiddenCards=[n.id];v.cardSize='compact';v.fonts={title:14};
  next.connectionTypes.push({id:'tX',name:'Blocks',color:'#aa0000',dash:'dotted',heads:'one',ordered:true});
  next.connections.push({id:'k2',type:'relates',from:c.id,to:n.id,label:'see'},{id:'k3',type:'tX',from:n.id,to:a.id});
  next.properties.find(x=>x.id==='todo-status').colors={Done:'#00ff00'};
  next.properties.find(x=>x.id==='todo-due').bin='month';
  const np=M.createProperty('Cost','number',{default:5});next.properties.push(np);for(const x of next.cards)x.values[np.id]=x.id===a.id?7:5;
  next.notes='board notes';
  const want=M.validate(next);BoardsBridge.apply(prev,want);
  const item=id=>itemById(db,id);
  const lib={also:item(a.id).boardsAlso,before:item(c.id).statusBeforeDone,doneAt:item(c.id).doneAt,ordered:item(n.id).precedes,relates:db.boardsData.arrows.map(k=>[k.type,k.label])};
  installDatabase(migrateDatabase(JSON.parse(JSON.stringify(db))));
  const back=BoardsBridge.build(p.id),diff=[];
  const walk=(x,y,path)=>{if(JSON.stringify(x)===JSON.stringify(y))return;
   if(x&&y&&typeof x==='object'&&typeof y==='object'&&!Array.isArray(x)){for(const k of new Set([...Object.keys(x),...Object.keys(y)]))walk(x[k],y[k],path+'.'+k);return}
   if(Array.isArray(x)&&Array.isArray(y)&&x.length===y.length&&x.every(e=>e&&e.id)){for(const e of x)walk(e,y.find(f=>f.id===e.id),path+'['+e.id+']');return}
   diff.push(path)};
  walk(want,back,'doc');
  // YTNH's own Done records the day, and opening it again forgets it.
  const t=item(a.id);setItemCompletionStatus(t,'Done');const done=t.doneAt===today();setItemCompletionStatus(t,'Todo');
  return {lib,diff,done,reopened:t.doneAt===undefined}});
 assert.deepEqual(r.diff,['doc.notes'],'only the board notes are not kept');
 assert.deepEqual(r.lib.also,['']);
 assert.equal(r.lib.before,'Waiting for');
 assert.equal(r.lib.doneAt,'2026-12-01');
 assert.equal(r.lib.ordered.length,1,'an ordered arrow type is a "comes before" link');
 assert.deepEqual(r.lib.relates,[['relates','see']],'Relates to stays on the board');
 assert.equal(r.done,true);assert.equal(r.reopened,true);
 assert.deepEqual(errors,[]);
 console.log('PASS board data kept through the library, saving and opening');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
