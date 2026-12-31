// Inline Tasks in the editor: open ones red, late or not, the others grey, the status in a marker before the wording, a click on which marks the
// Task done (again to undo), without touching the text, the caret or the item shown.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=()=>page.waitForTimeout(80);
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.name='T.ytnh';
   const N=createItem(db,'Note',null);N.title='Quotes';window.N=N.id;window.T={};let n=0;
   const t=(title,x={})=>{const i=createItem(db,'Todo',N.id);i.title=title;Object.assign(i,x);T[title]=i.id;return inlineTodoMarkup(i.id,'occ'+(++n),title)};
   N.content=['Then '+t('Open')+' soon.',t('Late',{dueDate:'2020-01-02'}),t('Waiting',{status:'Waiting for'}),t('Hold',{status:'On hold'}),t('Finished',{status:'Done'}),t('Dropped',{status:'Cancelled'}),
     'Gone '+inlineTodoMarkup('00000000-0000-4000-8000-000000000000','occ99','Lost'),'A long line of text that pushes the next Task to the very edge '.repeat(3)+t('Unbreakablewordattheedgeofthisline')].join('\n\n');
   selected=N.id;render();edit(N.id);setView('editor')});await settle();
 const el=t=>page.locator('#richEditor .inlineTodo',{hasText:t}).first(),status=t=>ev(t=>itemById(db,T[t]).status,t);
 const look=t=>el(t).evaluate(e=>{const c=getComputedStyle(e),m=getComputedStyle(e,'::before');return {text:c.color,pad:parseFloat(c.paddingLeft),shape:m.webkitMaskImage||m.maskImage,marker:m.backgroundColor}});
 const mark=async(t,o)=>{const w=await el(t).evaluate(e=>{const r=e.getClientRects()[0],b=e.getBoundingClientRect();return {x:r.left-b.left+6,y:r.top-b.top+r.height/2}});await el(t).click({position:w,...o});await settle()};

 // The wording, right of the marker.
 const word=t=>el(t).evaluate(e=>{const r=e.getClientRects()[0];return [r.right-6,r.top+r.height/2]}).then(p=>page.mouse.click(...p));

 // Red while open, late or not; one readable grey for the rest; five different markers.
 const names=['Open','Late','Waiting','Hold','Finished','Dropped'];
 for(const theme of ['light','dark']){
   await ev(t=>{appearance.theme=t;applyTheme()},theme);await settle();const l=[];for(const t of names)l.push(await look(t));
   assert.deepEqual([new Set(l.slice(0,3).map(x=>x.text)).size,new Set(l.slice(3).map(x=>x.text)).size],[1,1],theme+': one red, one grey');const rgb=c=>c.match(/(\d+)\D+(\d+)\D+(\d+)/).slice(1).map(Number),[R,G,B]=rgb(l[0].text),grey=rgb(l[3].text);
   assert.ok(Math.max(...grey)-Math.min(...grey)<16,theme+': grey '+grey);assert.ok(l.slice(3).every(x=>x.marker===x.text));
   const light=c=>{const [r,g,b]=c.map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b},back=rgb(await ev(()=>getComputedStyle(document.body).backgroundColor));
   for(const c of [[R,G,B],grey]){const [a,z]=[light(c),light(back)].sort((x,y)=>y-x),ratio=(a+.05)/(z+.05);if(process.env.SHOW)console.log(theme,c.join(),back.join(),ratio.toFixed(2));assert.ok(ratio>=4.5,theme+': readable '+ratio.toFixed(2))}
   assert.ok(R>G+40&&R>B+40,theme+': red '+l[0].text);
   assert.equal(l[0].shape,l[1].shape);assert.equal(new Set(l.map(x=>x.shape)).size,5);assert.ok(l.every(x=>x.pad>10&&/^url/.test(x.shape)));
 }
 await ev(()=>{appearance.theme='light';applyTheme()});
 assert.equal((await look('Lost')).pad,0,'a Task that no longer exists has no marker');
 // The marker stays on the line of its first word.
 assert.ok(await el('Unbreakable').evaluate(e=>{const r=document.createRange();r.setStart(e.firstChild,0);r.setEnd(e.firstChild,1);return Math.abs(r.getBoundingClientRect().top-e.getClientRects()[0].top)<6&&r.getBoundingClientRect().left-e.getClientRects()[0].left>10}));

 // A click on the marker: done, and again to undo. The text, the caret and the item shown stay.
 const text=await ev(()=>{syncModelFromRich();return itemById(db,N).content});
 await page.locator('#richEditor').getByText('soon.').click();const caret=()=>ev(()=>[getSelection().anchorNode?.textContent,getSelection().anchorOffset]),before=await caret();
 await mark('Open');assert.equal(await status('Open'),'Done');assert.equal(await el('Open').getAttribute('data-status'),'Done');assert.deepEqual(await caret(),before);
 assert.deepEqual(await ev(()=>[selected===N,editorDisplayedId===N]),[true,true]);
 await mark('Open');assert.equal(await status('Open'),'Todo');
 await mark('Waiting');assert.equal(await status('Waiting'),'Done');await mark('Waiting');assert.equal(await status('Waiting'),'Waiting for','undo brings its own status back');
 await mark('Finished');assert.equal(await status('Finished'),'Todo');
 await page.waitForTimeout(2300);assert.equal(await ev(()=>{syncModelFromRich();return itemById(db,N).content}),text,'the text is unchanged');

 // A click on the wording only places the caret; right-click offers every status.
 await word('Late');await settle();assert.equal(await status('Late'),'Todo');assert.equal(await ev(()=>editorDisplayedId===N),true);
 await mark('Late',{button:'right'});await page.getByRole('menuitem',{name:'On hold'}).click();await settle();assert.equal(await status('Late'),'On hold');assert.equal((await look('Late')).shape,(await look('Hold')).shape);
 // Typing before the wording still works.
 await word('Late');await page.keyboard.press((await ev(()=>IS_MAC))?'Meta+ArrowLeft':'Home');await page.keyboard.type('X');await settle();
 assert.match(await ev(()=>{syncModelFromRich();return itemById(db,N).content}),/X<span[^>]*>Late<|<span[^>]*>XLate</);

 // The same in the notes preview of the right panel: the marker ticks, the wording opens.
 await ev(()=>{selected=N;showCalendar();setItemPanel(true)});await settle();
 const p=page.locator('#itemPanel .inlineTodo',{hasText:'Open'}).first();await p.click({position:{x:6,y:9}});await settle();
 assert.deepEqual([await status('Open'),await ev(()=>editorIsOpen())],['Done',false]);assert.equal(await page.locator('#itemPanel .inlineTodo',{hasText:'Open'}).first().getAttribute('data-status'),'Done');

 assert.deepEqual(errors,[]);console.log('PASS inline Tasks: red or grey, status markers, click to mark done');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
