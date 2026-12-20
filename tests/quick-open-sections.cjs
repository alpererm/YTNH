// Quick Open sections and keys: Selected, Recent, Views and Actions before typing; Tab lists an item's
// actions (its right-click menu) with Status as its own list; Esc and Backspace step back; Mod+Enter marks
// a Todo done and keeps the bar open; Enter and Shift+Enter open the editor; Mod+Alt+Left shows the Outline.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
  const page=await browser.newPage({viewport:{width:1400,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
  const M=await page.evaluate(()=>IS_MAC?'Meta':'Control');
  await page.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());
    const p=createItem(db,'Note');p.title='Project plan';const t=createItem(db,'Todo',p.id);t.title='Check valve tags';const n=createItem(db,'Note');n.title='Meeting notes';
    window.ids={p:p.id,t:t.id,n:n.id};render();selectAndReveal(t.id)});
  const sections=()=>page.locator('#refResults .qoSection').allInnerTexts();
  const titles=()=>page.locator('#refResults .qoRow .qoTitle').allInnerTexts();
  await page.keyboard.press(M+'+KeyK');await page.waitForFunction(()=>document.activeElement.id==='refSearch');
  assert.deepEqual((await sections()).map(s=>s.toUpperCase()),['SELECTED','RECENT','VIEWS','ACTIONS']);
  assert.equal((await titles())[0],'With “Check valve tags”');
  assert.ok((await titles()).includes('Meeting notes'));
  // Tab on the selected item lists its actions; Status opens its own list.
  await page.keyboard.press('Tab');
  assert.deepEqual((await titles()).slice(0,2),['Status','Open']);
  assert.ok((await titles()).includes('Move to…')&&(await titles()).includes('Delete…'));
  await page.keyboard.type('stat');assert.deepEqual(await titles(),['Status']);
  await page.keyboard.press('Enter');assert.deepEqual(await titles(),['Todo','Done','Waiting for','On hold','Cancelled']);
  // Esc steps back to the actions (keeping the filter), Backspace in an empty field to the start.
  await page.keyboard.press('Escape');assert.equal(await page.inputValue('#refSearch'),'stat');
  await page.fill('#refSearch','');await page.keyboard.press('Backspace');
  assert.equal((await sections())[0].toUpperCase(),'SELECTED');
  // Typing: items first, then Create; Mod+Enter marks the Todo done and keeps the bar open.
  await page.keyboard.type('valve');
  assert.equal(await page.locator('#refResults .qoRow').first().getAttribute('data-ref-pick'),await page.evaluate(()=>ids.t));
  await page.keyboard.press(M+'+Enter');
  assert.equal(await page.evaluate(()=>itemById(db,ids.t).status),'Done');
  assert.equal(await page.evaluate(()=>$('modalbg').classList.contains('open')),true);
  await page.keyboard.press(M+'+Enter');
  assert.equal(await page.evaluate(()=>itemById(db,ids.t).status),'Todo');
  // Mod+Alt+Left shows the item in the Outline.
  await page.fill('#refSearch','meeting');await page.keyboard.press(M+'+Alt+ArrowLeft');
  await page.waitForFunction(()=>!$('modalbg').classList.contains('open'));
  assert.equal(await page.evaluate(()=>selected),await page.evaluate(()=>ids.n));
  // Shift+Enter opens the editor, like Enter.
  await page.keyboard.press(M+'+KeyK');await page.waitForFunction(()=>document.activeElement.id==='refSearch');
  await page.keyboard.type('project plan');await page.keyboard.press('Shift+Enter');
  await page.waitForFunction(()=>document.activeElement.id==='richEditor');
  assert.equal(await page.evaluate(()=>editorDocument()?.id),await page.evaluate(()=>ids.p));
  // Views: switching from the bar marks the new view as current next time.
  await page.keyboard.press(M+'+KeyK');await page.waitForFunction(()=>document.activeElement.id==='refSearch');
  await page.keyboard.type('calendar view');
  await page.locator('#refResults .qoRow').filter({has:page.locator('.qoTitle',{hasText:/^Calendar$/})}).click();
  assert.equal(await page.evaluate(()=>$('layout').dataset.view),'calendar');
  assert.deepEqual(errors,[]);
  console.log('PASS Quick Open sections, Tab actions, back steps, Mod+Enter, Show in Outline, Shift+Enter and views');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
