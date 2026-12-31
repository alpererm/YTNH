// The Outline's groups: Areas above Meetings, its tags saved in the library, and new top-level items on top.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1300,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);const ev=(f,a)=>page.evaluate(f,a);
 const rows=k=>ev(k=>[...document.querySelectorAll(`#tree .outlineSection[data-section-key=${k}] .row`)].map(r=>r.querySelector('.title').textContent+(r.querySelector('.osLoc')?'@'+r.querySelector('.osLoc').textContent:'')),k);
 await ev(()=>{autosaveEnabled=false;localStorage.setItem('ytnh-area-roots','["people"]');installDatabase(createEmptyDatabase());const t=today().slice(0,7),mk=(title,par,tags=[],x={})=>{const i=createItem(db,x.target?'Todo':'Note',par||null);i.title=title;i.explicitTags=tags;Object.assign(i,x);return i.id};
   const P=mk('Website',null,[],{target:{startMonth:t,endMonth:t}}),H=mk('Household');mk('Ann',null,['people/ann']);mk('Ann on the site',P,['people/ann']);mk('Weekly',null,['meetings']);mk('Ideas');window.I={P,H};changeSerial=0;selected=null;render()});
 // The browser's old choice moves into a library that has those tags; another library is left alone.
 assert.deepEqual(await ev(()=>db.settings.areaRoots),['people']);
 assert.deepEqual(await ev(()=>[...document.querySelectorAll('#tree .outlineSection')].map(s=>s.dataset.sectionKey).slice(0,4)),['projects','areas','meetings','other']);
 assert.deepEqual((await rows('areas')).sort(),['Ann','Ann on the site@Website']);assert.deepEqual(await rows('other'),['Household','Ideas']);
 await ev(()=>{setAreaRoots([]);renderTree()});assert.deepEqual(await ev(()=>areaRoots()),[]);assert.equal((await rows('other')).includes('Ann'),true);
 await ev(()=>undo());assert.deepEqual(await ev(()=>areaRoots()),['people']);
 // Saved with the library: a browser without the old choice shows the same Areas.
 await ev(()=>{const copy=JSON.parse(JSON.stringify(db));localStorage.removeItem('ytnh-area-roots');installDatabase(copy);render()});assert.deepEqual(await ev(()=>areaRoots()),['people']);
 // New items: on top, whatever is selected; inside an item they still follow the selected one.
 for(const [sel,title] of [['H','One'],['P','Two']]){await ev(id=>{selected=I[id];render();focusOutlineItem(selected)},sel);await page.keyboard.press(await ev(()=>NEW_ITEM_KEYS.Note.replace('Mod','ControlOrMeta')));await page.waitForTimeout(150);await page.keyboard.type(title);await page.keyboard.press('Enter');await page.waitForTimeout(150)}
 assert.deepEqual(await rows('other'),['Two','One','Household','Ideas']);
 await ev(()=>{installDatabase(createEmptyDatabase());localStorage.setItem('ytnh-area-roots','["people"]');render()});assert.equal(await ev(()=>db.settings.areaRoots),undefined);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
