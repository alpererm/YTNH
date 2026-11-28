const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{const b=await chromium.launch({executablePath:process.env.BROWSER_PATH});const res=[];
for(let k=0;k<2;k++){const p=await b.newPage({viewport:{width:1400,height:900}});await p.goto(require('node:url').pathToFileURL('/Users/alper/code/YTNH/app.html').href);
await p.evaluate(()=>{autosaveEnabled=false;installDatabase(createEmptyDatabase());const n=createItem(db,'Note');n.title='T';window.nid=n.id;render();openSelectedInFullEditor(n.id);$('richEditor').focus()});
const md=()=>p.evaluate(()=>{syncModelFromRich();return itemById(db,nid).content});
await p.keyboard.type('alpha');await p.keyboard.press('Enter');await p.keyboard.type('---');await p.keyboard.press('Enter');await p.keyboard.type('beta words');const m0=await md();
await p.keyboard.press('Meta+ArrowLeft');await p.keyboard.press('Backspace');const m1=await md();await p.keyboard.press('Backspace');const m2=await md();
const n0=await p.evaluate(()=>db.items.length);await p.evaluate(()=>{const i=itemById(db,nid);i.content='';syncRichFromModel(i);$('richEditor').focus()});await p.keyboard.type('if a < b and c > d ok');const n1=await p.evaluate(()=>db.items.length);let u=0;while(u<15&&await p.evaluate(()=>db.items.length)>n0){await p.keyboard.press('Meta+z');u++}
res.push({m0,m1,m2,todoCreated:n1-n0,undosToRemoveTodo:u,mdAfter:await md()});await p.close()}
console.log(JSON.stringify(res,null,1));await b.close()})();
