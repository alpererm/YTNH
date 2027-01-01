// Help: a section list on the left with one page on the right, search that narrows the list and marks matches,
// arrow keys between sections, the last section remembered, and Escape or ✕ to close.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1300,height:800}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
 await page.evaluate(()=>{installDatabase(createEmptyDatabase());autosaveEnabled=false;render();showCalendar();try{localStorage.removeItem('ytnh-help-section')}catch{}openHelp()});
 const items=page.locator('.helpNavItem:visible'),title=()=>page.locator('.helpPage>h3').textContent();
 assert.equal(await items.count(),15);
 assert.equal(await title(),'Getting started');
 await page.waitForFunction(()=>document.activeElement.id==='helpSearch');
 assert.equal(await page.locator('#modalOK').isVisible(),false,'no footer button');
 // A bold "Label:" paragraph becomes a subheading.
 await items.filter({hasText:'Outline and items'}).click();
 assert.equal(await title(),'Outline and items');
 assert.ok((await page.locator('.helpPage h4').allTextContents()).includes('Clicking items'));
 // Arrow keys move between sections.
 await page.keyboard.press('ArrowDown');assert.equal(await title(),'The groups in the Outline');
 await page.keyboard.press('ArrowUp');assert.equal(await title(),'Outline and items');
 // Search narrows the list, switches to a matching page and marks the matches.
 await page.locator('#helpSearch').fill('outlook');
 assert.ok((await items.allTextContents()).includes('Outlook calendar'));
 assert.equal(await title(),'Outlook calendar');
 assert.ok(await page.locator('.helpPage mark').count()>0);
 await page.locator('#helpSearch').fill('qqqzzz');
 assert.equal(await items.count(),0);assert.equal(await page.locator('.helpEmpty').isVisible(),true);
 await page.locator('#helpSearch').fill('');assert.equal(await items.count(),15);
 // Shortcut search keeps only matching rows.
 await items.filter({hasText:'Keyboard shortcuts'}).click();await page.locator('#helpSearch').fill('quick open');
 assert.equal(await title(),'Keyboard shortcuts');
 const rows=await page.locator('.helpPage .helpGrid>span:visible').count();assert.ok(rows>=2&&rows<=6,'only matching rows: '+rows);
 // Escape closes; reopening shows the last section.
 await page.locator('#helpSearch').fill('');await page.keyboard.press('Escape');
 if(await page.locator('#modalbg.open').count())await page.keyboard.press('Escape');
 assert.equal(await page.locator('#modalbg.open').count(),0);
 await page.evaluate(()=>openHelp());assert.equal(await title(),'Keyboard shortcuts');
 await page.locator('.helpClose').click();assert.equal(await page.locator('#modalbg.open').count(),0);
 // Other dialogs don't keep Help's layout.
 await page.evaluate(()=>modal('Test','Body','OK',()=>{}));assert.equal(await page.locator('.modal.helpModal').count(),0);
 assert.deepEqual(errors,[]);await browser.close();console.log('PASS Help panes, search, keys, memory and closing');
})().catch(e=>{console.error(e);process.exit(1)});
