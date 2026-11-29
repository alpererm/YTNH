// #69: the Files tab lists an item's pictures and linked files, with the date added and fields you fill in.
const assert=require('node:assert/strict');
const {webkit,chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
  await page.evaluate(()=>{
   window.opened=[];
   window.notesDesktop={openLink:async href=>{opened.push(href)},sqlite:{imageEditing:true,async readImage(){return {extension:'svg',data:btoa('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="red"/></svg>')}},async openImage(lib,hash){opened.push('image:'+hash)}}};
   initManagedImageImports();installDatabase(createEmptyDatabase());autosaveEnabled=false;
   const hash='c'.repeat(64);db.imageAssets={[hash]:{extension:'gif',bytes:10}};storage.handle={sqlite:true,id:'library'};
   const item=createItem(db,'Note');item.title='Project';item.content='Intro\n'+managedImageMarkdown('Site map',hash,'gif')+'\nSee [Report](file:///Users/me/Report.pdf) and https://example.com';
   const other=createItem(db,'Note');other.title='Other';window.ids={item:item.id,other:other.id,hash};
   render();edit(item.id);selectSidebarTab('files');
  });
  // The tab and its icon match the other side panel tabs.
  const icons=await page.evaluate(()=>[...document.querySelectorAll('[data-sidebar-tab]')].map(b=>{const s=b.querySelector('svg'),r=s.getBoundingClientRect(),c=getComputedStyle(b);return [b.dataset.sidebarTab,Math.round(r.width),Math.round(r.height),s.getAttribute('stroke-width'),b.className,c.width,c.padding]}));
  assert.deepEqual(icons.map(i=>i[0]),['properties','headings','files','details']);
  for(const i of icons)assert.deepEqual(i.slice(1),icons[0].slice(1),'same size, stroke and spacing: '+i[0]);
  assert.equal(await page.locator('#sidebarTab-files').getAttribute('aria-label'),'Files');
  // Pictures and file links are listed (web links are not), with File, Date, Notes and From.
  const rows=()=>page.evaluate(()=>[...document.querySelectorAll('#sidebar-files tbody tr')].map(r=>[r.querySelector('.fileLink').textContent,r.querySelector('.fileDate').textContent,...[...r.querySelectorAll('.fileField')].map(i=>i.value)]));
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#sidebar-files th')].map(t=>t.textContent)),['File','Date','Notes','From','+']);
  assert.deepEqual(await rows(),[['Site map','','',''],['Report','','','']],'files already there have no date');
  // Notes and From are stored with the item; Undo restores them.
  await page.locator('#sidebar-files tbody tr').nth(1).locator('.fileField').nth(0).fill('Final version');
  await page.keyboard.press('Enter');
  await page.locator('#sidebar-files tbody tr').nth(1).locator('.fileField').nth(1).fill('Anna');await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(()=>itemById(db,ids.item).fileInfo),{'file:file:///Users/me/Report.pdf':{notes:'Final version',from:'Anna'}});
  assert.ok(await page.evaluate(()=>validateDatabase(db)));
  await page.evaluate(()=>undo());
  assert.deepEqual(await page.evaluate(()=>itemById(db,ids.item).fileInfo),{'file:file:///Users/me/Report.pdf':{notes:'Final version'}});
  await page.evaluate(()=>redo());
  // A column added once appears for every item; its values are per item.
  await page.locator('#sidebar-files .filesAddColumn button').click();
  await page.locator('#modalExtra input').fill('Owner');await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#sidebar-files th')].map(t=>t.textContent)),['File','Date','Notes','From','Owner','+']);
  await page.locator('#sidebar-files tbody tr').nth(0).locator('.fileField').nth(2).fill('Sam');await page.keyboard.press('Enter');
  const col=await page.evaluate(()=>db.settings.fileColumns[0]);assert.equal(col.name,'Owner');
  assert.deepEqual(await page.evaluate(h=>itemById(db,ids.item).fileInfo['image:'+h],await page.evaluate(()=>ids.hash)),{extra:{[col.id]:'Sam'}});
  // A file added now gets today's date.
  await page.evaluate(()=>{const i=itemById(db,ids.other);edit(i.id);$('richEditor').firstElementChild.textContent='[Budget](file:///Users/me/Budget.xlsx)';syncModelFromRich();selectSidebarTab('files')});
  const today=await page.evaluate(()=>displayDate(today()));
  assert.deepEqual(await rows(),[['Budget',today,'','','']]);
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#sidebar-files th')].map(t=>t.textContent)),['File','Date','Notes','From','Owner','+']);
  // Single click shows it in the note; double-click opens it in its app.
  await page.evaluate(()=>edit(ids.item));await page.evaluate(()=>selectSidebarTab('files'));
  await page.locator('#sidebar-files .fileLink',{hasText:'Report'}).click();
  await page.waitForFunction(()=>document.querySelector('#richEditor a.fileRevealFlash'));
  await page.locator('#sidebar-files .fileLink',{hasText:'Report'}).dblclick();
  await page.locator('#sidebar-files .fileLink',{hasText:'Site map'}).dblclick();
  await page.waitForFunction(()=>opened.length===2);
  assert.deepEqual(await page.evaluate(()=>opened),['file:///Users/me/Report.pdf','image:'+await page.evaluate(()=>ids.hash)]);
  await page.locator('#sidebar-files .fileLink',{hasText:'Site map'}).click();
  await page.waitForFunction(()=>document.querySelector('#richEditor [data-mdblock=image].fileRevealFlash'));
  // Columns can be renamed and removed from their header.
  await page.locator('#sidebar-files th',{hasText:'Owner'}).click({button:'right'});
  await page.getByRole('menuitem',{name:'Rename Column…'}).click();
  await page.locator('#modalExtra input').fill('Owner name');await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>db.settings.fileColumns[0].name),'Owner name');
  await page.locator('#sidebar-files th',{hasText:'Owner name'}).click({button:'right'});
  await page.getByRole('menuitem',{name:'Remove Column'}).click();
  await page.getByRole('button',{name:'Remove',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>db.settings.fileColumns),[]);
  assert.equal(await page.evaluate(h=>itemById(db,ids.item).fileInfo['image:'+h],await page.evaluate(()=>ids.hash)),undefined);
  // Alt+F opens the selected item's Files tab, like Alt+D opens Details.
  await page.evaluate(()=>{selectSidebarTab('properties');selected=ids.item;showCalendar();focusOutlineItem(ids.item)});
  await page.keyboard.press('Alt+KeyF');
  assert.equal(await page.evaluate(()=>editorIsOpen()&&sidebarState.tab),'files');
  assert.equal(await page.locator('#sidebarTab-files').getAttribute('data-shortcut'),'Alt+F');
  // Long names wrap within the File column, which keeps its width.
  await page.evaluate(()=>{selectSidebarTab('files');const i=itemById(db,ids.item);i.content+='\nAlso [A very long attachment name that does not fit on one line.pdf](file:///Users/me/Long.pdf)';syncRichFromModel(i);renderFilesPanel($('sidebar-files'),{force:true})});
  const wrap=await page.evaluate(()=>{const cells=[...document.querySelectorAll('#sidebar-files td.fileName')],long=cells.at(-1).querySelector('.fileLink'),short=cells[0].querySelector('.fileLink');return {widths:[...new Set(cells.map(c=>Math.round(c.getBoundingClientRect().width)))],long:long.getBoundingClientRect().height,short:short.getBoundingClientRect().height,text:long.textContent}});
  assert.equal(wrap.widths.length,1,'every File cell has the same width');
  assert.ok(wrap.long>wrap.short*1.6,'the long name wraps onto more lines');
  assert.equal(wrap.text,'A very long attachment name that does not fit on one line.pdf','the whole name is shown');
  // Changes in the editor show straight away, before they're saved: a new file link and a changed link text.
  await page.evaluate(()=>{const a=document.querySelector('#richEditor a[href="file:///Users/me/Report.pdf"]');a.textContent='Report v2';const b=document.createElement('a');b.href='file:///Users/me/New.txt';b.textContent='New notes';$('richEditor').lastElementChild.append(' ',b)});
  await page.waitForFunction(()=>[...document.querySelectorAll('#sidebar-files .fileLink')].map(l=>l.textContent).join('|').includes('Report v2'));
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#sidebar-files .fileLink')].map(l=>l.textContent)),['Site map','Report v2','A very long attachment name that does not fit on one line.pdf','New notes']);
  // One click jumps to the file even while the editor has focus (WebKit scrolled back to the old cursor before).
  await page.evaluate(()=>{const i=itemById(db,ids.item);i.content=Array(60).fill('filler line').join('\n')+'\nSee [Report](file:///Users/me/Report.pdf) end';syncRichFromModel(i);document.querySelector('.documentScroll').scrollTop=0});
  await page.locator('#richEditor > *').first().click();
  await page.locator('#sidebar-files .fileLink',{hasText:'Report'}).click();
  await page.waitForFunction(()=>document.querySelector('#richEditor a.fileRevealFlash'));await page.waitForTimeout(150);
  assert.ok(await page.evaluate(()=>{const a=document.querySelector('#richEditor a[href="file:///Users/me/Report.pdf"]').getBoundingClientRect(),v=document.querySelector('.documentScroll').getBoundingClientRect();return a.top>=v.top&&a.bottom<=v.bottom}),'the link is in view after one click');
  // The link button's tooltip names file links too.
  assert.equal(await page.locator('#editURL').getAttribute('aria-label'),'File Link/URL');
  // The side panel can be widened by dragging its left edge; the width is remembered; double-click resets it.
  const width=()=>page.evaluate(()=>Math.round($('editorSidebar').getBoundingClientRect().width));
  const w0=await width();
  const edge=await page.locator('#sidebarResize').boundingBox();
  await page.mouse.move(edge.x+edge.width/2,edge.y+100);await page.mouse.down();await page.mouse.move(edge.x+edge.width/2-160,edge.y+100,{steps:6});await page.mouse.up();
  assert.ok(Math.abs(await width()-(w0+160))<=2,'dragged wider');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(SIDEBAR_KEY)).width),w0+160);
  await page.locator('#sidebarResize').focus();await page.keyboard.press('ArrowRight');
  assert.ok(Math.abs(await width()-(w0+144))<=2,'arrow keys resize');
  await page.locator('#sidebarResize').dblclick();
  assert.equal(await width(),w0,'double-click resets');
  // An item without files says so.
  await page.evaluate(()=>{const n=createItem(db,'Note');render();edit(n.id);selectSidebarTab('files')});
  assert.match(await page.locator('#sidebar-files').innerText(),/Pictures and files linked from your computer appear here/);
  assert.deepEqual(errors,[]);
  console.log('PASS Files tab: matching icon, pictures and file links, stored Notes/From, library columns, dates, reveal and open');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
