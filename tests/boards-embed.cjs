// The Boards app's interface runs inside YTNH (boards-embed.js, built from board/ by
// scripts/build-boards-embed.cjs, started by boards-host.js): it draws its board, takes its keys only while it is
// active and focus is in it, saves through the host, and leaves YTNH's page, ids and settings alone.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process'),path=require('node:path');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 // The built file matches board/.
 execFileSync(process.execPath,[path.resolve(__dirname,'../scripts/build-boards-embed.cjs'),'--check'],{stdio:'inherit'});
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const before=await page.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());render();
  return {status:document.getElementById('status')?.outerHTML||null,font:getComputedStyle(document.body).fontFamily,bg:getComputedStyle(document.body).backgroundColor,keys:Object.keys(localStorage).sort()}});
 await page.evaluate(()=>{
  const c=document.createElement('div');c.id='bxTest';Object.assign(c.style,{position:'fixed',inset:'40px',zIndex:50});document.body.append(c);
  window.saved=[];BoardsHost.mount(c,{load:()=>({doc:BoardModel.sample(),name:'Sample'}),save:d=>saved.push(JSON.parse(JSON.stringify(d)))});BoardsHost.setActive(true);
 });
 await page.waitForFunction(()=>BoardsHost.root.querySelectorAll('.card').length===6);
 // Its ids are its own; YTNH's page keeps its look.
 const after=await page.evaluate(()=>({status:document.getElementById('status')?.outerHTML||null,font:getComputedStyle(document.body).fontFamily,bg:getComputedStyle(document.body).backgroundColor,
   ids:(()=>{const all=[...document.querySelectorAll('[id]')].map(e=>e.id);return all.length===new Set(all).size})(),keys:Object.keys(localStorage).filter(k=>!k.startsWith('ytnh-boards:')).sort()}));
 assert.equal(after.status,before.status,'YTNH #status untouched');assert.equal(after.font,before.font);assert.equal(after.bg,before.bg);assert.ok(after.ids,'no id twice on the page');
 assert.deepEqual(after.keys,before.keys,'Boards settings kept under their own prefix');
 // Select a card and press Delete: the card goes, the host is told.
 const card=BoardsCard=>page.locator('.bx-root .card',{hasText:BoardsCard});
 await card('Set up CI').click();
 await page.keyboard.press('Delete');
 await page.waitForFunction(()=>BoardsHost.root.querySelectorAll('.card').length===5);
 await page.waitForFunction(()=>saved.length&&saved.at(-1).cards.length===5);
 // Undo with the keyboard (focus in the board).
 await page.keyboard.press(process.platform==='darwin'?'Meta+z':'Control+z');
 await page.waitForFunction(()=>BoardsHost.root.querySelectorAll('.card').length===6);
 // Inactive: keys don't reach it.
 await card('Set up CI').click();
 await page.evaluate(()=>BoardsHost.setActive(false));
 await page.keyboard.press('Delete');await page.waitForTimeout(200);
 assert.equal(await page.evaluate(()=>BoardsHost.root.querySelectorAll('.card').length),6,'inactive board ignores keys');
 // Active, but typing in a YTNH field: not its key.
 await page.evaluate(()=>{BoardsHost.setActive(true);const i=document.createElement('input');i.id='ytnhField';document.body.append(i);i.focus()});
 await page.keyboard.press('Delete');await page.waitForTimeout(200);
 assert.equal(await page.evaluate(()=>BoardsHost.root.querySelectorAll('.card').length),6,'keys in YTNH fields stay YTNH’s');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
