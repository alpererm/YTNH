// Board view, step 3: the library's own fields (list, several, text, number, date, checkbox), their values on
// items, saved views per board, and which fields the cards show. All kept in the library, with Undo.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const shot=name=>process.env.SHOT_DIR?process.env.SHOT_DIR+'/'+name:require('node:os').tmpdir()+'/'+name;
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:2000,height:1100}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const p=createItem(db,'Note');p.title='Boiler replacement';
   const mk=t=>{const x=createItem(db,'Todo',p.id);x.title=t;return x};
   window.ids={p:p.id,a:mk('Install valves').id,b:mk('Pressure test').id,c:mk('Commission boiler').id};
   selected=p.id;render();
 });
 const ev=(f,arg)=>page.evaluate(f,arg);
 const values=id=>ev(id=>itemById(db,id).boardValues||{},id);
 const fieldId=name=>ev(n=>db.boardFields.find(f=>f.name===n).id,name);
 const card=name=>page.locator('[data-board-card]',{hasText:name}).first();
 const box=(x,y)=>page.locator(`[data-board-box="${x}\u0001${y}"]`);
 const heads=()=>page.locator('.bvHead.col').evaluateAll(els=>els.map(e=>e.querySelector('span:not(.bvDot)').textContent));
 async function drag(from,to){
   const a=await from.boundingBox(),b=await to.boundingBox();
   await page.mouse.move(a.x+30,a.y+12);await page.mouse.down();
   await page.mouse.move(a.x+60,a.y+40,{steps:4});
   await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:8});
   await page.mouse.up();
 }
 await page.click('#boardMode');
 await page.waitForSelector('[data-board-card]');

 // The Show list has no fields yet; Fields… opens the dialog.
 await page.click('.bvShow summary');
 assert.match(await page.locator('.bvShowList').innerText(),/No fields yet/);
 await page.click('[data-board-fields]');
 await page.waitForSelector('.modal .bvFields');
 const addField=async(name,type,vals)=>{
   await page.click('.bvFieldAdd');
   const row=page.locator('.bvFieldRow').last();
   await row.locator('[data-k="name"]').fill(name);
   await row.locator('[data-k="type"]').selectOption(type);
   if(vals)await row.locator('[data-k="values"]').fill(vals);
 };
 await addField('Phase','list','Design, Build, Handover');
 await addField('Crew','several','Plumber, Electrician');
 await addField('Cost','number');
 await addField('Start','date');
 await addField('Approved','checkbox');
 await addField('Supplier','text');
 // A value box shows only for the list types.
 assert.equal(await page.locator('.bvFieldRow').nth(2).locator('[data-k="values"]').isHidden(),true);
 await page.screenshot({path:shot('board-fields-dialog.png')});
await page.click('#modalOK');
 assert.deepEqual(await ev(()=>db.boardFields.map(f=>[f.name,f.type,f.values||null])),[
   ['Phase','list',['Design','Build','Handover']],['Crew','several',['Plumber','Electrician']],['Cost','number',null],
   ['Start','date',null],['Approved','checkbox',null],['Supplier','text',null]]);
 // One Undo step removes them all; Redo brings them back.
 await ev(()=>undo());assert.equal(await ev(()=>db.boardFields),undefined);
 await ev(()=>redo());assert.equal(await ev(()=>db.boardFields.length),6);
 const phase=await fieldId('Phase'),crew=await fieldId('Crew'),cost=await fieldId('Cost'),start=await fieldId('Start'),ok=await fieldId('Approved');

 // The fields are axes: Phase as columns gives its values and (none).
 const options=await page.locator('[data-board-axis="x"] option').allTextContents();
 for(const o of ['Phase','Crew','Cost','Start · week','Start · month','Approved','Supplier'])assert.ok(options.includes(o),o);
 await page.selectOption('[data-board-axis="x"]','f:'+phase);
 await page.selectOption('[data-board-axis="y"]','none');
 assert.deepEqual(await heads(),['Design','Build','Handover','(none)']);
 // Dragging sets the value, one Undo step.
 await drag(card('Install valves'),box('Design','*'));
 assert.deepEqual(await values(await ev(()=>ids.a)),{[phase]:'Design'});
 await drag(card('Install valves'),box('Build','*'));
 assert.deepEqual(await values(await ev(()=>ids.a)),{[phase]:'Build'});
 await ev(()=>undo());
 assert.deepEqual(await values(await ev(()=>ids.a)),{[phase]:'Design'});
 await drag(card('Install valves'),box('','*'));
 assert.equal(await ev(()=>itemById(db,ids.a).boardValues),undefined,'(none) clears the value');
 await drag(card('Install valves'),box('Design','*'));

 // Several values: a move swaps the one it leaves for the one it reaches; the card shows in each of its columns.
 await ev(c=>{const it=itemById(db,ids.b);setBoardValue(it,c,['Plumber','Electrician']);touch(db,it);render()},crew);
 await page.selectOption('[data-board-axis="x"]','f:'+crew);
 assert.equal(await page.locator('[data-board-card]',{hasText:'Pressure test'}).count(),2);
 await drag(card('Install valves'),box('Plumber','*'));
 assert.deepEqual((await values(await ev(()=>ids.a)))[crew],['Plumber']);

 // Checkbox and number.
 await page.selectOption('[data-board-axis="x"]','f:'+ok);
 assert.deepEqual(await heads(),['Approved','Not Approved']);
 await drag(card('Commission boiler'),box('true','*'));
 assert.equal((await values(await ev(()=>ids.c)))[ok],true);
 await ev(c=>{for(const [k,v] of [['a',1200],['b',350]]){const it=itemById(db,ids[k]);setBoardValue(it,c,v);touch(db,it)}render()},cost);
 await page.selectOption('[data-board-axis="x"]','f:'+cost);
 assert.deepEqual(await heads(),['350','1200','(none)']);
 await drag(card('Commission boiler'),box('350','*'));
 assert.equal((await values(await ev(()=>ids.c)))[cost],350);

 // A date field by week: room to drop around today; dropping sets the week's Monday, moving keeps the weekday.
 await page.selectOption('[data-board-axis="x"]','status');
 await page.selectOption('[data-board-axis="y"]','f:'+start+':week');
 await drag(card('Pressure test'),box('Todo','2026-W52'));
 assert.equal((await values(await ev(()=>ids.b)))[start],'2026-12-21');
 await ev(c=>{const it=itemById(db,ids.b);setBoardValue(it,c,'2026-12-24');touch(db,it);render()},start);
 await drag(card('Pressure test'),box('Todo','2026-W53'));
 assert.equal((await values(await ev(()=>ids.b)))[start],'2026-12-31');

 // Cards show the ticked fields, each on its own line; the layout makes room (cards don't overlap).
 await page.selectOption('[data-board-axis="y"]','none');
 await page.click('.bvShow summary');
 await page.locator(`[data-board-show="${phase}"]`).check();
 await page.locator(`[data-board-show="${cost}"]`).check();
 assert.equal(await page.locator('.bvShowList').isVisible(),true,'the list stays open while ticking');
 assert.match(await card('Install valves').innerText(),/Phase Design[\s\S]*Cost 1200/);
 const rects=await page.locator('[data-board-card]').evaluateAll(els=>els.map(e=>e.getBoundingClientRect()).map(r=>[r.left,r.top,r.right,r.bottom]));
 for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){const [a,b]=[rects[i],rects[j]];assert.ok(a[2]<=b[0]||b[2]<=a[0]||a[3]<=b[1]||b[3]<=a[1],'cards overlap')}
 await page.screenshot({path:shot('board-fields.png')});
 await page.keyboard.press('Escape');

 // Saved views: a new view starts as a copy and becomes the open one; each keeps its own axes and fields.
 await page.selectOption('[data-board-view]','__new');
 await page.fill('#boardNameInput','By phase');await page.keyboard.press('Enter');
 assert.equal(await page.locator('[data-board-view] option:checked').textContent(),'By phase');
 await page.selectOption('[data-board-axis="x"]','f:'+phase);
 await page.selectOption('[data-board-view]',{label:'Status × Week'});
 assert.equal(await page.locator('[data-board-axis="x"]').inputValue(),'status');
 await page.selectOption('[data-board-view]',{label:'By phase'});
 assert.equal(await page.locator('[data-board-axis="x"]').inputValue(),'f:'+phase);
 await page.selectOption('[data-board-view]','__rename');
 await page.fill('#boardNameInput','Phases');await page.click('#modalOK');
 assert.deepEqual(await ev(()=>itemById(db,ids.p).boardViews.list.map(v=>v.name)),['Status × Week','Phases']);
 // The top level has views of its own.
 await page.click('.bvCrumb[data-board-open=""]');
 assert.deepEqual(await page.locator('[data-board-view] option:not([disabled]):not([value^="__"])').allTextContents(),['Status × Week']);
 await page.locator('[data-board-open]',{hasText:'inside'}).first().click();
 assert.equal(await page.locator('[data-board-view] option:checked').textContent(),'Phases');
 // Deleting asks first, then opens the other view.
 await page.selectOption('[data-board-view]','__delete');
 assert.match(await page.locator('#modalText').innerText(),/Delete the view “Phases”/);
 await page.click('#modalOK');
 assert.deepEqual(await ev(()=>itemById(db,ids.p).boardViews.list.map(v=>v.name)),['Status × Week']);
 assert.equal(await page.locator('[data-board-view] option[value="__delete"]').count(),0,'the last view can’t be deleted');

 // The editor's Properties show the item's values; a change is one Undo step.
 await card('Install valves').dblclick();
 await page.waitForSelector('#boardFieldsBox');
 assert.equal(await page.locator(`#boardFieldsBox select[data-f="${phase}"]`).inputValue(),'Design');
 await page.locator(`#boardFieldsBox select[data-f="${phase}"]`).selectOption('Handover');
 assert.equal((await values(await ev(()=>ids.a)))[phase],'Handover');
 await page.waitForTimeout(600);await page.screenshot({path:shot('board-fields-editor.png')});
 await page.locator(`#boardFieldsBox [data-f="${crew}"][value="Electrician"]`).check();
 assert.deepEqual((await values(await ev(()=>ids.a)))[crew],['Plumber','Electrician']);
 await page.locator(`#boardFieldsBox input[data-f="${cost}"]`).fill('99.5');await page.locator(`#boardFieldsBox input[data-f="${cost}"]`).press('Tab');
 assert.equal((await values(await ev(()=>ids.a)))[cost],99.5);
 await ev(()=>undo());
 assert.equal((await values(await ev(()=>ids.a)))[cost],1200);
 await page.keyboard.press('Escape');

 // The item menu (here, in the Outline) has Board fields….
 await ev(()=>{setView('outline')});
 await page.locator(`.row[data-id="${await ev(()=>ids.c)}"]`).first().click({button:'right'});
 await page.locator('.planMenu button',{hasText:'Board fields…'}).click();
 await page.waitForSelector('#modalExtra .bvValues');
 assert.equal(await page.locator(`#modalExtra input[data-f="${ok}"]`).isChecked(),true);
 await page.click('#modalOK');

 // Kept through saving and opening: the library's JSON validates and loads with everything in place.
 assert.deepEqual(await ev(()=>{const copy=migrateDatabase(JSON.parse(JSON.stringify(db)));validateDatabase(copy);
   return [copy.boardFields.length,copy.items.find(i=>i.id===ids.a).boardValues[db.boardFields[0].id],copy.items.find(i=>i.id===ids.p).boardViews.list.length]}),[6,'Handover',1]);

 // Deleting a field takes its values with it.
 await ev(()=>{setView('calendar')});
 await page.click('.bvShow summary');await page.click('[data-board-fields]');
 await page.locator('.bvFieldRow',{has:page.locator(`[value="Phase"]`)}).locator('[data-del]').click();
 await page.click('#modalOK');
 assert.equal(await ev(p=>db.items.some(i=>i.boardValues&&p in i.boardValues),phase),false);
 assert.equal(await ev(()=>db.boardFields.length),5);

 assert.deepEqual(errors,[]);
 console.log('board fields checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
