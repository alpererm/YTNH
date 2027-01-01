// Attached and linked files in a note: green, with the Files tab's icon before the name (paperclip, chain link), in the
// editor and the right panel; other links keep their look and the text stays the same.
const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const path=require('node:path');const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
 const page=await browser.newPage({viewport:{width:1500,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 await page.goto(pathToFileURL(path.resolve(__dirname,'../app.html')).href);
 const ev=(f,a)=>page.evaluate(f,a),settle=()=>page.waitForTimeout(80);
 await ev(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());storage.name='T.ytnh';const h='d'.repeat(64);
   db.fileAssets={[h]:{extension:'pdf',bytes:9,name:'Offer.pdf'}};const n=createItem(db,'Note',null);n.title='Visit';window.N=n.id;
   n.content='Signed: [Offer.pdf](attachments/'+h+'.pdf) and [Prices.xlsx](file:///Users/a/Prices.xlsx).\n\nBare file:///Users/a/plain.txt and [site](https://example.com) here.\n\n'+'Words that fill the line until it wraps '.repeat(3)+'[A long name that goes on to the next line and on and on.xlsx](FILE:///Users/a/Long.xlsx)';
   selected=n.id;render();edit(n.id);setView('editor');selectSidebarTab('files')});await settle();
 const look=(root)=>ev(root=>Object.fromEntries([...document.querySelectorAll(root+' :is(.attachmentRef,a[href])')].map(e=>{
   const c=getComputedStyle(e),m=getComputedStyle(e,'::before'),svg=e.querySelector('svg'),r=document.createRange(),t=e.querySelector('.refTitle')||e,f=e.getClientRects()[0];
   r.setStart(t.firstChild,0);r.setEnd(t.firstChild,1);const w=r.getBoundingClientRect(),s=svg?.getBoundingClientRect();
   return [t.textContent,{color:c.color,box:c.backgroundColor+c.borderTopWidth,mask:m.content==='none'?'':(m.webkitMaskImage||m.maskImage),svg:svg?.innerHTML||'',svgColor:svg&&getComputedStyle(svg).color,gap:w.left-f.left,sameLine:Math.abs(w.top-f.top)<6&&(!s||Math.abs(s.top-w.top)<8)}]})),root);
 const icons=await ev(()=>FILE_ICONS),d=s=>s.match(/ d="([^"]+)"/)[1];
 const check=async(root,name)=>{
   const l=await look(root),files=[l['Offer.pdf'],l['Prices.xlsx'],l['file:///Users/a/plain.txt'],l['A long name that goes on to the next line and on and on.xlsx']].filter(Boolean);
   assert.ok(files.length>=3,name);assert.equal(new Set(files.map(f=>f.color)).size,1,name+': one colour');
   const [r,g,b]=files[0].color.match(/\d+/g).map(Number);assert.ok(g>r+30&&g>b+30,name+': green '+files[0].color);
   assert.ok(files.every(f=>f.gap>10&&f.sameLine),name+': the icon is beside the first word '+JSON.stringify(files.map(f=>[f.gap,f.sameLine])));
   assert.equal(d(l['Offer.pdf'].svg),d(icons.attachment));assert.equal(l['Offer.pdf'].svgColor,l['Offer.pdf'].color);assert.match(l['Offer.pdf'].box,/rgba\(0, 0, 0, 0\)0px/);
   for(const f of files.slice(1))assert.ok(decodeURIComponent(f.mask).includes(d(icons.file)),name+': the Files tab\'s chain link');
   assert.equal(l.site.mask,'');assert.notEqual(l.site.color,files[0].color);assert.ok(l.site.gap<2);
   const lum=c=>{const [r,g,b]=c.map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b},back=(await ev(()=>getComputedStyle(document.body).backgroundColor)).match(/\d+/g).slice(0,3).map(Number);
   const [a,z]=[lum([r,g,b]),lum(back)].sort((x,y)=>y-x);assert.ok((a+.05)/(z+.05)>=4.5,name+': readable');
 };
 for(const theme of ['light','dark']){await ev(t=>{appearance.theme=t;applyTheme()},theme);await settle();await check('#richEditor','editor '+theme)}
 // The same icons as on the cards of the Files tab.
 assert.deepEqual(await ev(()=>[...document.querySelectorAll('#sidebar-files .fileKindIcon path')].map(p=>p.getAttribute('d'))),[d(icons.attachment),d(icons.file),d(icons.file),d(icons.file)]);
 // The text reads back as it was; typing around a file keeps its link.
 const content=()=>ev(()=>{syncModelFromRich();return itemById(db,N).content}),before=await content();
 assert.match(before,/\[Offer\.pdf\]\(attachments\/d{64}\.pdf\) and \[Prices\.xlsx\]\(file:\/\/\/Users\/a\/Prices\.xlsx\)\./);
 await ev(()=>{const a=document.querySelector('#richEditor a[href^="file:"]'),r=document.createRange();$('richEditor').focus();r.setStart(a.previousSibling,a.previousSibling.length);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r)});
 await page.keyboard.type('the ');await settle();assert.equal((await content()).replace(/\bthe \[|\[the /,'['),before.replace('Bare file:///Users/a/plain.txt','Bare [file:///Users/a/plain.txt](file:///Users/a/plain.txt)')); // an edited note is written the editor's way
 // The right panel's note preview.
 for(const theme of ['light','dark']){await ev(t=>{appearance.theme=t;applyTheme();selected=N;selectSidebarTab('properties');showCalendar();setItemPanel(true)},theme);await settle();await check('#itemPanel .bpNotesText','right panel '+theme)}
 assert.deepEqual(errors,[]);
 console.log('PASS File markers: paperclip and chain link in green, both themes, editor and right panel, text unchanged');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
