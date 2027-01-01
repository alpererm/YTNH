// Runs the Boards app's interface (boards-embed.js, built from board/) inside YTNH, sealed off from the rest of the
// page. BoardsHost.mount(container, {load, save}) starts it once in a root element of its own; load() gives the
// board ({ doc, name }) and save(doc) receives every change. Only while BoardsHost.setActive(true) does it hear
// the page's keyboard and pointer events; then a key goes to it when focus is in the board (or nowhere).
const BoardsHost=(()=>{
 let root=null,app=null,active=false,io=null;
 const wraps=new WeakMap();
 const inBoard=t=>!t||t===document||t===window||t===document.body||t===document.documentElement||(t.nodeType&&root?.contains(t));
 // Keys only from the board (or with no focus anywhere); pointer and other events whenever it is active,
 // so a click elsewhere still closes its menus.
 function gate(type,fn){
  if(typeof fn!=='function')return fn;
  let byType=wraps.get(fn);if(!byType)wraps.set(fn,byType=new Map());
  const keyish=type==='keydown'||type==='keyup'||type==='paste'||type==='copy'||type==='cut';
  if(!byType.has(type))byType.set(type,function(e){
   if(!active)return;
   if(keyish&&(!inBoard(e.target)||(type==='keydown'||type==='keyup')&&io?.blockKey?.(e)))return;
   const r=fn.call(this,e);
   // A key the board used doesn't go on to the host's own shortcuts.
   if(type==='keydown'&&e.defaultPrevented&&e.target?.nodeType&&root.contains(e.target))e.stopPropagation();
   return r;
  });
  return byType.get(type);
 }
 const unwrap=(type,fn)=>wraps.get(fn)?.get(type)||fn;
 const bound=(t,v)=>typeof v==='function'?v.bind(t):v;
 const docProxy=new Proxy(document,{
  get(t,k){
   if(k==='body'||k==='documentElement')return root;
   if(k==='addEventListener')return (type,fn,o)=>document.addEventListener(type,gate(type,fn),o);
   if(k==='removeEventListener')return (type,fn,o)=>document.removeEventListener(type,unwrap(type,fn),o);
   if(k==='getElementById')return id=>root.querySelector('#bx-'+CSS.escape(id))||root.querySelector('#'+CSS.escape(id));
   if(k==='querySelector')return s=>root.querySelector(s);
   if(k==='querySelectorAll')return s=>root.querySelectorAll(s);
   if(k==='title')return '';
   return bound(t,Reflect.get(t,k));
  },
  set(t,k,v){if(k!=='title')t[k]=v;return true}
 });
 const winProxy=new Proxy(window,{
  get(t,k){
   if(k==='document')return docProxy;
   if(k==='addEventListener')return (type,fn,o)=>window.addEventListener(type,gate(type,fn),o);
   if(k==='removeEventListener')return (type,fn,o)=>window.removeEventListener(type,unwrap(type,fn),o);
   if(k==='localStorage')return store;
   if(k==='boardApp')return BoardsHost.app;
   return bound(t,Reflect.get(t,k));
  },
  set(t,k,v){if(k==='boardApp')return true;t[k]=v;return true}
 });
 // Its own settings (theme, panel width…), apart from YTNH's.
 const P='ytnh-boards:';
 const store={getItem:k=>localStorage.getItem(P+k),setItem:(k,v)=>localStorage.setItem(P+k,String(v)),removeItem:k=>localStorage.removeItem(P+k)};
 // Saving and loading go to the host; nothing is kept in files or in the browser's board store.
 function storage(){
  const known={
   kind:'host',canWrite:false,hasFile:false,fileName:'',current:'ytnh',handle:null,lockMine:false,HOLD:0,
   persist:async()=>true,
   loadLocal:async()=>io.load(),loadBoard:async()=>io.load(),peekBoard:async()=>null,
   saveLocal:async doc=>{io.save(doc)},createBoard:async doc=>{io.save(doc);return 'ytnh'},
   listBoards:async()=>[],recentFiles:async()=>[],backups:async()=>[],others:()=>[],
   yourNames:()=>[],deviceName:()=>'YTNH',mayWrite:async()=>false,canPickDir:()=>false,localTemplates:()=>[],
   boardDirState:async()=>null,lockState:async()=>null,download:()=>{}
  };
  return new Proxy(known,{get(t,k){return k in t?t[k]:(typeof k==='string'?async()=>null:undefined)},set(t,k,v){t[k]=v;return true}});
 }
 let sheet=null;
 function mount(container,host){
  io=host;
  if(!sheet){sheet=new CSSStyleSheet();sheet.replaceSync(BoardsEmbed.css);document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet]}
  if(root){container.append(root);return app}
  root=document.createElement('div');root.className='bx-root'+(host.rootClass?' '+host.rootClass:'');root.innerHTML=BoardsEmbed.markup;container.append(root);
  // Keys typed in a Boards dialog (Board settings, pickers) stay there: the host's own key handlers (YTNH's Esc
  // clears its selection and would keep the dialog from closing) don't see them.
  root.addEventListener('keydown',e=>{if(e.target.closest?.('dialog[open]'))e.stopPropagation()});
  // The hooks the Boards code calls (see scripts/build-boards-embed.cjs) go to whatever the host gives.
  const hooks={};for(const k of ['changed','navigated','selected','undo','redo','openCard','decorate'])Object.defineProperty(hooks,k,{get:()=>typeof io?.[k]==='function'?io[k]:undefined});
  // The side panel's tabs and card editor, when the host has its own (io.panel: {tab, setTab, card, omit, closed}).
  Object.defineProperty(hooks,'panel',{get:()=>io?.panel&&typeof io.panel==='object'?io.panel:undefined});
  // The host's own filter (io.cardFilter: a function giving a test for a card's id, or null) leaves cards off the
  // board in place of the view's own filter, which is then not used: the cards stay in the document, so nothing is
  // lost when the board is edited.
  if(!BoardQuery.visibleCards.hostWrapped){
   const v0=BoardQuery.visibleCards;
   BoardQuery.visibleCards=(doc,view)=>{
    if(!(active&&typeof io?.cardFilter==='function'))return v0(doc,view);
    const test=io.cardFilter(),out=v0(doc,{...view,filter:{text:'',terms:[],match:'all'}});
    return test?out.filter(c=>test(c.id)):out;
   };
   BoardQuery.visibleCards.hostWrapped=true;
  }
  BoardLayout.setTextScale(appearance.interfaceSize/14);   // card heights are worked out from the text sizes
  app=BoardsEmbed(Object.assign(hooks,{scope:{document:docProxy,window:winProxy,localStorage:store,
   addEventListener:(type,fn,o)=>window.addEventListener(type,gate(type,fn),o),removeEventListener:(type,fn,o)=>window.removeEventListener(type,unwrap(type,fn),o),
   BoardStorage:storage()}}));
  return app;
 }
 return {mount,setActive(on){active=!!on},get active(){return active},get root(){return root},get app(){return app}};
})();
