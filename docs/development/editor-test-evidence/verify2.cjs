const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE);
const APP=require('node:url').pathToFileURL('/Users/alper/code/YTNH/app.html').href;
const SHOTS=__dirname+'/shots';
(async()=>{
 const wk=process.env.BROWSER_ENGINE==='webkit';
 const browser=await (wk?webkit:chromium).launch(wk?{}:{executablePath:process.env.BROWSER_PATH});
 const out={};
 async function fresh(){
  const page=await browser.newPage({viewport:{width:1400,height:900}});page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));
  await page.goto(APP);
  await page.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const o=createItem(db,'Note');o.title='Other';window.oid=o.id;const n=createItem(db,'Note');n.title='Editor test';window.nid=n.id;render();openSelectedInFullEditor(n.id)});
  const M=await page.evaluate(()=>IS_MAC?'Meta':'Control');
  return {page,M,
   md:()=>page.evaluate(()=>{syncModelFromRich();return itemById(db,nid).content}),
   html:()=>page.evaluate(()=>$('richEditor').innerHTML.replace(/​/g,'')),
   reload:()=>page.evaluate(()=>{syncModelFromRich();const i=itemById(db,nid);syncRichFromModel(i);return {blocks:[...$('richEditor').children].map(b=>(b.dataset.mdblock||b.tagName)+':'+b.innerHTML.replace(/​/g,'').slice(0,160)),md:(syncModelFromRich(),i.content)}}),
   set:(c,at)=>page.evaluate(([c,at])=>{const i=itemById(db,nid);i.content=c;syncRichFromModel(i);const e=$('richEditor');e.focus();const r=document.createRange();
     if(at){const w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const k=n.data.indexOf(at.t);if(k>=0){r.setStart(n,at.o==='end'?k+at.t.length:k+(at.o||0));break}}r.collapse(true)}else{r.selectNodeContents(e.lastElementChild||e);r.collapse(false)}
     getSelection().removeAllRanges();getSelection().addRange(r)},[c,at]),
   paste:(t)=>page.evaluate(t=>{const dt=new DataTransfer();dt.setData('text/plain',t);document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))},t),
   type:t=>page.keyboard.type(t),key:k=>page.keyboard.press(k)};
 }
 const run=async(name,fn)=>{out[name]=[];for(let i=0;i<2;i++){const h=await fresh();try{out[name].push(await fn(h,i))}catch(e){out[name].push('THREW '+e.message.split('\n')[0])}if(h.page.errors.length)out[name].push({pageErrors:h.page.errors});await h.page.close()}};

 await run('O divider backspace step by step',async (h,i)=>{await h.set('a\n\n---\n\nbeta text',{t:'beta',o:0});const s=[];s.push(await h.html());await h.key('Backspace');s.push(await h.md());s.push(await h.html());await h.key('Backspace');s.push(await h.md());s.push(await h.html());if(i===0)await h.page.screenshot({path:SHOTS+'/divider-backspace.png',clip:{x:300,y:0,width:800,height:300}});await h.key(h.M+'+KeyZ');s.push('afterUndo:'+await h.md());return s});
 await run('O2 divider made by typing, then Backspace on following line',async h=>{await h.set('');await h.type('a');await h.key('Enter');await h.type('---');await h.key('Enter');await h.type('beta');await h.key('Home');const m0=await h.md();await h.key('Backspace');const m1=await h.md();await h.key('Backspace');return {m0,m1,m2:await h.md()}});
 await run('E paste 2 lines into code block followed by content',async h=>{await h.set('```\nx\n```\n\nafter para\n\n# Heading',{t:'x',o:'end'});await h.paste('\ny1\ny2');const r=await h.reload();return r});
 await run('E typed Enter inside code block followed by content (control)',async h=>{await h.set('```\nx\n```\n\nafter para',{t:'x',o:'end'});await h.key('Enter');await h.type('y1');await h.key('Enter');await h.type('y2');return await h.reload()});
 await run('A bold with leading space reload html',async h=>{await h.set('a',{t:'a',o:'end'});await h.key(h.M+'+KeyB');await h.type(' bold');await h.key(h.M+'+KeyB');await h.type(' plain');return await h.reload()});
 await run('H inline todo from a < b ... > d, then undo',async h=>{await h.set('');const n0=await h.page.evaluate(()=>db.items.length);await h.type('if a < b and c > d ok');const n1=await h.page.evaluate(()=>db.items.length);await h.key(h.M+'+KeyZ');const n2=await h.page.evaluate(()=>db.items.length);return {n0,n1,afterOneUndo:n2,md:await h.md()}});
 await run('I Source via real toggle',async h=>{await h.set('**a** b');await h.page.evaluate(()=>$('sourceToggle').click());const v=await h.page.evaluate(()=>$('content').value);await h.page.evaluate(()=>{const c=$('content');c.focus();c.setSelectionRange(c.value.length,c.value.length)});await h.type('\n- item');await h.page.evaluate(()=>$('sourceToggle').click());const r=await h.reload();await h.page.evaluate(()=>$('richEditor').focus());await h.key(h.M+'+KeyZ');return {v,after:r.md,afterUndo:await h.md()}});
 await run('X typing latency vs note size',async h=>{const res={};for(const n of [50,500,2000,5000]){const big=Array.from({length:n},(_,i)=>'Line '+i+' with **bold** and a [link](https://x.y/'+i+')').join('\n\n');await h.page.evaluate(c=>{const i=itemById(db,nid);i.content=c;syncRichFromModel(i)},big);await h.page.evaluate(()=>{const e=$('richEditor');e.focus();const r=document.createRange();r.selectNodeContents(e.lastElementChild);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r)});await h.type('warm');const t1=Date.now();await h.type('abcdefghijklmnopqrst');res[n]=(Date.now()-t1)/20}return res});
 await run('X2 Enter latency in 5000-paragraph note',async h=>{const big=Array.from({length:5000},(_,i)=>'Line '+i).join('\n\n');await h.page.evaluate(c=>{const i=itemById(db,nid);i.content=c;syncRichFromModel(i)},big);await h.page.evaluate(()=>{const e=$('richEditor');e.focus();const r=document.createRange();r.selectNodeContents(e.children[2500]);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r)});const t=Date.now();for(let i=0;i<10;i++)await h.key('Enter');return (Date.now()-t)/10});
 console.log(JSON.stringify(out,null,1));await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
