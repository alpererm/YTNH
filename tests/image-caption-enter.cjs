// #70: Enter in an image caption, or with an image selected, continues right below the image.
// #71: Add caption and Edit caption put a visible cursor in the caption.
const assert=require('node:assert/strict');
const {webkit,chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await(process.env.BROWSER_ENGINE==='webkit'?webkit:chromium).launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(require('node:url').pathToFileURL(require('node:path').resolve(__dirname,'../app.html')).href);
  await page.evaluate(()=>{
   window.notesDesktop={sqlite:{imageEditing:true,async readImage(){return {extension:'svg',data:btoa('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="red"/></svg>')}}}};
   initManagedImageImports();installDatabase(createEmptyDatabase());autosaveEnabled=false;
   const item=createItem(db,'Note'),hash='b'.repeat(64);db.imageAssets={[hash]:{extension:'gif',bytes:10}};
   storage.handle={sqlite:true,id:'library'};window.ref=managedImageMarkdown('Map',hash,'gif');
   item.content='Top\n'+ref+'\nAfter';edit(item.id);focusBodyStart();
  });
  const block=page.locator('#richEditor [data-mdblock=image]').first();
  const command=async label=>{await block.locator('.imagePixels').click({button:'right',position:{x:16,y:8}});await page.getByRole('menuitem',{name:label,exact:true}).click()};
  const blocks=()=>page.evaluate(()=>[...$('richEditor').children].map(b=>b.dataset.mdblock==='image'?'[image:'+(b.querySelector('figcaption')?.textContent??'')+']':b.textContent.replace(/​/g,'')));
  const caretIn=()=>page.evaluate(()=>{const s=getSelection();if(!s.rangeCount)return null;const n=s.getRangeAt(0).startContainer,el=n.nodeType===3?n.parentElement:n;return {caption:!!el.closest('figcaption'),focus:document.activeElement.tagName,collapsed:s.isCollapsed}});

  // #71: Add caption → the cursor is in the caption, so typing goes there.
  await command('Add caption');
  assert.deepEqual(await caretIn(),{caption:true,focus:'FIGCAPTION',collapsed:true});
  await page.keyboard.type('Legend');
  assert.deepEqual(await blocks(),['Top','[image:Legend]','After']);
  // #70: Enter after the caption continues in a new line right below the image.
  await page.keyboard.press('Enter');await page.keyboard.type('below');
  assert.deepEqual(await blocks(),['Top','[image:Legend]','below','After']);
  // #71: Edit caption → the cursor is at the end of the existing caption.
  await command('Edit caption');
  assert.deepEqual(await caretIn(),{caption:true,focus:'FIGCAPTION',collapsed:true});
  await page.keyboard.type('!');
  assert.deepEqual(await blocks(),['Top','[image:Legend!]','below','After']);
  // #70: with the image selected (clicked), Enter also continues right below it.
  await block.locator('.imagePixels').click({position:{x:16,y:8}});
  await page.keyboard.press('Enter');await page.keyboard.type('new');
  assert.deepEqual(await blocks(),['Top','[image:Legend!]','new','below','After']);
  // An empty line already below the image is reused rather than adding another.
  await page.evaluate(()=>{const i=itemById(db,selected);i.content='Top\n'+ref+'\n\nAfter';syncRichFromModel(i);$('richEditor').focus()});
  await block.locator('.imagePixels').click({position:{x:16,y:8}});
  await page.keyboard.press('Enter');await page.keyboard.type('reused');
  assert.deepEqual(await blocks(),['Top','[image:]','reused','After']);
  assert.match(await page.evaluate(()=>itemById(db,selected).content),/\nreused\nAfter$/);
  assert.deepEqual(errors,[]);
  console.log('PASS image captions: visible cursor on Add/Edit caption; Enter in a caption or on a selected image continues below the image');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
