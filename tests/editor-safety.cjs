// Bugs found in the 12/2026 editor check: text typed on dividers, beside tables and in code blocks at the top of a
// note, joining lines, select all in a table, ticks and Undo, links with brackets, and the side panels' fields.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 await page.clock.setFixedTime(new Date('2026-12-27T09:00:00Z'));
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=()=>page.waitForTimeout(80),M=await ev(()=>IS_MAC?'Meta':'Control');
 const keys=async(...list)=>{for(const k of list)k.startsWith('t:')?await page.keyboard.type(k.slice(2)):await page.keyboard.press(k.replace('Mod',M))};
 const open=async md=>{await ev(md=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.name='T.ytnh';const i=createItem(db,'Note',null);i.title='Item';i.content=md;window.cur=i.id;render();edit(i.id);$('richEditor').focus()},md)};
 // The cursor at the start or end of a block's text (a table's cell with "cell").
 const at=(index,end=true,cell=null)=>ev(([index,end,cell])=>{const block=$('richEditor').children[index],host=cell===null?block:block.querySelectorAll('td,th')[cell];
   const w=document.createTreeWalker(host,4),texts=[];let n;while(n=w.nextNode())if(!n.parentElement.closest('.md-fence,.md-list-marker'))texts.push(n);
   const t=end?texts.at(-1):texts[0],r=document.createRange();if(t)r.setStart(t,end?t.length:0);else r.selectNodeContents(host);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r);rememberRichSelection()},[index,end,cell]);
 // What is saved, which must also be what shows after opening the item again.
 const saved=async()=>{const r=await ev(()=>{syncModelFromRich();const plain=e=>{const c=e.cloneNode(true);c.querySelectorAll('.md-fence,.md-list-marker,.md-check').forEach(n=>n.remove());return c.textContent.replace(/[\u200b\s]/g,'')};
   const text=itemById(db,cur).content,d=document.createElement('div');d.innerHTML=markdownToEditorHTML(text);return {text,shown:plain($('richEditor')),again:plain(d)}});
   assert.equal(r.shown,r.again,'reopens as shown: '+r.text);return r.text};
 const T='| a | b |\n|---|---|\n| 1 | 2 |',C='```\nfoo\n```';
 const check=async(name,md,place,list,want)=>{await open(md);await at(...place);await keys(...list);assert.equal(await saved(),want,name)};

 // Dividers hold no text: what is typed goes on a line below.
 await check('down onto a divider','para\n\n---\nend',[1],['ArrowDown','t:hello'],'para\n\n---\nhello\nend');
 await check('right onto a divider','para\n---\nend',[0],['ArrowRight','t:hello'],'para\n***\nhello\nend');
 await check('Enter on a divider','para\n\n---\nend',[1],['ArrowDown','Enter','t:x'],'para\n\n---\nx\nend');
 // Tables, code blocks and the line below them.
 await check('Backspace below a table',`${T}\nline`,[1,false],['Backspace','t:x'],'| a | b |\n|---|---|\n| 1 | 2x |\nline');
 await check('Backspace on an empty line below a table',`${T}\n\nline`,[1],['Backspace'],`${T}\nline`);
 await check('Backspace below code',`p\n${C}\nline\n- l`,[2,false],['Backspace','t:x'],'p\n```\nfoox\n```\nline\n- l');
 await check('Alt+Backspace below code',`p\n${C}\nline`,[2,false],['Alt+Backspace'],`p\n${C}\nline`);
 await check('Alt+Backspace at the start of code',`one\n${C}\nz`,[1,false],['Alt+Backspace'],`one\n${C}\nz`);
 await check('Delete at the end of code',`${C}\nline`,[0],['Delete'],`${C}\nline`);
 await check('Delete above a table',`para\n${T}\nend`,[0],['Delete','t:Z'],`paraZ\n${T}\nend`);
 await check('Delete above code',`para\n${C}\nend`,[0],['Delete','t:Z'],`paraZ\n${C}\nend`);
 await check('Delete on an empty line above a table',`a\n\n${T}`,[1],['Delete'],`a\n${T}`);
 await check('Delete above a divider','a\n\n---\nb',[1],['Delete'],'a\n\nb');
 await open(T);await ev(()=>{const b=$('richEditor').firstElementChild,r=document.createRange();r.setStart(b,b.childNodes.length);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r)});await keys('t:x');assert.equal(await saved(),'| a | b |\n|---|---|\n| 1 | 2x |');
 // A code block at the top of a note.
 await open(C+'\nz');await page.locator('#editorTitle').click();await keys('Enter','t:X');assert.equal(await saved(),'```\nXfoo\n```\nz','from the title');
 await check('Tab in the first code block',C+'\nz',[0],['Enter','t:X','Tab','t:Y'],'```\nfoo\nX\tY\n```\nz');
 await check('leaving the first code block',C,[0],['Enter','Enter','t:after'],C+'\nafter');
 // Splitting a line at the end of a link, code or bold text.
 for(const mark of ['[li nk](https://a.b)','`co de`','**bo ld**','~~st~~','==st=='])for(const extra of [[],['Enter']]){
   await open('see '+mark+'\nend');await ev(()=>{const e=$('richEditor').firstElementChild.lastElementChild,r=document.createRange();r.setStart(e.lastChild,e.lastChild.length);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r)});
   await keys('Enter',...extra,'t:next');assert.equal(await saved(),'see '+mark+'\n'+(extra.length?'\n':'')+'next\nend');
 }
 // List marks that are only text stay text.
 await check('a space, then a number','a',[0],['Enter','t: 1. x'],'a\n 1\\. x');
 await check('a space, then a dash','a',[0],['Enter','t: - x'],'a\n \\- x');
 await check('a dash after a line break','- a',[0],['Shift+Enter','t:- x'],'- a\n\\- x');

 // Delete joins the next line, and other lines keep their ticks.
 await check('Delete above a ticked item','- [ ] milk\n- [x] eggs\n- [x] tea',[0],['Delete'],'- [ ] milkeggs\n- [x] tea');
 await check('Delete above a list','x\n1. a\n2. b',[0],['Delete','t:Z'],'xZa\n2. b');
 await check('Delete inside a line','abc\nd',[0,false],['Delete'],'bc\nd');
 // Select all: a cell first, then the note; nothing of a code block is left behind.
 await check('select all in a cell',`a\n${T}\nend`,[1,true,2],['Mod+a','t:Z'],'a\n| a | b |\n|---|---|\n| Z | 2 |\nend');
 await check('select all twice in a cell',`a\n${T}\nend`,[1,true,2],['Mod+a','Mod+a','Backspace'],'');
 for(const [md,list,want] of [['a\n'+C,['Backspace'],''],['a\n'+C,['t:Z'],'Z'],[C+'\nb',['Backspace'],'```\n\n```'],['a\n'+T,['t:Z'],'Z'],[T+'\nb',['t:Z'],'Z'],['---\nb',['t:Z'],'Z'],['# h\n- [x] c',['t:Z'],'# Z']])await check('select all in '+md,md,[md.endsWith('\nb')?-1+md.split('\n').length-(md.startsWith('|')?2:md.startsWith('`')?2:0):0],['Mod+a',...list],want);
 // A selection from a line into the middle of a table leaves the table alone.
 await open(`para\n${T}\nend`);await ev(()=>{const e=$('richEditor'),r=document.createRange();r.setStart(e.children[0].firstChild,2);r.setEnd(e.querySelectorAll('td')[0].firstChild,1);getSelection().removeAllRanges();getSelection().addRange(r)});await keys('Backspace');assert.equal(await saved(),`pa\n${T}\nend`);
 // Cutting several cells empties them.
 await open(T);await ev(()=>{const c=$('richEditor').querySelectorAll('td'),r=document.createRange();r.setStart(c[0].firstChild,0);r.setEnd(c[1].firstChild,1);getSelection().removeAllRanges();getSelection().addRange(r)});await keys('Mod+x');assert.equal(await saved(),'| a | b |\n|---|---|\n|  |  |');
 // A tick is one Undo step of its own.
 await open('- [ ] one\n- [ ] two');await at(0);await keys('t:X');await page.locator('#richEditor .md-check').nth(1).click();await settle();assert.equal(await saved(),'- [ ] oneX\n- [x] two');
 await ev(()=>undo());assert.equal(await saved(),'- [ ] oneX\n- [ ] two');await ev(()=>undo());assert.equal(await saved(),'- [ ] one\n- [ ] two');await ev(()=>{redo();redo()});assert.equal(await saved(),'- [ ] oneX\n- [x] two');
 // Bold text turns plain at the first press; Tab stays in the text.
 await check('unbold all','**bold text**',[0],['Mod+a','Mod+b'],'bold text');
 await check('bold when only a part is bold','a **b**',[0],['Mod+a','Mod+b'],'**a b**');
 await open('word');await at(0);await keys('Tab');assert.equal(await ev(()=>document.activeElement.id),'richEditor');

 // Pasting a table, code or a divider into a line keeps the text after the cursor.
 for(const [own,want] of [['| q |\n|---|\n| w |','ab\n| q |\n|---|\n| w |\ncd\nend'],[C,'ab\n'+C+'\ncd\nend'],['x\n\n---','abx\n\n---\ncd\nend']]){
   await open('abcd\nend');await ev(()=>{const r=document.createRange();r.setStart($('richEditor').firstElementChild.firstChild,2);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r)});
   await ev(own=>{const d={getData:t=>t==='application/x-ytnh-markdown'?own:t==='text/html'?'<p>x</p>':''},e=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(e,'clipboardData',{value:d});$('richEditor').dispatchEvent(e)},own);
   assert.equal(await saved(),want);
 }
 // Links to files with brackets in their names.
 const link='x [Rep](file:///U/R%20(1).pdf) y';await open(link);
 assert.deepEqual(await ev(()=>[$('richEditor').querySelector('a').getAttribute('href'),itemFileEntries(itemById(db,cur).content).map(f=>f.href)]),['file:///U/R%20(1).pdf',['file:///U/R%20(1).pdf']]);
 await at(0);await keys('t:!');assert.equal(await saved(),link+'!');
 assert.deepEqual(await ev(()=>['[a](https://a.b/c_(d)) (see [b](https://a.b/c))','[w](file:///U/R%20(1%29.pdf) (z)'].map(m=>{const d=document.createElement('div');d.innerHTML=markdownToEditorHTML(m);return [...d.querySelectorAll('a')].map(a=>a.getAttribute('href'))})),[['https://a.b/c_(d)','https://a.b/c'],['file:///U/R%20(1%29.pdf']]);
 // Fields typed for such a file under its old, cut-off name are kept.
 assert.deepEqual(await ev(()=>{const c=JSON.parse(JSON.stringify(db));c.items[0].fileInfo={'file:file:///U/R%20(1':{extra:{n:'mine'}}};return migrateDatabase(c).items[0].fileInfo}),{'file:file:///U/R%20(1).pdf':{extra:{n:'mine'}}});
 // Removing a link changes nothing else in the note.
 const remove=async(md,n)=>{await open(md);await ev(n=>{const i=itemById(db,cur);deleteItemFile(i,itemFileEntries(i.content)[n])},n);await page.getByRole('button',{name:'Remove Link',exact:true}).click();await settle();return saved()};
 assert.equal(await remove(link,0),'x y');
 assert.equal(await remove('- a\n    - [g](file:///tmp/g.txt)  two  spaces\n    - child\n\n\n\n```\nx\n\n\n\ny\n```',0),'- a\n    - two  spaces\n    - child\n\n\n\n```\nx\n\n\n\ny\n```');
 assert.equal(await remove('a\n[g](file:///tmp/g.txt)\nsee [g](file:///tmp/g.txt).',0),'a\nsee.');

 // The side panels: the first click on another item counts, tags are saved on leaving the field, dates are read or refused.
 const items=()=>ev(()=>{installDatabase(createEmptyDatabase());for(const t of ['Alpha','Beta','Gamma'])createItem(db,'Todo',null).title=t;window.A=db.items[0].id;render();showCalendar();setItemPanel(true)});
 const row=async(t,twice)=>{const r=page.locator('#tree .row',{hasText:t}).first();twice?await r.dblclick():await r.click();await settle()},chosen=()=>ev(()=>itemById(db,selected)?.title),vis=q=>page.locator(q).filter({visible:true});
 await items();await row('Alpha');await vis('#itemPanel textarea').first().click();await page.keyboard.type('XX');await row('Beta');assert.equal(await chosen(),'Beta');assert.match(await ev(()=>itemById(db,A).title),/XX/);
 await items();await row('Alpha');await vis('#itemPanel .dayFirstText').last().click();await page.keyboard.type('15/01/2027');await row('Beta');assert.deepEqual([await chosen(),await ev(()=>itemById(db,A).dueDate)],['Beta','2027-01-15']);
 await items();await row('Alpha');await vis('#itemPanel [data-bp=tag]').first().click();await page.keyboard.type('two');await row('Beta');assert.deepEqual(await ev(()=>db.items.map(i=>i.explicitTags||[])),[['two'],[],[]]);
 await items();await row('Alpha',true);const due=()=>vis('#editor .dayFirstText').nth(1);
 for(const [typed,want] of [['5/1/27','2027-01-05'],['06.01.2027','2027-01-06'],['7-1-2027','2027-01-07']]){await due().click();await keys('Mod+a','t:'+typed,'Tab');await settle();assert.equal(await ev(()=>itemById(db,A).dueDate),want)}
 await due().click();await keys('Mod+a','t:31/02/2027','Tab');await settle();
 assert.deepEqual([await ev(()=>itemById(db,A).dueDate),await due().getAttribute('aria-invalid')],['2027-01-07','true']);assert.match(await ev(()=>$('toast').textContent),/31\/02\/2027.*isn’t saved/);
 // Closing the search with Esc returns to the item in the editor, whatever is selected.
 await ev(()=>{selected=db.items[1].id;$('richEditor').focus()});await page.keyboard.press(M+'+Shift+f');await page.locator('#search').fill('gam');await page.keyboard.press('Escape');assert.equal(await ev(()=>$('editorTitle').value),'Alpha');

 assert.deepEqual(errors,[]);console.log('PASS dividers, tables, code blocks, joining lines, select all, ticks, links with brackets, panel fields');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
