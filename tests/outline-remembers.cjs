// The Outline remembers what is folded; Show in Outline opens the group an item sits in; paragraphs in the editor
// have one distance; menus and tooltips name the shortcuts.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=()=>page.waitForTimeout(100);
 const load=()=>ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.name='T.ytnh';
   const mk=(id,type,title,parent,x={})=>{const i=createItem(db,type,parent||null);i.title=title;Object.assign(i,x);const was=i.id;i.id=id;if(i.rootId===was)i.rootId=id;return id};
   setAreaRoots(['work']);
   mk('p','Todo','Website',null,{target:{startMonth:'2026-12',endMonth:'2027-01'}});mk('t','Todo','Brief','p');mk('m','Note','Weekly meeting',null,{explicitTags:['meetings']});mk('w','Note','Area note',null,{explicitTags:['work/lab']});
   mk('r','Todo','Water plants',null,{recurrence:{frequency:'weekly',interval:1,startDate:'2026-12-28',weekDays:[1]}});mk('o','Note','Other note');mk('oc','Note','Inside','o');
   render()});
 await load();await settle();
 const shown=id=>ev(id=>[...document.querySelectorAll('#tree .row[data-id]')].some(r=>r.dataset.id===id&&r.getClientRects().length),id);

 // Show in Outline from any folded group, also for a Task under a Project while Tasks are hidden there.
 const folds=await ev(()=>[...document.querySelectorAll('#tree .outlineSectionHead')].length);assert.ok(folds>=3,'sections: '+folds);
 for(const id of ['p','t','m','w','r','o','oc']){
   await ev(()=>{for(const b of [...document.querySelectorAll('#tree .outlineSectionHead')].reverse()){const c=b.querySelector('.osChevron[aria-expanded=true],[aria-expanded=true]');if(c?.isConnected)c.click()}});await page.waitForTimeout(350);
   await ev(id=>selectAndReveal(id),id);await settle();assert.equal(await shown(id),true,'shown: '+id);
 }

 // Folded stays folded after opening the app again; so does an item.
 await ev(()=>{collapsedOutlineGroups.clear();render()});await settle();
 const head=()=>page.locator('#tree .outlineSectionHead').first().locator('[aria-expanded]').first();
 assert.equal(await head().getAttribute('aria-expanded'),'true');await head().click();await page.waitForTimeout(350);assert.equal(await head().getAttribute('aria-expanded'),'false');
 await page.reload();await load();await settle();assert.equal(await head().getAttribute('aria-expanded'),'false','the group is still folded');await head().click();

 // One distance between any two blocks; an empty line is a line and adds nothing more.
 await ev(()=>{const o=itemById(db,'o');o.content='One\nTwo\n- a\n- b\nThree\n> quote\nFour\n\nFive\n- [ ] check\nSix';selected='o';render();edit('o');setView('editor')});await settle();
 const gaps=await ev(()=>{const k=[...document.querySelectorAll('#richEditor>*')];return k.slice(1).map((e,i)=>Math.round((e.getBoundingClientRect().top-k[i].getBoundingClientRect().bottom)*10)/10)});
 const own=gaps.filter(g=>g>.5);assert.ok(own.length>=6&&Math.max(...own)-Math.min(...own)<=1,'equal gaps: '+gaps);
 assert.equal(await ev(()=>parseFloat(getComputedStyle(document.querySelector('#richEditor>*')).marginTop)),0);

 // Shortcuts in menus and tooltips.
 await ev(()=>showCalendar());await settle();await page.locator('#tree .row[data-id=o] .title').click({button:'right'});
 const menu=await page.locator('.planMenu').innerText();assert.match(menu,/Open\s*(⇧↩|Shift\+Enter)/);assert.match(menu,/Delete…\s*(⌫|Del)/);await page.keyboard.press('Escape');
 await page.locator('#weekMode').hover();await page.waitForFunction(()=>[...document.querySelectorAll('.formatTooltip')].some(t=>t.getClientRects().length&&/3/.test(t.querySelector('kbd')?.textContent)));
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
