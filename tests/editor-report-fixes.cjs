// Fixes from the editor test report (docs/development/EDITOR-TEST-REPORT.md): code-block paste, dividers,
// "***" under text, comparisons that aren't inline Todos, emphasis spacing, code-block keys, cached serialization.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const n=createItem(db,'Note');n.title='Fixes';window.nid=n.id;render();openSelectedInFullEditor(n.id)});
 const M=await page.evaluate(()=>IS_MAC?'Meta':'Control');
 const md=()=>page.evaluate(()=>{syncModelFromRich();return itemById(db,nid).content});
 const reload=()=>page.evaluate(()=>{syncModelFromRich();const i=itemById(db,nid);syncRichFromModel(i);return [...$('richEditor').children].map(b=>(b.dataset.mdblock||'p')+':'+b.textContent.replace(/​/g,''))});
 const setup=(content,text,offset)=>page.evaluate(([c,t,o])=>{const i=itemById(db,nid);i.content=c;syncRichFromModel(i);$('richEditor').focus();
   const w=document.createTreeWalker($('richEditor'),NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const k=n.data.indexOf(t);if(k>=0){const r=document.createRange();r.setStart(n,o==='end'?k+t.length:k+o);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r);return}}throw Error('no '+t)},[content,text,offset]);
 const empty=()=>page.evaluate(()=>{const i=itemById(db,nid);i.content='';syncRichFromModel(i);const e=$('richEditor');e.focus();const r=document.createRange();r.selectNodeContents(e.firstElementChild||e);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r)});
 const paste=text=>page.evaluate(t=>{const dt=new DataTransfer();dt.setData('text/plain',t);document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))},text);

 // 1: pasting several lines into a code block keeps its closing fence and the content after it.
 await setup('```\nx\n```\n\nafter para\n\n# Heading','x','end');await paste('\ny1\ny2');
 assert.equal(await md(),'```\nx\ny1\ny2\n```\n\nafter para\n\n# Heading');
 assert.deepEqual((await reload()).filter(b=>!b.endsWith(':')),['code:```\nx\ny1\ny2\n```','p:after para','h1:Heading']);

 // 8: several lines pasted into an empty note start on the first line.
 await empty();await paste('- a\n- b\n- c');assert.equal(await md(),'- a\n- b\n- c');
 await page.keyboard.type('!');assert.equal(await md(),'- a\n- b\n- c!');

 // 2: Backspace at the start of the line below a divider removes the divider and keeps the text.
 await empty();await page.keyboard.type('alpha');await page.keyboard.press('Enter');await page.keyboard.type('---');await page.keyboard.press('Enter');await page.keyboard.type('beta words');
 await setup(await md(),'beta',0);await page.keyboard.press('Backspace');
 assert.equal(await md(),'alpha\nbeta words');await page.keyboard.press(M+'+z');assert.match(await md(),/beta words$/);

 // 3: a divider directly under text is written as *** (--- would make that text a heading elsewhere) and reads back as a divider.
 await empty();await page.keyboard.type('alpha');await page.keyboard.press('Enter');await page.keyboard.type('---');await page.keyboard.press('Enter');await page.keyboard.type('beta');
 assert.equal(await md(),'alpha\n***\nbeta');assert.deepEqual(await reload(),['p:alpha','hr:','p:beta']);
 await setup('# Title\n---\n\n---\nx','x',0);assert.equal(await md(),'# Title\n---\n\n---\nx');
 await setup('a \\*\\*\\* b','a',0);assert.deepEqual(await reload(),['p:a *** b']);

 // 4: a comparison is text; a Todo still needs the wording right after "<".
 await empty();const count=await page.evaluate(()=>db.items.length);
 await page.keyboard.type('if a < b and c > d ok');assert.equal(await page.evaluate(()=>db.items.length),count);assert.equal(await md(),'if a < b and c > d ok');
 await page.keyboard.type(' <call back>');assert.equal(await page.evaluate(()=>db.items.at(-1).title),'call back');

 // 6: spaces typed at the edge of bold, italic, strikethrough or highlight stay outside the markers.
 await setup('a','a','end');await page.keyboard.press(M+'+b');await page.keyboard.type(' bold');await page.keyboard.press(M+'+b');await page.keyboard.type(' plain');
 assert.equal(await md(),'a **bold** plain');
 await page.evaluate(()=>{const i=itemById(db,nid);syncRichFromModel(i);$('richEditor').firstElementChild.innerHTML='x<em> i </em>y<mark>  </mark>z<s>s </s>.'});assert.equal(await md(),'x *i* y  z~~s~~ .');

 // 9: Down or Right at the end of a code block that ends the note continues below it.
 for(const key of ['ArrowDown','ArrowRight']){await setup('```\nx\n```','x','end');await page.keyboard.press(key);await page.keyboard.type('after');assert.equal(await md(),'```\nx\n```\nafter',key)}
 await setup('```\nx\ny\n```','x','end');await page.keyboard.press('ArrowRight');await page.keyboard.type('R');assert.equal(await md(),'```\nx\nRy\n```');

 // 10: Enter in a code block keeps the line's indentation; Enter on an indented empty last line still leaves the block.
 await setup('```\n    x\n```','x','end');await page.keyboard.press('Enter');await page.keyboard.type('y');assert.equal(await md(),'```\n    x\n    y\n```');
 await page.keyboard.press('Enter');await page.keyboard.press('Enter');await page.keyboard.type('out');assert.equal(await md(),'```\n    x\n    y\n```\nout');

 // 5: cached block Markdown follows every kind of change.
 await setup('1. one\n2. two\n\n- [ ] task\n\npara','two','end');await md();
 await page.keyboard.type(' more');assert.equal(await md(),'1. one\n2. two more\n\n- [ ] task\n\npara');
 await page.locator('#richEditor .md-check').click();assert.equal(await md(),'1. one\n2. two more\n\n- [x] task\n\npara');
 await setup(await md(),'one',0);await page.keyboard.press('Backspace');assert.equal(await md(),'one\n2. two more\n\n- [x] task\n\npara');
 await page.evaluate(()=>{const p=[...$('richEditor').children].find(b=>b.textContent==='para');p.firstChild.data='changed'});assert.match(await md(),/changed$/);
 await page.evaluate(()=>{const p=[...$('richEditor').children].find(b=>b.textContent==='changed');p.dataset.mdblock='h2'});assert.match(await md(),/## changed$/);

 // A file link typed into a long note still gets its added date.
 await page.evaluate(()=>{const i=itemById(db,nid);i.content=Array.from({length:50},(_,k)=>'Line '+k).join('\n');i.fileInfo={};syncRichFromModel(i)});
 await setup(await md(),'Line 20','end');await paste(' [Spec](file:///tmp/spec.pdf)');await md();
 assert.ok(await page.evaluate(()=>itemById(db,nid).fileInfo['file:file:///tmp/spec.pdf']?.added));

 assert.deepEqual(errors,[]);
 console.log('PASS editor report fixes: code-block paste, empty-note paste, divider Backspace, *** dividers, comparisons, emphasis spaces, code-block keys and cached serialization');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
