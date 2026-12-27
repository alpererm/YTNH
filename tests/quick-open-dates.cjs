// Quick Open: Enter on a date chosen after ! or @ writes the date; the next Enter creates the Todo with it.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 const page=await browser.newPage({viewport:{width:1300,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve(__dirname,'..','app.html')).href);
 const day=n=>page.evaluate(n=>{const d=new Date(today()+'T12:00:00');d.setDate(d.getDate()+n);return iso(d)},n);
 const run=async(steps,due,scheduled)=>{
  await page.evaluate(()=>{installDatabase(createEmptyDatabase());autosaveEnabled=false;render();openQuickOpen()});
  const field=page.locator('#refSearch');await field.waitFor();await page.waitForFunction(()=>document.activeElement?.id==='refSearch');
  for(const [key,value] of steps){if(key==='type')await page.keyboard.type(value);else await page.keyboard.press(value)}
  // The date is in the text, the list is closed and nothing is created yet.
  for(const date of [due,scheduled].filter(Boolean))assert((await field.inputValue()).includes(date.split('-').reverse().join('/')));
  assert.equal(await page.evaluate(()=>dateSuggestions.classList.contains('hidden')),true);
  assert.equal(await page.evaluate(()=>db.items.length),0);
  await page.keyboard.press('Enter');await page.waitForFunction(()=>db.items.length===1);
  assert.deepEqual(await page.evaluate(()=>{const i=db.items[0];return [i.type,i.title,i.dueDate||null,i.scheduledDates||[]]}),['Todo','Call bank',due,scheduled?[scheduled]:[]]);
 };
 const tomorrow=await day(1),in2=await day(2);
 await run([['type','Call bank !'],['key','ArrowRight'],['key','Enter']],tomorrow,null);
 await run([['type','Call bank @'],['key','ArrowRight'],['key','Enter']],null,tomorrow);
 await run([['type','Call bank @tomorrow'],['key','Enter']],null,tomorrow);
 await run([['type','Call bank !'],['key','ArrowRight'],['key','Enter'],['type','@'],['key','ArrowRight'],['key','ArrowRight'],['key','Enter']],tomorrow,in2);
 assert.deepEqual(errors,[]);await browser.close();console.log('4 Quick Open date checks passed');
})().catch(e=>{console.error(e);process.exit(1)});
