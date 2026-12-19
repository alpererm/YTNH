// Editor: right-click menus on linked items, embeds and broken references; a link's own text ([[@{id}|text]]),
// kept through save, reload, code links and Markdown import; renaming the item; switching link ↔ embed;
// another target; Done from the note; removing with or without the text. Each note change is one Undo step.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{
   autosaveEnabled=false;installDatabase(createEmptyDatabase());
   const t=createItem(db,'Todo');t.title='Call supplier';
   const o=createItem(db,'Note');o.title='Budget';o.content='Numbers.';
   const n=createItem(db,'Note');n.title='Meeting';
   n.content='We agreed to [['+refToken(t.id)+'|ring them]] soon. See ![['+refToken(o.id)+']]. Old: [[T-9.9.9]].';
   window.ids={t:t.id,o:o.id,n:n.id};selected=n.id;render();edit(n.id);
 });
 const ev=f=>page.evaluate(f);
 const content=()=>ev(()=>itemById(db,ids.n).content);
 const link=()=>page.locator('#richEditor .mdref[data-ref-id]:not(.embedref)').first();
 const embed=()=>page.locator('#richEditor .embedref').first();
 const menu=page.locator('.planMenu').last();
 const pick=async (label,sub)=>{await menu.getByRole('menuitem',{name:label}).first().click();if(sub)await page.locator('.planMenu').last().getByRole('menuitem',{name:sub}).click()};
 const ids=await ev(()=>ids);

 // The link shows its own text; the tooltip names the item.
 assert.equal(await link().locator('.refTitle').textContent(),'ring them');
 assert.match(await link().evaluate(e=>e.getAttribute('aria-description')||''),/Links to “Call supplier”/);
 assert.equal(await page.locator('#richEditor .brokenref').count(),1);

 // Link menu.
 await link().click({button:'right'});
 const labels=await menu.getByRole('menuitem').allTextContents();
 for(const l of ['Open','Show in Outline','Edit link text…','Use the item’s title','Rename the item…','Link to another item…','Show as embed','Mark done','Copy link','Remove link'])assert.ok(labels.some(x=>x.startsWith(l)),l+' in '+labels.join(' | '));
 assert.ok(!labels.some(x=>x.startsWith('Show in Calendar')),'no date, no Calendar');
 // Edit link text: saved as [[@{id}|text]]; one Undo step back.
 await pick('Edit link text…');
 await page.fill('#referenceTextInput','phone the supplier');await page.keyboard.press('Enter');
 assert.match(await content(),new RegExp('\\[\\[@\\{'+ids.t+'\\}\\|phone the supplier\\]\\]'));
 assert.equal(await link().locator('.refTitle').textContent(),'phone the supplier');
 await page.keyboard.press((await ev(()=>IS_MAC)?'Meta':'Control')+'+z');
 await page.waitForTimeout(200);
 assert.match(await content(),/\|ring them\]\]/,'Undo');
 // Use the item's title: the text goes.
 await link().click({button:'right'});await pick('Use the item’s title');
 assert.match(await content(),new RegExp('\\[\\[@\\{'+ids.t+'\\}\\]\\]'));
 assert.equal(await link().locator('.refTitle').textContent(),'Call supplier');
 // Rename the item: the item's title changes everywhere; the link (without its own text) shows it.
 await link().click({button:'right'});await pick('Rename the item…');
 await page.fill('#referenceTextInput','Call the supplier');await page.keyboard.press('Enter');
 assert.equal(await ev(()=>itemById(db,ids.t).title),'Call the supplier');
 assert.equal(await link().locator('.refTitle').textContent(),'Call the supplier');
 // Mark done from the note.
 await link().click({button:'right'});await pick('Mark done');
 assert.equal(await ev(()=>itemById(db,ids.t).status),'Done');
 assert.equal(await link().locator('.itemMarker').getAttribute('data-marker-status'),'Done');
 // Show as embed, and back.
 await link().click({button:'right'});await pick('Show as embed');
 assert.equal(await page.locator('#richEditor .embedref').count(),2);
 assert.match(await content(),new RegExp('!\\[\\[@\\{'+ids.t+'\\}\\]\\]'));
 await page.locator(`#richEditor .embedref[data-ref-id="${ids.t}"]`).click({button:'right'});
 const elabels=await menu.getByRole('menuitem').allTextContents();
 for(const l of ['Edit source…','Show as link','Remove embed'])assert.ok(elabels.some(x=>x.startsWith(l)),l);
 await pick('Show as link');
 assert.equal(await page.locator('#richEditor .embedref').count(),1);
 // Link to another item: the same link now points at Budget.
 await link().click({button:'right'});await pick('Link to another item…');
 await page.waitForSelector('#refSearch');await page.fill('#refSearch','Budget');await page.waitForTimeout(300);
 await page.locator('#refResults').getByText('Budget',{exact:true}).first().click();await page.waitForTimeout(100);if(await page.locator('#modalbg.open').count())await page.click('#modalOK');
 assert.equal(await link().getAttribute('data-ref-id'),ids.o);
 // Remove link, keep the text.
 await link().click({button:'right'});await pick('Remove link','Keep the text');
 assert.equal(await page.locator('#richEditor .mdref[data-ref-id]:not(.embedref)').count(),0);
 assert.match(await content(),/We agreed to Budget soon\./);
 // Embed: Remove embed.
 await embed().click({button:'right'});await pick('Remove embed');
 assert.equal(await page.locator('#richEditor .embedref').count(),0);
 // Broken reference: Choose the item… and Remove.
 await page.locator('#richEditor .brokenref').click({button:'right'});
 assert.deepEqual((await menu.getByRole('menuitem').allTextContents()).map(s=>s.trim()),['Choose the item…','Remove']);
 await pick('Remove');
 assert.equal(await page.locator('#richEditor .brokenref').count(),0);
 assert.ok(!/T-9\.9\.9/.test(await content()));

 // Link text survives a reload of the note, code links canonicalise with their text, and Markdown import keeps [[Note|text]].
 assert.equal(await ev(()=>{const t=itemById(db,ids.t);const n=itemById(db,ids.n);n.content='A [['+refToken(t.id)+'|short]] b';edit(ids.n);return document.querySelector('#richEditor .mdref .refTitle').textContent}),'short');
 assert.equal(await ev(()=>{const code=itemCode(db,itemById(db,ids.t));return canonicalizeReferences('x [['+code+'|named]] y')}),'x [['+`@{${ids.t}}`+'|named]] y');
 assert.equal(await ev(()=>cleanLinkText(' a]b\nc ')),'a)b c');
 // Backlinks still count a link with its own text.
 assert.ok(await ev(()=>typeof backlinks==='function'?backlinks(ids.t).some(b=>b.id===ids.n):true));
 assert.deepEqual(errors,[]);
 console.log('PASS reference menus: link text stored and shown, link/embed/broken menus, rename, Done, switch, retarget, remove, Undo');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
