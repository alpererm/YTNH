// Outline batch: collapsed headings skip their section on arrow keys, dropping onto a collapsed item keeps it
// closed, completing a Todo doesn't scroll back after the user scrolled, several selected rows move and indent
// together and share a right-click menu, "--" becomes a long dash, and "/Date" types a picked date.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1400,height:700},timezoneId:'Europe/Amsterdam'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-07T12:00:00+01:00')});
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 const evalp=(fn,arg)=>page.evaluate(fn,arg);
 const mod=process.platform==='darwin'?'Meta':'Control';
 const setup=()=>evalp(()=>{
  installDatabase(createEmptyDatabase());autosaveEnabled=false;
  const make=(title,type='Note',parent=null)=>{const i=createItem(db,type,parent);i.title=title;return i};
  const h1=make('Section');h1.heading=true;const a=make('Under heading A'),b=make('Under heading B');
  const h2=make('Next section');h2.heading=true;
  const p=make('Parent');const c=make('Child','Note',p.id);setOutlineCollapsed(p,true);
  const x=make('X'),y=make('Y'),z=make('Z','Todo');
  nestHeadingSections(db); // built flat, as an older library: opening it gives each heading its items
  window.ids={h1:h1.id,a:a.id,b:b.id,h2:h2.id,p:p.id,c:c.id,x:x.id,y:y.id,z:z.id};
  render();
 });
 const order=()=>evalp(()=>visibleOutlineIds().map(id=>itemById(db,id).title));
 const select=id=>evalp(id=>{selected=id;selectedLocation=null;multiSelected.clear();multiLocations.clear();paintOutlineSelection();focusOutlineItem(id)},id);

 // 1. A collapsed heading's section is skipped by Up and Down.
 await setup();const ids=await evalp(()=>window.ids);
 await evalp(id=>toggleHeadingSection(itemById(db,id),false),ids.h1);
 await select(ids.h1);await page.keyboard.press('ArrowDown');
 assert.equal(await evalp(()=>itemById(db,selected).title),'Next section','Down skips the collapsed section');
 await page.keyboard.press('ArrowUp');
 assert.equal(await evalp(()=>itemById(db,selected).title),'Section','Up skips the collapsed section');

 // 2. Dropping onto a collapsed item files it inside without opening it.
 await evalp(({x,p})=>{
  const g=new OutlineLocations(db);draggedItemId=x;dragLocation=g.primary(itemById(db,x)).id;
  const row=$('tree').querySelector(`.row[data-id="${p}"]`),r=row.getBoundingClientRect();
  $('tree').ondrop({target:row,clientX:r.left+20,clientY:r.top+r.height/2,preventDefault(){},stopPropagation(){},dataTransfer:null});
 },ids);
 assert.equal(await evalp(id=>itemById(db,id).parentId,ids.x),ids.p,'dropped inside');
 assert.equal(await evalp(id=>outlineCollapsed(itemById(db,id)),ids.p),true,'target stays collapsed');
 assert.equal(await evalp(id=>!!$('tree').querySelector(`.row[data-id="${id}"]`),ids.x),false,'dropped row stays hidden');
 assert.equal(await evalp(()=>itemById(db,selected).title),'Parent','the collapsed target is selected');

 // 3. Several selected rows move, indent and outdent together; the group menu acts on all of them.
 await setup();const g2=await evalp(()=>window.ids);
 await evalp(({x,y})=>{const g=new OutlineLocations(db);selected=y;multiSelected=new Set([x,y]);for(const id of [x,y])multiLocations.add(g.primary(itemById(db,id)).id);paintOutlineSelection();focusOutlineItem(y)},g2);
 assert.deepEqual((await order()).slice(-3),['X','Y','Z']);
 await page.keyboard.press('Shift+ArrowDown');
 assert.deepEqual((await order()).slice(-3),['Z','X','Y'],'both move down together');
 await page.keyboard.press('Shift+ArrowDown');
 assert.deepEqual((await order()).slice(-3),['Z','X','Y'],'the group stops at the end together');
 await page.keyboard.press('Shift+ArrowRight');
 assert.deepEqual(await evalp(({x,y,z})=>[itemById(db,x).parentId,itemById(db,y).parentId],g2),[g2.z,g2.z],'both indent under Z');
 assert.deepEqual(await evalp(id=>childrenOf(db,id).sort((a,b)=>a.order-b.order).map(i=>i.title),g2.z),['X','Y'],'order kept when indenting');
 assert.equal(await evalp(()=>$('tree').querySelectorAll('.row.sel').length),2,'selection kept');
 await page.keyboard.press('Shift+ArrowLeft');
 assert.deepEqual(await evalp(({x,y})=>[itemById(db,x).parentId,itemById(db,y).parentId],g2),[g2.h2,g2.h2],'both outdent, staying under their heading');
 assert.deepEqual((await order()).slice(-3),['Z','X','Y'],'order kept when outdenting');
 await page.keyboard.press('Shift+ArrowUp');
 assert.deepEqual((await order()).slice(-3),['X','Y','Z'],'both move up together');
 const undoDepth=await evalp(()=>undoStack.length);
 await page.keyboard.press('Shift+ArrowDown');
 assert.equal(await evalp(()=>undoStack.length),undoDepth+1,'one undo step per group move');
 await page.locator(`#tree .row[data-id="${g2.x}"]`).click({button:'right'});
 const menu=await page.locator('.plannerPopup button, .dpPopup button, [role="menu"] button').allTextContents().catch(()=>[]);
 const labels=menu.length?menu:await evalp(()=>[...document.querySelectorAll('body > div button')].filter(b=>b.offsetParent).map(b=>b.textContent));
 assert.ok(labels.some(t=>t==='Move 2 items to…'),'group menu shown: '+labels.join(' | '));
 assert.ok(labels.some(t=>t.startsWith('Delete 2 items…')));
 await page.keyboard.press('Escape');

 // 3b. Cmd/Ctrl+click on a title adds it to the selection; Shift+click selects a range and the clicked row keeps the selection background.
 await evalp(()=>{multiSelected.clear();multiLocations.clear();showCalendar();render()});
 const titleOf=id=>page.locator(`#tree .row[data-id="${id}"] .title`);
 const clickMod=await evalp(()=>IS_MAC)?'Meta':'Control';
 await titleOf(g2.x).click();await titleOf(g2.z).click({modifiers:[clickMod]});
 assert.deepEqual(await evalp(()=>[...multiSelected].map(id=>itemById(db,id).title).sort()),['X','Z'],'modifier-click adds');
 await titleOf(g2.z).click({modifiers:[clickMod]});
 assert.deepEqual(await evalp(()=>[...multiSelected].map(id=>itemById(db,id).title)),['X'],'modifier-click removes');
 const [rangeStart,,rangeEnd]=await evalp(ids=>visibleOutlineIds().filter(id=>ids.includes(id)),[g2.x,g2.y,g2.z]);
 await titleOf(rangeStart).click();await titleOf(rangeEnd).click({modifiers:['Shift']});
 assert.equal(await evalp(()=>multiSelected.size),3,'Shift+click range');
 const bgs=await evalp(ids=>ids.map(id=>getComputedStyle($('tree').querySelector(`.row[data-id="${id}"]`)).backgroundColor),[g2.x,g2.y,g2.z]);
 assert.ok(bgs.every(c=>c===bgs[0]&&c!=='rgba(0, 0, 0, 0)'),'every selected row has the selection background: '+bgs.join(' | '));
 await titleOf(g2.x).click();

 // 4. Two hyphens become a long dash; a third turns it back into "---".
 await evalp(id=>{selected=id;edit(id)},g2.x);
 const title=page.locator('#editorTitle');await title.click();await page.keyboard.press(mod+'+a');
 await page.keyboard.type('One -- two');
 assert.equal(await title.inputValue(),'One — two');
 await page.locator('#richEditor').click();await page.keyboard.press(mod+'+End');await page.keyboard.press('Enter');
 await page.keyboard.type('a--b');
 assert.ok((await evalp(()=>$('richEditor').textContent)).includes('a—b'),'long dash in the body');
 await page.keyboard.press('Enter');await page.keyboard.type('---');
 assert.ok((await evalp(()=>$('richEditor').textContent)).includes('---'),'three hyphens stay three');

 // 5. "/Date" opens the date picker and types the chosen day.
 await page.keyboard.press('Enter');await page.keyboard.type('/date');
 await page.keyboard.press('Enter');
 await page.locator('.toolbarDatePopup').waitFor();
 await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
 await page.waitForFunction(()=>!document.querySelector('.toolbarDatePopup'));
 assert.ok((await evalp(()=>$('richEditor').textContent)).includes('08/12/2026'),'date typed: '+await evalp(()=>$('richEditor').textContent));
 assert.equal(await evalp(()=>document.activeElement===$('richEditor')),true,'caret back in the editor');

 // 5b. "/" in the middle of a line: a format applies to the whole paragraph; Space or Escape keeps the "/".
 const lastBlock=()=>evalp(()=>{const b=[...$('richEditor').children].filter(x=>x.textContent.replace(/\u200b/g,'').trim()).at(-1);return {type:b.dataset.mdblock||'p',text:b.textContent.replace(/\u200b/g,'')}});
 await page.keyboard.press('Enter');await page.keyboard.type('Plan the trip /h2');
 assert.equal(await evalp(()=>caretPopover?.kind),'slash','menu opens after a space');
 await page.keyboard.press('Enter');
 assert.deepEqual(await lastBlock(),{type:'h2',text:'Plan the trip'},'whole paragraph becomes a heading');
 await page.keyboard.type(' now');
 assert.equal((await lastBlock()).text,'Plan the trip now','caret stays at the end');
 await page.keyboard.press('Enter');await page.keyboard.type('and/or');
 assert.equal(await evalp(()=>caretPopover),null,'no menu after a letter');
 await page.keyboard.type(' x / y');
 assert.equal(await evalp(()=>caretPopover),null,'space closes it');
 assert.ok((await lastBlock()).text.endsWith('and/or x / y'),'slash kept');
 await page.keyboard.type(' /');await page.keyboard.press('Escape');
 assert.ok((await lastBlock()).text.endsWith('x / y /'),'Escape keeps the slash');
 await page.keyboard.type('quo');await page.keyboard.press('Enter');
 assert.equal(await evalp(()=>caretPopover),null);
 await page.keyboard.press('Enter');await page.keyboard.type('Buy milk /bul');await page.keyboard.press('Enter');
 assert.deepEqual(await lastBlock(),{type:'ul',text:'Buy milk'},'bullet list');

 // 6. Completing a Todo, then scrolling away, doesn't jump back when the row leaves.
 await evalp(()=>{showCalendar();installDatabase(createEmptyDatabase());autosaveEnabled=false;for(let n=0;n<80;n++){const i=createItem(db,'Todo');i.title='Task '+n}render()});
 const first=await evalp(()=>visibleOutlineIds()[1]);
 await select(first);await page.keyboard.press('Space');
 await evalp(()=>{$('tree').scrollTop=$('tree').scrollHeight});
 const scrolled=await evalp(()=>$('tree').scrollTop);
 await page.clock.runFor(2600);await page.waitForTimeout(50);
 assert.ok(Math.abs(await evalp(()=>$('tree').scrollTop)-scrolled)<40,'no jump back after the done animation');

 assert.deepEqual(errors,[]);await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
