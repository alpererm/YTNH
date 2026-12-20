// Every way of finishing an inline Todo with marks, inside a Todo ("Parent1", the host), with "}" added by "{":
// names of digits, one word and several words; no marks, <, >, ^ and all of them, in both orders; new names,
// exact existing names in another case, part of an existing name and part of the host's name; finished with
// Enter, with "}" over the added one, with "}" typed after deleting it, after Esc with Enter or "}", and after
// Tab. Each case checks the Todos made, their links and parent, that the host has no links, and the text left.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
const browser=await ({chromium,webkit}[process.env.BROWSER_ENGINE||'chromium']).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
const p=await browser.newPage({viewport:{width:1400,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
await p.waitForFunction(()=>typeof installDatabase==='function');
const names=[['2','1','3','9'],['pump','valve','seal','site'],['Call the plumber','Buy two valves','Get a quote','Kitchen job']];
// [marks typed after the name, expected links as [from,to] by role, expected parent role]
const combos=[
 ['',[],'host'],
 ['<A',[['A','N']],'host'],
 ['>B',[['N','B']],'host'],
 ['^P',[],'P'],
 ['>B <A',[['N','B'],['A','N']],'host'],
 ['<A >B',[['A','N'],['N','B']],'host'],
 ['^P <A >B',[['A','N'],['N','B']],'P'],
 ['<existing one',[['X','N']],'host'],   // an existing Todo, typed in another case: linked, not made again
 ['>Exist',[['N','Exist']],'host'],      // part of an existing name: a new Todo "Exist" (Enter takes the listed Existing One)
 ['<1',[['One','N']],'host'],            // part of the host's own title ("Parent1"): a new Todo "1", host untouched
];
const closings=['enter','brace','typedBrace','escEnter','escBrace','tabEnter'];
let count=0;
for(const [N,A,B,P] of names)for(const [marks,links,parentRole] of combos)for(const how of closings){
 const typedMarks=marks.replace(/A\b/g,A).replace(/B\b/g,B).replace(/P\b/g,P);
 const label=`{${N}${typedMarks?' '+typedMarks:''}} by ${how}`;
 await p.evaluate(()=>{installDatabase(createEmptyDatabase());const h=createItem(db,'Todo');h.title='Parent1';const x=createItem(db,'Todo');x.title='Existing One';window.host=h.id;window.existing=x.id;selected=h.id;renderTree();edit(h.id);focusBodyStart()});
 await p.keyboard.type('{');
 assert.equal(await p.evaluate(()=>$('richEditor').innerText.replace(/\u200b/g,'').trim()),'{}',label+': "{" adds "}"');
 await p.keyboard.type(N+(typedMarks?' '+typedMarks:''));await p.waitForTimeout(40);
 const listOpen=await p.evaluate(()=>!!caretPopover);
 if(how==='enter'){
  // Enter on a listed item takes it and leaves the Todo open; a second Enter makes it. Enter on a Create row makes it.
  const onItem=await p.evaluate(()=>!!caretPopover&&!caretPopover.choices[caretPopover.index]?.create);
  await p.keyboard.press('Enter');
  if(onItem){await p.waitForTimeout(40);assert.equal(await p.evaluate(N=>db.items.filter(i=>i.title===N&&!i.archived).length,N),0,label+': the first Enter only takes the item');await p.keyboard.press('Enter')}
 }
 else if(how==='brace')await p.keyboard.type('}');
 else if(how==='typedBrace'){await p.keyboard.press('Delete');await p.keyboard.type('}')}
 else if(how==='escEnter'){if(listOpen)await p.keyboard.press('Escape');await p.keyboard.press('Enter')}
 else if(how==='escBrace'){if(listOpen)await p.keyboard.press('Escape');await p.keyboard.type('}')}
 else if(how==='tabEnter'){if(listOpen)await p.keyboard.press('Tab');await p.keyboard.press('Enter')}
 await p.waitForTimeout(60);
 const r=await p.evaluate(({N,A,B,P})=>{
  const find=(t,type='Todo')=>db.items.filter(i=>i.title===t&&i.type===type&&!i.archived);
  const made=find(N),me=made[0];
  return {made:made.length,text:$('richEditor').innerText.replace(/\u200b/g,''),spans:[...document.querySelectorAll('#richEditor .inlineTodo')].map(e=>e.textContent),
   parent:me?.parentId===host?'host':me&&itemById(db,me.parentId)?.title===P&&itemById(db,me.parentId).type==='Note'?'P':me?itemById(db,me.parentId)?.title:null,
   ids:{N:me?.id,A:find(A)[0]?.id,B:find(B)[0]?.id,X:existing,Exist:find('Exist')[0]?.id,One:find('1').filter(i=>i.id!==me?.id)[0]?.id},
   counts:{A:find(A).length,B:find(B).length,P:find(P,'Note').length,X:find('Existing One').length},
   hostLinks:(itemById(db,host).precedes||[]).length+db.items.filter(i=>(i.precedes||[]).includes(host)).length,
   links:db.items.flatMap(i=>(i.precedes||[]).map(to=>[i.id,to]))};
 },{N,A,B,P});
 assert.equal(r.made,1,label+': the Todo is made once');
 assert.deepEqual(r.spans,[N],label+': one inline Todo with the name only');
 assert.equal(r.text.trim(),N,label+': no braces, marks or stray text left: '+JSON.stringify(r.text));
 assert.equal(r.text.split('\n').filter(Boolean).length,1,label+': Enter adds no line');
 assert.equal(r.hostLinks,0,label+': the host gets no order link');
 assert.equal(r.parent,parentRole,label+': parent');
 // Enter or Tab with the list on "Existing One" (its title starts with "Exist") takes it, as the list showed.
 const expected=(how==='enter'||how==='tabEnter')&&marks==='>Exist'?[['N','X']]:links;
 const want=expected.map(([f,t])=>[r.ids[f],r.ids[t]]);
 for(const [f,t] of want)assert.ok(f&&t&&r.links.some(([a,b])=>a===f&&b===t),label+': link '+JSON.stringify(expected));
 assert.equal(r.links.length,want.length,label+': no other links');
 if(marks.includes('A'))assert.equal(r.counts.A,1,label+': one '+A);
 if(marks.includes('B'))assert.equal(r.counts.B,1,label+': one '+B);
 if(marks.includes('P'))assert.equal(r.counts.P,1,label+': one Note '+P);
 assert.equal(r.counts.X,1,label+': the existing Todo is not made again');
 count++;
}
// Arithmetic stays text, with its braces; and so does a comparison.
for(const [typed,how] of [['3 + 4','brace'],['3 > 2','brace'],['3 + 4','enter']]){
 await p.evaluate(()=>{installDatabase(createEmptyDatabase());const h=createItem(db,'Todo');h.title='Parent1';selected=h.id;renderTree();edit(h.id);focusBodyStart()});
 await p.keyboard.type('{'+typed);if(await p.evaluate(()=>!!caretPopover))await p.keyboard.press('Escape');
 if(how==='enter')await p.keyboard.press('Enter');else await p.keyboard.type('}');
 assert.equal(await p.evaluate(()=>db.items.length),1,typed+': no Todo');
 // Kept as typed with its braces (Enter, refused, is an ordinary line break).
 assert.match(await p.evaluate(()=>$('richEditor').innerText.replace(/\u200b/g,'').replace(/\n/g,'')),new RegExp('\\{'+typed.replace(/[+>]/g,'\\$&')+'\\}'),typed+': kept as typed, braces included');
}
// A status letter still works with marks: w{2 >1} is Waiting for.
await p.evaluate(()=>{installDatabase(createEmptyDatabase());const h=createItem(db,'Todo');h.title='Parent1';selected=h.id;renderTree();edit(h.id);focusBodyStart()});
await p.keyboard.type('w{2 >1');await p.keyboard.press('Enter');
assert.equal(await p.evaluate(()=>db.items.find(i=>i.title==='2')?.status),'Waiting for');
assert.deepEqual(errors,[]);await browser.close();
console.log(`PASS inline Todo marks: ${count} cases (names × marks × ways to finish), arithmetic kept as text, status letters`);
})().catch(e=>{console.error(e);process.exit(1)});
