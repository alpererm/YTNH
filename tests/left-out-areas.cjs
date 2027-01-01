// Files and pictures in notes (paste and drop), the Outlook import's bad meetings, text that follows the Interface
// size, an arrow let go on its own card, and opening the Tour with no library open.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 const url=pathToFileURL(path.resolve(__dirname,'../app.html')).href,errors=[];
 const open=async()=>{const page=await browser.newPage({viewport:{width:1500,height:900}});page.on('pageerror',e=>errors.push(e.message));await page.goto(url);return page};
 async function test(name,fn){await fn();assert.deepEqual(errors,[]);console.log('PASS '+name)}
 const board=p=>p.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const P=createItem(db,'Note');P.title='Parent';const i=createItem(db,'Todo',P.id);i.title='Alone';window.BOARD=selected=P.id;render();enterBoardView();calendarMode='board';setView('calendar');showCalendar()});
 try{
 const page=await open();
 await page.evaluate(()=>{
  let n=0;const hash=()=>(++n).toString(16).padStart(64,'0');
  window.notesDesktop={sqlite:{imageEditing:true,
   async importImage(id,data){const b=atob(data);if(!b.startsWith('GIF8')&&!b.startsWith('\x89PNG'))throw new Error('Unsupported image');return {hash:hash(),extension:b.startsWith('GIF8')?'gif':'png',bytes:b.length}},
   async importAttachment(id,data,name){if(name==='bad.pdf')throw new Error('“bad.pdf” could not be added.');return {hash:hash(),extension:name.split('.').pop(),bytes:atob(data).length,name}},
   async importReference(id,src){if(src.includes('gone'))throw new Error('Not found');return {hash:hash(),extension:'gif',bytes:1,name:'Web.gif'}},
   async readImage(){return null}}};
  initManagedImageImports();autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.handle={sqlite:true,id:'test'};
  window.note=(content,at,end)=>{const i=createItem(db,'Note');i.title='T';i.content=content;edit(i.id);const w=document.createTreeWalker($('richEditor'),4);let t;while(t=w.nextNode())if(t.data.includes(at)){const r=document.createRange(),k=t.data.indexOf(at)+(end?at.length:0);r.setStart(t,k);r.collapse(true);$('richEditor').focus();const s=getSelection();s.removeAllRanges();s.addRange(r);rememberRichSelection();return}throw Error('no '+at)};
  const gif=Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='),c=>c.charCodeAt(0)),bmp=new Uint8Array(58);
  bmp.set([66,77,58,0,0,0,0,0,0,0,54,0,0,0,40,0,0,0,1,0,0,0,1,0,0,0,1,0,24,0]);bmp[34]=4;
  const kinds={'a.gif':[gif,'image/gif'],'s.bmp':[bmp,'image/bmp'],'r.pdf':['%PDF','application/pdf'],'bad.pdf':['%PDF','application/pdf'],'fake.png':['text','image/png']};
  window.put=(names,html)=>{const d=new DataTransfer();for(const k of names)d.items.add(new File([kinds[k][0]],k,{type:kinds[k][1]}));if(html)d.setData('text/html',html),d.setData('text/plain',html.replace(/<[^>]*>/g,''));$('toast').textContent='';const e=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(e,'clipboardData',{value:d});const a=getSelection().anchorNode;(a.nodeType===3?a.parentElement:a).dispatchEvent(e)};
 });
 const text=()=>page.evaluate(()=>{syncModelFromRich();return itemById(db,selected).content.replace(/[0-9a-f]{64}/g,'#')});
 const paste=async(content,at,names,html)=>{await page.evaluate(([c,a])=>note(c,a,true),[content,at]);await page.evaluate(([n,h])=>put(n,h),[names,html]);await page.waitForFunction(()=>$('toast').textContent||/assets\/|attachments\//.test(itemById(db,selected).content));await page.waitForTimeout(120);return [await text(),await page.evaluate(()=>$('toast').textContent)]};
 await test('a picture pasted in a code block or a table goes below it',async()=>{
  let [t,m]=await paste('```\ncode here\n```\nafter','code',['a.gif']);assert.equal(t,'```\ncode here\n```\n![a](assets/#.gif)\nafter');assert.match(m,/below the code block/);
  await page.evaluate(()=>undo());assert.equal(await text(),'```\ncode here\n```\nafter');
  [t,m]=await paste('| a | b |\n|---|---|\n| c | d |\nafter','c',['a.gif']);assert.equal(t,'| a | b |\n|---|---|\n| c | d |\n![a](assets/#.gif)\nafter');assert.match(m,/below the table/);
 });
 await test('any file can be pasted, and one bad file keeps no other out',async()=>{
  assert.deepEqual(await paste('x','x',['r.pdf']),['x[r.pdf](attachments/#.pdf)','Attached r.pdf']);
  assert.equal((await paste('x','x',['a.gif','r.pdf']))[0],'x\n![a](assets/#.gif)\n[r.pdf](attachments/#.pdf)');
  assert.deepEqual(await paste('x','x',['bad.pdf','a.gif']),['x\n![a](assets/#.gif)\n','“bad.pdf” could not be added.']);
  assert.match((await paste('x','x',['fake.png']))[0],/^x\[fake\.png\]\(attachments/);
  assert.equal((await paste('x','x',['s.bmp']))[0],'x\n![s](assets/#.png)\n');
 });
 await test('text from Word keeps coming when its picture can’t',async()=>{
  const word='<p>Hello <b>world</b></p><p><img src="file:///C:/clip_image001.png"></p><p>After</p>';
  let [t,m]=await paste('x','x',[],word);assert.match(t,/Hello \*\*world\*\*[\s\S]*After/);assert(!t.includes('file:'));assert.match(m,/without its picture/);
  [t,m]=await paste('x','x',[],word.replace('file:///C:/clip_image001.png','https://example.invalid/gone.png'));assert.match(t,/Hello \*\*world\*\*[\s\S]*After/);assert.match(m,/without its picture/);
  assert.match((await paste('x','x',['a.gif'],'<img src="file:///C:/clip.png">'))[0],/!\[a\]\(assets/);
 });
 await test('a library without an attachment folder in the browser says what to do',async()=>{
  await page.evaluate(()=>{storage.handle.web=true});
  const [t,m]=await paste('x','x',['a.gif']);assert.equal(t,'x');assert.match(m,/attachment folder first/);assert.equal(await page.locator('#toast .toastAction').textContent(),'Attachment Folder…');
  await page.evaluate(()=>{storage.handle.web=false});
 });
 await test('a file dropped beside the note stays out',async()=>{
  for(const sel of ['#tree','#editorTitle'])assert.equal(await page.evaluate(sel=>{const d=new DataTransfer();d.items.add(new File(['x'],'a.txt'));const e=new Event('drop',{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:d});$(sel.slice(1)).dispatchEvent(e);return e.defaultPrevented},sel),true);
 });
 await test('a meeting that can’t be read is skipped and named',async()=>{
  const r=await page.evaluate(()=>{const ev=(...l)=>['BEGIN:VEVENT',...l,'END:VEVENT'],cal=(...e)=>['BEGIN:VCALENDAR','VERSION:2.0',...e.flat(),'END:VCALENDAR'].join('\r\n'),t=(...e)=>PlannerOutlook.read(cal(...e)),fail=x=>{try{PlannerOutlook.read(x);return ''}catch(e){return e.message}};
   const good=ev('UID:g','DTSTART:20270102T090000Z','DTEND:20270102T100000Z','SUMMARY:Good');
   const a=t(good,ev('UID:b','SUMMARY:No start'),ev('UID:c','DTSTART:20270102T090000Z','DTEND:20270102T080000Z','SUMMARY:Backwards'));
   return {titles:a.series.map(s=>s.title),warnings:a.warnings,plain:fail('hello'),two:fail(cal(good)+'\r\n'+cal(good))}});
  assert.deepEqual(r.titles,['Good']);assert.deepEqual(r.warnings,['Skipped “No start”: it has no start time.','Skipped “Backwards”: it ends before it starts.']);
  assert.match(r.plain,/can’t be read as a calendar/);assert.match(r.two,/more than one calendar/);
 });
 await test('a series without an end comes in for the past year and the year ahead',async()=>{
  const r=await page.evaluate(()=>{const day=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.toISOString().slice(0,10).replace(/-/g,'')};
   const read=n=>{const r=PlannerOutlook.read(['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:w','DTSTART:'+day(n)+'T090000Z','DTEND:'+day(n)+'T100000Z','RRULE:FREQ=WEEKLY','SUMMARY:Weekly','END:VEVENT','END:VCALENDAR'].join('\r\n'));return [Object.keys(r.series[0].dates).length,r.warnings.join()]};
   return [read(-2000),read(0),read(700)]});
  assert(r[0][0]>=103&&r[0][0]<=107,String(r[0][0]));for(const [n] of r.slice(1))assert(n>=52&&n<=54,String(n));assert.match(r[0][1],/“Weekly” repeats without an end/);
 });
 await test('Board, Project tasks and Calendar text follow the Interface size',async()=>{
  const page=await open();await board(page);
  const sizes=()=>page.evaluate(()=>{const f=q=>{const e=document.querySelector(q);return e?parseFloat(getComputedStyle(e).fontSize):0};closeRightEditor();selected=BOARD;enterBoardView();calendarMode='board';setView('calendar');showCalendar();const card=f('.bx-root .card .title'),height=document.querySelector('.bx-root .card').offsetHeight;calendarMode='weeks';showCalendar();const r=[card,height,f('#calendarBody .daynum'),f('#calendarBody .weeknum')];ProjectTasks.toggle();r.push(f('#projectTasks .ptSum'));ProjectTasks.toggle();return r});
  const set=n=>page.evaluate(n=>{Object.assign(appearance,normalizeAppearance({...appearance,interfaceSize:n}));applyAppearance()},n);
  await set(14);const normal=await sizes();assert.deepEqual([normal[0],normal[2],normal[4]],[13,10,12.5]);
  await set(18);const large=await sizes();large.forEach((n,i)=>assert(n>normal[i]*(i===1?1.05:1.2),i+': '+normal[i]+' → '+n));
  await set(14);assert.deepEqual(await sizes(),normal);await page.close();
 });
 await test('an arrow let go on its own card makes no card',async()=>{
  const p=await open();await board(p);
  const card=p.locator('.bx-root .card',{hasText:'Alone'});await card.hover();const d=await card.locator('.connector').first().boundingBox(),c=await card.boundingBox(),count=await p.evaluate(()=>db.items.length);
  await p.mouse.move(d.x+d.width/2,d.y+d.height/2);await p.mouse.down();await p.mouse.move(c.x+40,c.y+60,{steps:4});await p.mouse.move(c.x+c.width/2,c.y+c.height/2,{steps:4});await p.mouse.up();await p.waitForTimeout(200);
  assert.equal(await p.evaluate(()=>db.items.length),count);await p.close();
 });
 await test('the Tour and its tip: no question without a library, and the menu’s shortcut',async()=>{
  // As the desktop app builds its page (src-tauri/build.rs): with the connection to the app in it.
  const root=path.resolve(__dirname,'..'),p=await browser.newPage();p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{window.__TAURI__={window:{getCurrentWindow:()=>({setTheme:async()=>{}})},core:{invoke:async(command,a)=>{(window.ops??=[]).push(a?.op);return command==='capture_status'?{errors:[]}:a?.op==='list'?[]:null}}}});
  await p.route('http://tour-test.local/**',route=>{
   const name=new URL(route.request().url()).pathname.slice(1)||'app.html';let body=fs.readFileSync(path.join(root,name));
   if(name==='app.html')body=body.toString().replace('<script>"use strict";',()=>'<script>'+fs.readFileSync(path.join(root,'library-bridge.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'bridge.js'),'utf8')+'</script><script>"use strict";');
   return route.fulfill({body,contentType:name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'application/javascript'});
  });
  await p.goto('http://tour-test.local/app.html');await p.waitForFunction(()=>!!window.notesDesktop?.sqlite?.newLibrary);
  await p.evaluate(()=>{YTNHTour.open().catch(()=>{})});await p.waitForFunction(()=>window.ops?.includes('portable_new'),null,{timeout:6000});
  assert.deepEqual(await p.evaluate(()=>[dirty,[...document.querySelectorAll('dialog[open]')].length,$('calendarPeriodTitle').getAttribute('aria-label')]),[false,0,'Jump to date… ('+await p.evaluate(()=>shortcutText(JUMP_DATE_KEY))+')']);await p.close();
 });
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
