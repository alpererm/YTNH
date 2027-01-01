// Faults found in the January 2027 check of the editor: line breaks inside bullets, lists from Word, Google Docs and
// web pages, letters typed with two keys, == with spaces, {1, 2}, Find with Turkish letters, opening a search result
// at the place found, { around a selection, and what screen readers are told.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const engine=process.env.BROWSER_ENGINE==='webkit'?webkit:chromium,browser=await engine.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=(ms=90)=>page.waitForTimeout(ms),key=k=>page.keyboard.press(k),type=t=>page.keyboard.type(t),M=await ev(()=>IS_MAC?'Meta':'Control');
 const open=async(md,title='Item')=>{await ev(([md,title])=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.name='T.ytnh';const i=createItem(db,'Note',null);i.title=title;i.content=md;window.cur=i.id;render();edit(i.id);$('richEditor').focus()},[md,title]);await settle()};
 const md=()=>ev(()=>{syncModelFromRich();return itemById(db,cur).content});
 const shown=()=>ev(()=>[...$('richEditor').children].map(b=>b.dataset.mdblock+'|'+b.innerText.replace(/\u200b/g,'').trim()));
 const end=async()=>{await ev(()=>{const b=$('richEditor').lastElementChild,r=document.createRange();r.selectNodeContents(b);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);rememberRichSelection()})};
 const reopen=async()=>{const text=await md(),before=await shown();await ev(()=>{const i=itemById(db,cur);editorDisplayedId=null;edit(i.id)});await settle();assert.deepEqual(await shown(),before,'reopens as shown');assert.equal(await md(),text,'opening changes nothing')};

 // Shift+Enter inside a bullet, numbered line, checklist, quote and heading.
 for(const [start,kind] of [['- one','ul'],['1. one','ol'],['- [ ] one','check'],['> one','quote'],['## one','h2']]){
   await open(start);await end();await key('Shift+Enter');await type('two');await settle();
   assert.equal(await md(),start+'<br>two');assert.equal(await ev(()=>$('richEditor').children.length),1);assert.match((await shown())[0],/one\n+two/);await reopen();
   assert.equal(await ev(()=>$('richEditor').firstElementChild.dataset.mdblock),kind);
 }
 // The characters <br> typed in a bullet stay characters; in a paragraph they were never a break.
 await open('- a');await end();await type(' <br> x');await settle();assert.match(await md(),/^- a \\<br> x$/);await reopen();assert.match((await shown())[0],/a <br> x/);
 await open('text <br> here');assert.equal(await md(),'text <br> here');await open('- see `<br>` tag');assert.equal(await md(),'- see `<br>` tag');assert.match((await shown())[0],/see <br> tag/);
 // A line break in a paragraph is as before, and a heading with one is one line in the Headings tab and in search.
 await open('one');await end();await key('Shift+Enter');await type('two');await settle();assert.equal(await md(),'one\ntwo');
 await open('## a<br>b');assert.deepEqual(await ev(()=>documentHeadings().map(h=>h.text)),['a b']);assert.equal(await ev(()=>descriptionSearchText('- a<br>b')),'- a b');
 console.log('PASS Shift+Enter inside bullets, checklists, quotes and headings survives reopening');

 // Pasting.
 const html=async h=>{await open('');const r=await ev(h=>{const d=new DataTransfer();d.setData('text/plain','x\ny');d.setData('text/html',h);document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}));syncModelFromRich();return itemById(db,cur).content},h);await reopen();return r};
 const mark=(m,n)=>`<span style="mso-list:Ignore">${m}<span style="font:7.0pt">&nbsp;&nbsp;&nbsp; </span></span>`,word=(level,m,t)=>`<p class=MsoListParagraph style="text-indent:-.25in;mso-list:l0 level${level} lfo1">${mark(m)}${t}<o:p></o:p></p>`;
 assert.equal(await html(word(1,'·','First')+word(2,'o','Sub <b>bold</b>')+word(1,'·','Third')+word(1,'1.','Step')+word(1,'2.','Next')),'- First\n    - Sub **bold**\n- Third\n1. Step\n2. Next');
 assert.equal(await html('<p class=MsoNormal>A</p><p class=MsoNormal><b><o:p>&nbsp;</o:p></b></p><p class=MsoNormal>B</p>'),'A\n\nB');
 assert.equal(await html('<b style="font-weight:normal;" id="docs-internal-guid-1"><p><span style="font-weight:400">One </span><span style="font-weight:700">bold</span></p><p><span>Two</span></p><ul><li><p><span>a</span></p></li><ul><li><p>deep</p></li></ul><li><p>b</p></li></ul></b>'),'One **bold**\nTwo\n- a\n    - deep\n- b');
 assert.equal(await html('<ul><li><p>one</p><p>more</p></li><li>two<ol><li>x</li></ol></li></ul>'),'- one<br>more\n- two\n    1. x');
 assert.equal(await html('<ul><li><input type="checkbox"> a</li><li><label><input type="checkbox" checked> b</label></li></ul><ul><li role="checkbox" aria-checked="true">c</li></ul>'),'- [ ] a\n- [x] b\n- [x] c');
 assert.equal(await html('<blockquote><p>q1</p><p>q2</p></blockquote><span><div>in a span</div><div>next</div></span>'),'> q1\n> q2\nin a span\nnext');
 console.log('PASS lists from Word, text from Google Docs, two paragraphs in one bullet, ticked lists and quotes');

 // Signs with spaces beside them, and braces around numbers.
 await open('');await type('if x == 1 and y == 2 then a ~~ b ~~ c ');await settle();assert.equal(await ev(()=>$('richEditor').querySelectorAll('mark,s').length),0);await reopen();
 await open('');await type('so ==this== counts ');await settle();assert.equal(await ev(()=>$('richEditor').querySelector('mark')?.textContent),'this');await reopen();
 await open('');await type('The set {1, 2} and {buy milk} ');await settle();assert.deepEqual(await ev(()=>db.items.filter(i=>i.type==='Todo').map(i=>i.title)),['buy milk']);assert.match((await shown())[0],/The set \{1, 2\} and/);
 console.log('PASS == and ~~ beside spaces and {1, 2} stay text');

 // { around selected words keeps the cursor before }, and one } makes the Task.
 await open('call Anna today');await ev(()=>{const t=$('richEditor').firstElementChild.firstChild,r=document.createRange();r.setStart(t,0);r.setEnd(t,9);getSelection().removeAllRanges();getSelection().addRange(r);rememberRichSelection()});
 await type('{');await settle();await type('}');await settle();assert.deepEqual(await ev(()=>db.items.filter(i=>i.type==='Todo').map(i=>i.title)),['call Anna']);assert.doesNotMatch((await shown())[0],/[{}]/);

 // A letter typed with two keys (´ then e) is its own Undo step.
 if(engine===chromium){
   await open('');const cdp=await page.context().newCDPSession(page);await type('word');await ev(()=>{forceRichHistoryCheckpoint()});await settle();
   await cdp.send('Input.imeSetComposition',{text:'´',selectionStart:1,selectionEnd:1});assert.equal(await ev(()=>editorComposing),true);
   await cdp.send('Input.insertText',{text:'é'});await settle();assert.equal(await ev(()=>editorComposing),false);assert.equal(await md(),'wordé');
   await key(M+'+z');await settle();assert.equal(await md(),'word');
   await open('');await cdp.send('Input.imeSetComposition',{text:'´',selectionStart:1,selectionEnd:1});await cdp.send('Input.insertText',{text:'é'});await settle();assert.equal(await md(),'é');await key(M+'+z');await settle();assert.equal(await md(),'');
   console.log('PASS { around a selection; é typed with two keys is one Undo step');
 }

 // Find: capitals, accents and Turkish ı/i as in Quick Open; replacing keeps the rest.
 await open('İstanbul, istanbul, ISTANBUL\nışık IŞIK Işık\nU\u0308ber');await key(M+'+f');
 const find=async q=>{await page.locator('#documentFindBar input').first().fill(q);await settle();return ev(()=>$('documentFindBar').querySelector('output').textContent)};
 assert.equal(await find('istanbul'),'1/3');assert.equal(await find('ışık'),'1/3');assert.equal(await find('über'),'1/1');
 assert.deepEqual(await ev(()=>searchFoldedRanges('xİstanbul','istanbul')),[[1,9]]);assert.deepEqual(await ev(()=>searchFoldedRanges('U\u0308ber','uber')),[[0,5]]);
 console.log('PASS Find treats Turkish letters as Quick Open does');

 // A search result opens where the words are, marked for a moment; from the Outline and from Quick Open.
 const long=Array.from({length:200},(_,n)=>'Line '+n).join('\n')+'\nneedle phrase here';
 const place=()=>ev(()=>{const r=[...$('richEditor').children].find(x=>/needle/.test(x.textContent)).getBoundingClientRect(),b=document.querySelector('.documentScroll').getBoundingClientRect();return {visible:r.top>=b.top&&r.bottom<=b.bottom,marked:!!(globalThis.CSS?.highlights?.get('found-text')||document.querySelector('.foundTextBlock')),scroll:document.querySelector('.documentScroll').scrollTop}});
 const search=async q=>{if(!await page.locator('#search').isVisible())await page.locator('#outlineSearchButton').click();await page.locator('#search').fill(q);await settle(250)};
 const closed=async title=>{await open(long,title);await ev(()=>{editorLocations?.clear?.();closeRightEditor();focusOutlineItem(cur)});await settle()};
 await closed('Long log');await search('needle phrase');await page.locator('#tree .row .title',{hasText:'Long log'}).dblclick();await settle(300);
 let p=await place();assert(p.visible&&p.marked,'from the Outline '+JSON.stringify(p));
 await closed('Long log');await ev(()=>openQuickOpen());await page.locator('#refSearch').fill('needle phrase');await settle(200);await key('Enter');await settle(300);
 if(!await ev(()=>editorIsOpen())){await ev(()=>openSelectedInFullEditor(cur))}
 p=await place();assert(p.visible,'from Quick Open '+JSON.stringify(p));
 // Words of the title: the note opens at its top.
 await closed('Needle notes');await search('needle');await page.locator('#tree .row .title',{hasText:'Needle notes'}).dblclick();await settle(300);p=await place();assert.equal(p.scroll,0);assert.equal(p.marked,false);
 console.log('PASS a search result opens at the place found');

 // Screen readers: messages are announced and days have names.
 await ev(()=>toast('Marked done',1000,{label:'Undo',run(){}}));await settle(150);assert.equal(await page.locator('#announcer[aria-live=polite]').textContent(),'Marked done. Undo');
 await ev(()=>{closeRightEditor();calendarMode='weeks';jumpToDate('2027-01-01')});await settle(200);assert.equal(await page.locator('.day[data-date="2027-01-01"]').getAttribute('aria-label'),'Friday, 1 January 2027');
 console.log('PASS messages and days are named for screen readers');
 // A rule like ":has(…) > :not(…)" makes Chromium recheck every row of the Outline at each key typed in a note, also while its view is hidden.
 {const fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'..'),css=[...fs.readdirSync(path.join(root,'styles')).filter(f=>f.endsWith('.css')).map(f=>'styles/'+f),'board/board.css','planner.css'];
 for(const f of css)for(const line of fs.readFileSync(path.join(root,f),'utf8').split('\n'))assert(!/:has\(.*\)\s*[> ]\s*:not\([^{]*\{/.test(line.split('{')[0]+'{')||/^\s*(\/\*|whole)/.test(line),f+': '+line.slice(0,160));}
 console.log('PASS no style rule makes typing slow in a large library');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
