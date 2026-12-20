// Board fields: the library's own fields (list, several, text, number, date, checkbox) made in the Fields dialog,
// their values on items (the editor's Properties and the item menu), kept in the library, with Undo. Laying a
// board out by them, and its saved views, are the Boards board's (tests/boards-*.cjs).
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
 // Board: Fields… (the command palette) opens the dialog.
 await ev(()=>quickOpenCommands().find(c=>c.title==='Board: Fields…').run());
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

 const crewVals=await ev(c=>{const it=itemById(db,ids.a);setBoardValue(it,c,['Plumber']);touch(db,it);return it.boardValues[c]},crew);
 assert.deepEqual(crewVals,['Plumber']);
 await ev(([ph,co,o])=>{const a=itemById(db,ids.a),c=itemById(db,ids.c);setBoardValue(a,ph,'Design');setBoardValue(a,co,1200);setBoardValue(c,o,true);touch(db,a);touch(db,c);render()},[phase,cost,ok]);
 // The editor's Properties show the item's values; a change is one Undo step.
 await ev(()=>{selected=ids.a;openSelectedInFullEditor(ids.a)});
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
   return [copy.boardFields.length,copy.items.find(i=>i.id===ids.a).boardValues[db.boardFields[0].id],]}),[6,'Handover']);

 // Deleting a field takes its values with it.
 await ev(()=>quickOpenCommands().find(c=>c.title==='Board: Fields…').run());
 await page.waitForSelector('.modal .bvFields');
 await page.locator('.bvFieldRow',{has:page.locator(`[value="Phase"]`)}).locator('[data-del]').click();
 await page.click('#modalOK');
 assert.equal(await ev(p=>db.items.some(i=>i.boardValues&&p in i.boardValues),phase),false);
 assert.equal(await ev(()=>db.boardFields.length),5);

 assert.deepEqual(errors,[]);
 console.log('board fields checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
