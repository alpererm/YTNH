// The right-click menu of several items has Dates: move to a day, move later (each from its own date), due date, unschedule.
const assert=require("node:assert/strict");
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
(async()=>{
 const browser=await (process.env.BROWSER_ENGINE==="webkit"?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900},timezoneId:"Europe/Amsterdam"}),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.clock.install({time:new Date("2027-01-13T12:00:00+01:00")});
 await page.goto(require("node:url").pathToFileURL(require("node:path").resolve(__dirname,"../app.html")).href);
 const ev=(fn,arg)=>page.evaluate(fn,arg),mac=await ev(()=>IS_MAC);
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());window.mk=(t,x={},ty="Todo")=>{const i=createItem(db,ty);i.title=t;Object.assign(i,x);return i.id};window.at=id=>itemById(db,id);window.ids={};render()});
 const row=id=>page.locator(`#tree .row[data-id="${id}"]`);
 const setup=()=>ev(()=>{installDatabase(createEmptyDatabase());const day={frequency:'daily',interval:1,startDate:'2027-01-01'};
  ids={a:mk('One',{scheduledDates:['2027-01-08']}),b:mk('Due one',{dueDate:'2027-01-11'}),c:mk('Two days',{scheduledDates:['2027-01-04','2027-01-18','2027-01-20']}),d:mk('No date'),r:mk('Daily',{recurrence:day}),n:mk('A note',{},'Note'),x:mk('Ready',{status:'Done',scheduledDates:['2027-01-05']})};render()});
 const state=()=>ev(()=>({a:at(ids.a).scheduledDates,b:at(ids.b).dueDate,c:at(ids.c).scheduledDates,d:at(ids.d).scheduledDates,r:at(ids.r).scheduledDates,n:at(ids.n).scheduledDates,x:at(ids.x).scheduledDates}));
 const choose=async label=>{
  await ev(()=>{multiSelected=new Set(Object.values(ids));selected=ids.a;paintOutlineSelection();outlineGroupMenu({clientX:200,clientY:120},[...multiSelected])});
  await page.locator('.planMenu .menuSubmenu',{hasText:'Dates'}).click();await page.locator('.planMenu button',{hasText:label}).last().click()};
 await setup();const first=await state();
 await choose('Move to today');
 // The date each row shows moves; later days of the same Todo keep their distance, past ones stay. Repeating Todos,
 // finished Todos and Notes without a date are left alone; a Todo without a date is scheduled.
 assert.deepEqual(await state(),{a:['2027-01-13'],b:'2027-01-13',c:['2027-01-04','2027-01-13','2027-01-15'],d:['2027-01-13'],r:first.r,n:first.n,x:first.x});
 assert.match(await page.locator('#toast').textContent(),/4 Tasks moved to today\. 1 repeating Task keeps its dates\./);
 await ev(()=>undo());assert.deepEqual(await state(),first,'one Undo');
 await choose('1 week later');
 assert.deepEqual(await state(),{...first,a:['2027-01-15'],b:'2027-01-18',c:['2027-01-04','2027-01-25','2027-01-27']});
 await setup();await choose('1 month later');assert.deepEqual((await state()).c,['2027-01-04','2027-02-18','2027-02-20']);
 await setup();await choose('Move to next Monday');assert.deepEqual((await state()).a,['2027-01-18']);
 await setup();await choose('Unschedule all dates');assert.deepEqual((await state()).c,[]);assert.equal((await state()).b,'2027-01-11');
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
