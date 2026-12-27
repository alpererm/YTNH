// The board's side panel in the editor's design. Properties: the editor's date fields (type DD/MM/YYYY; the dates as
// chips below; × removes one), Due in its own field, tags inside one field, Order under a bold heading, actions as
// links. Display, beside the view's name: labels above the fields, two short ones to a line, on/off options as checkboxes, date formats
// named Day, Date, Week… with the examples as tooltips. Its Arrows part:
// each type on one line with Show · Fade · Hide, "Arrow types…" as a link.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1400,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(require('node:url').pathToFileURL(require('node:path').join(__dirname,'..','app.html')).href);
 const ids=await page.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());
  const a=createItem(db,'Todo');a.title='Pack boxes';a.explicitTags=['move'];const b=createItem(db,'Todo');b.title='Ship crates';orderLink(a.id,b.id);
  selected=null;render();focusAppArea(5);return {a:a.id}});
 await page.waitForSelector('#calendarBody .bx-root .card');
 if(!await page.evaluate(()=>boardPanelShown()))await page.evaluate(()=>setBoardPanel(true));
 await page.locator('#calendarBody .bx-root .card',{hasText:'Pack boxes'}).first().click();
 const card=page.locator('#bx-pane .bxCard');await card.waitFor();
 assert.deepEqual(await card.locator('.bpLabel').allTextContents(),['Plan as','Status','Scheduled','Due','Tags']);
 assert.deepEqual(await card.locator('.bpHeading').allTextContents(),['Order']);
 assert.equal(await card.locator('.itemHistory').evaluate(e=>e.open),false);
 assert.equal(await card.locator('.bpTitle').inputValue(),'Pack boxes');
 assert.equal(await card.locator('.bpOpen').evaluate(b=>getComputedStyle(b).borderTopWidth),'0px','actions are links');
 // Scheduled: typed into the editor's field, shown as a chip, removed with ×.
 const sched=card.locator('.bpDateBox').first().locator('.dayFirstText');
 assert.equal(await sched.getAttribute('placeholder'),'Add date');
 await sched.fill('24/12/2026');await sched.press('Enter');
 await page.waitForFunction(id=>itemById(db,id).scheduledDates?.includes('2026-12-24'),ids.a);
 const chip=page.locator('#bx-pane .bxCard .datechip');await chip.waitFor();
 assert.match(await chip.textContent(),/24\/12\/2026/);
 await chip.locator('.dateRemoveBtn').click();
 await page.waitForFunction(id=>!(itemById(db,id).scheduledDates||[]).length,ids.a);
 assert.equal(await page.locator('#bx-pane .bxCard .datechip').count(),0);
 // Due: the date sits in its own field.
 const due=page.locator('#bx-pane .bxCard .bpDateBox').nth(1).locator('.dayFirstText');
 await due.fill('31/12/2026');await due.press('Enter');
 await page.waitForFunction(id=>itemById(db,id).dueDate==='2026-12-31',ids.a);
 assert.equal(await page.locator('#bx-pane .bxCard .bpDateBox').nth(1).locator('.dayFirstText').inputValue(),'31/12/2026');
 // Tags: the chips inside the field; Enter adds, × removes.
 const tagField=page.locator('#bx-pane .bxCard .tagField');
 assert.deepEqual(await tagField.locator('.tagChip').allTextContents(),['#move×']);
 await tagField.locator('[data-bp=tag]').fill('urgent');await tagField.locator('[data-bp=tag]').press('Enter');
 await page.waitForFunction(id=>(itemById(db,id).explicitTags||[]).includes('urgent'),ids.a);
 await page.locator('#bx-pane .bxCard .tagChip',{hasText:'move'}).locator('button').click();
 await page.waitForFunction(id=>!(itemById(db,id).explicitTags||[]).includes('move'),ids.a);
 // Display, beside the view's name: labels above, Group and In box side by side, Headers as checkboxes.
 await page.click('#bx-displayBtn');
 await page.locator('#bx-displayPop .segstrip button',{hasText:'Layout'}).click();
 const box=async k=>page.locator(`#bx-displayPop [data-k=${k}]`).evaluate(e=>{const r=e.getBoundingClientRect(),l=e.querySelector('label').getBoundingClientRect(),s=e.querySelector('select')?.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,labelAbove:!s||l.bottom<=s.top+1}});
 const inbox=await box('inbox'),pane=await page.locator('#bx-displayPop .segbody').evaluate(e=>e.getBoundingClientRect().width);
 assert.ok(inbox.labelAbove,'the label sits above its field');
 assert.ok(inbox.w<pane*0.6,'In box is half the width');
 const hdr=page.locator('#bx-displayPop [data-k=headers] .chip').first();
 assert.equal(await hdr.evaluate(e=>getComputedStyle(e,'::before').width),'13px','a checkbox');
 assert.equal(await hdr.evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)','no pill');
 const on=await hdr.getAttribute('aria-pressed');await hdr.click();
 await page.waitForFunction(was=>document.querySelector('#bx-displayPop [data-k=headers] .chip').getAttribute('aria-pressed')!==was,on);
 // Dates shown as: short names in the lists, each example as a tooltip (also on the field, for the one chosen).
 await page.locator('#bx-displayPop .segstrip button',{hasText:'Cards'}).click();
 const fmt=page.locator('#bx-displayPop [data-k=date-format] select').first();
 assert.deepEqual(await fmt.locator('option').evaluateAll(o=>o.map(x=>[x.textContent,x.dataset.tip])),[['Day','e.g. 30 Nov 2026'],['Date','e.g. 30/11/2026'],['Week','e.g. W48 2026'],['Month','e.g. Nov 2026'],['Quarter','e.g. Q4 2026'],['Year','e.g. 2026']]);
 assert.equal(await fmt.getAttribute('data-tip'),'e.g. 30 Nov 2026');
 await fmt.hover();await page.waitForFunction(()=>document.getElementById('formatTooltip')?.textContent==='e.g. 30 Nov 2026');
 await fmt.selectOption('week');
 await page.waitForFunction(()=>document.querySelector('#bx-displayPop [data-k=date-format] select')?.dataset.tip==='e.g. W48 2026');
 await page.mouse.move(5,5);
 await page.locator('#bx-displayPop .segstrip button',{hasText:'Text'}).click();
 assert.equal(await page.locator('#bx-displayPop .segbody[data-seg=text] > .subhead').first().isVisible(),false,'no Text sizes heading');
 // Arrows tab: the type on one line with its control; Arrow types as a link that opens Settings → Board.
 await page.locator('#bx-displayPop .segstrip button',{hasText:'Arrows'}).click();
 const t=await page.locator('#bx-displayPop [data-k=arrow-type]').first().evaluate(e=>{const l=e.querySelector('label').getBoundingClientRect(),c=e.querySelector('.eye').getBoundingClientRect();return Math.abs((l.top+l.bottom)/2-(c.top+c.bottom)/2)});
 assert.ok(t<4,'name and control on one line');
 const link=page.locator('#bx-displayPop [data-k=arrow-new] .ib');
 assert.equal(await link.evaluate(e=>getComputedStyle(e,'::after').content),'"Arrow types…"');
 await link.click();
 await page.waitForFunction(()=>document.querySelector('#settingsTab-board')?.getAttribute('aria-selected')==='true'&&document.querySelector('.boardSettings [data-page=arrows] .typerow'));
 assert.deepEqual(errors,[]);
 console.log('PASS board side panel in the editor\'s design: Card dates, due and tags; labels above; checkboxes; date formats with examples as tooltips; arrow rows');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
