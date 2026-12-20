// ^ < > typed everywhere a Todo is made or titled, outside inline Todos: a new Outline row, renaming an Outline
// row, the editor title, Quick Open's Create, the Daily Planner's Create dialog, a new card on the board (Mod+T)
// and renaming a card in place on the board. Names of digits and of several words; no marks, <, >, ^ and all
// of them in both orders; an existing name in another case, part of an existing name; finished with Enter while
// the list is open, after Esc, after Tab, by leaving the field or with the button. Each case checks the Todo,
// its title without marks, its parent, its links, that each named item exists once and that nothing else links.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
const MOD=process.platform==='darwin'?'Meta':'Control';
(async()=>{
const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
const p=await browser.newPage({viewport:{width:1500,height:950}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
const url=require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href;
const names=[['2','1','3','9'],['Call the plumber','Buy two valves','Get a quote','Kitchen job']];
const combos=[
 ['',[],false],['<A',[['A','N']],false],['>B',[['N','B']],false],['^P',[],true],
 ['>B <A',[['N','B'],['A','N']],false],['^P <A >B',[['A','N'],['N','B']],true],
 ['<existing one',[['X','N']],false],['>Exist',[['N','Exist']],false],
];
const places={
 outlineNew:['enter','escEnter','tabEnter','blur'],
 outlineRename:['enter','escEnter','tabEnter','blur'],
 editorTitle:['enter','escEnter','tabEnter','blur'],
 quickOpen:['enter','escEnter','tabEnter','click'],
 planner:['enter','escEnter','tabEnter','click'],
 boardNew:['enter','escEnter','tabEnter'],
 boardRename:['enter','blur'],
};
// The caret to the end of the focused field (End does not do that in WebKit on macOS).
const toEnd=()=>p.evaluate(()=>{const el=document.activeElement;if(el?.setSelectionRange)el.setSelectionRange(el.value.length,el.value.length);else if(el?.isContentEditable){const r=document.createRange();r.selectNodeContents(el);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r)}});
const fresh=async(board=false)=>{
 await p.goto(url);await p.waitForFunction(()=>typeof installDatabase==='function');
 await p.evaluate(board=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const pr=createItem(db,'Note');pr.title='Home';const x=createItem(db,'Todo',pr.id);x.title='Existing One';
  window.home=pr.id;window.existing=x.id;selected=board?pr.id:x.id;render();if(board)focusAppArea(5);else{showCalendar();focusOutlineItem(x.id)}},board);
};
let count=0;
for(const [place,closings] of Object.entries(places).filter(([k])=>!process.env.ONLY||process.env.ONLY.split(',').includes(k)))for(const [N,A,B,P] of names)for(const [marks,links,underP] of combos)for(const how of closings){
 const typed=marks.replace(/A\b/g,A).replace(/B\b/g,B).replace(/P\b/g,P),label=`${place}: "${N}${typed?' '+typed:''}" by ${how}`;
 const renaming=place==='outlineRename'||place==='editorTitle'||place==='boardRename';
 await fresh(place.startsWith('board'));
 if(renaming)await p.evaluate(N=>{const t=createItem(db,'Todo',home);t.title=N;window.target=t.id;selected=t.id;render()},N);
 let field;
 if(place==='outlineNew'){await p.evaluate(()=>quickCreateRoot('Todo'));field=p.locator('#tree .inlineEdit');await field.waitFor();await p.keyboard.type(N+(typed?' '+typed:''))}
 else if(place==='outlineRename'){await p.evaluate(()=>startInlineEdit(target));field=p.locator('#tree .inlineEdit');await field.waitFor();await toEnd();if(typed)await p.keyboard.type(' '+typed)}
 else if(place==='editorTitle'){await p.evaluate(()=>{edit(target);$('editorTitle').focus()});field=p.locator('#editorTitle');await toEnd();if(typed)await p.keyboard.type(' '+typed)}
 else if(place==='quickOpen'){await p.evaluate(()=>QuickOpen.open());field=p.locator('#refSearch');await field.waitFor();await p.keyboard.type(N+(typed?' '+typed:''))}
 else if(place==='planner'){
  await p.evaluate(()=>showCalendar());if(!await p.locator('.planGrid').isVisible())await p.locator('#plannerToggle').click();
  await p.locator('.planGrid').focus();await p.keyboard.press('Enter');await p.getByRole('menuitem',{name:'Create Todo',exact:true}).click();
  field=p.getByLabel('Title',{exact:true});await field.focus();await p.keyboard.type(N+(typed?' '+typed:''))}
 else if(place==='boardNew'){await p.waitForFunction(()=>document.querySelectorAll('#calendarBody .bx-root .card').length>=1);await p.locator('#calendarBody .bx-root .card',{hasText:'Existing One'}).click();await p.keyboard.press(MOD+'+t');field=p.locator('.inlineEdit');await field.waitFor();await p.keyboard.type(N+(typed?' '+typed:''))}
 else if(place==='boardRename'){
  await p.waitForFunction(N=>[...document.querySelectorAll('#calendarBody .bx-root .card')].some(c=>c.textContent.includes(N)),N);
  await p.locator('#calendarBody .bx-root .card',{hasText:N}).first().click();await p.keyboard.press('F2');
  await p.waitForSelector('#calendarBody .bx-root .card .title[contenteditable="true"]');await toEnd();if(typed)await p.keyboard.type(' '+typed)}
 await p.waitForTimeout(60);
 const listOpen=await p.evaluate(()=>!!caretPopover);
 let onItem=how==='tabEnter'&&listOpen&&await p.evaluate(()=>!!caretPopover&&!caretPopover.choices[caretPopover.index]?.create);
 if(how==='enter'){
  // Enter on a listed item takes it and leaves the title open for more typing; a second Enter finishes.
  onItem=await p.evaluate(()=>!!caretPopover&&!caretPopover.choices[caretPopover.index]?.create);
  await p.keyboard.press('Enter');if(onItem){await p.waitForTimeout(60);await p.keyboard.press('Enter')}
 }
 else if(how==='escEnter'){if(listOpen)await p.keyboard.press('Escape');await p.keyboard.press('Enter')}
 else if(how==='tabEnter'){if(listOpen)await p.keyboard.press('Tab');await p.keyboard.press('Enter')}
 else if(how==='blur'){if(listOpen)await p.keyboard.press('Escape');await p.evaluate(()=>document.activeElement?.blur())}
 else if(how==='click'){if(listOpen)await p.keyboard.press('Escape');
  if(place==='quickOpen')await p.locator('#refResults button',{hasText:'Create Todo'}).first().click();else await p.getByRole('button',{name:'Apply',exact:true}).click()}
 await p.waitForTimeout(place.startsWith('board')?250:120);
 const r=await p.evaluate(({N,A,B,P,renaming})=>{
  const find=(t,type='Todo')=>db.items.filter(i=>i.title===t&&i.type===type&&!i.archived);
  const me=renaming?itemById(db,target):find(N)[0];
  return {made:renaming?1:find(N).length,title:me?.title,parentTitle:me&&itemById(db,me.parentId)?.title,parentType:me&&itemById(db,me.parentId)?.type,
   ids:{N:me?.id,A:find(A)[0]?.id,B:find(B)[0]?.id,X:existing,Exist:find('Exist')[0]?.id},
   counts:{A:find(A).length,B:find(B).length,P:find(P,'Note').length,X:find('Existing One').length,N:find(N).length},
   links:db.items.flatMap(i=>(i.precedes||[]).map(to=>[i.id,to])),stray:db.items.filter(i=>!i.title?.trim()).length};
 },{N,A,B,P,renaming});
 assert.equal(r.made,1,label+': the Todo is made once');
 assert.equal(r.counts.N,1,label+': one item named '+N);
 assert.equal(r.title,N,label+': its title has no marks: '+JSON.stringify(r.title));
 if(underP)assert.deepEqual([r.parentTitle,r.parentType],[P,'Note'],label+': under a new Note '+P);
 else assert.notEqual(r.parentTitle,P,label+': not moved');
 // Enter or Tab with a list on "Existing One" (its title starts with "Exist") takes it, as the list showed.
 const expected=onItem&&marks==='>Exist'?[['N','X']]:links;
 const want=expected.map(([f,t])=>[r.ids[f],r.ids[t]]);
 for(const [f,t] of want)assert.ok(f&&t&&r.links.some(([a,b])=>a===f&&b===t),label+': link '+JSON.stringify(expected)+' got '+JSON.stringify(r.links));
 assert.equal(r.links.length,want.length,label+': no other links');
 if(marks.includes('A'))assert.equal(r.counts.A,1,label+': one '+A);
 if(marks.includes('B'))assert.equal(r.counts.B,1,label+': one '+B);
 if(underP)assert.equal(r.counts.P,1,label+': one Note '+P);
 assert.equal(r.counts.X,1,label+': the existing Todo is not made again');
 assert.equal(r.stray,0,label+': no untitled item');
 count++;
}
assert.deepEqual(errors,[]);await browser.close();
console.log(`PASS title marks: ${count} cases across the Outline, editor title, Quick Open, Daily Planner and board`);
})().catch(e=>{console.error(e);process.exit(1)});
