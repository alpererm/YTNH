"use strict";
// A Project's overview in the editor: a line under the title (how many Tasks are done, how many are late, what is
// next), and below the text its open Tasks by when and the notes written in the items inside it. It covers everything
// inside the Project, at any depth. Outside the text itself, so nothing here is saved with the note.
const PROJECT_OVERVIEW_KEY='ytnh-project-overview',PROJECT_TASKS_SHOWN=7;
let projectOverviewFolds=(()=>{try{return JSON.parse(localStorage.getItem(PROJECT_OVERVIEW_KEY))||{}}catch{return {}}})();
const projectNotesOpen=new Set();
let projectTasksAll=null,projectOverviewDrawn='';

const projectSummary=document.createElement('div');projectSummary.id='projectSummary';projectSummary.hidden=true;
const projectOverview=document.createElement('section');projectOverview.id='projectOverview';projectOverview.hidden=true;projectOverview.setAttribute('aria-label','Project overview');
document.querySelector('#editor .editmeta').after(projectSummary);
$('richEditor').after(projectOverview);

// By when only: a Waiting for Task has its own marker, so it needs no group.
const PROJECT_GROUPS=[['late','Late'],['week','This week'],['later','Later'],['none','No date'],['hold','On hold']];
function projectTaskGroup(item,t=today()){
 const when=whenGroupOf(item,t);
 if(item.status==='On hold')return 'hold';
 // A nested Project or Milestone is late once its month or week has passed, as in the Outline.
 if(when==='1-overdue')return 'late';
 return when==='5-none'?'none':when==='4-later'?'later':'week';
}
function projectOverviewData(project){
 const finished=i=>['Done','Cancelled'].includes(i.status),t=today(),inside=projectContents(project),{done,total}=projectProgress(project);
 // A Task just marked done stays in its place for the same two seconds as in the Outline.
 // The counts are those of the Outline and Projects (projectProgress); repeating Tasks are listed but not counted there.
 const listed=inside.filter(i=>i.type==='Todo'&&!i.heading&&(!finished(i)||completionGrace.has(i.id)));
 const day=i=>itemWhen(i,t)?.date||'9999',by=new Map(PROJECT_GROUPS.map(([k])=>[k,[]]));
 for(const i of listed)by.get(projectOverviewPlace(i,t)).push(i);
 for(const [k,list] of by)if(k!=='none')list.sort((a,b)=>day(a).localeCompare(day(b)));
 const next=[...by.get('week'),...by.get('later')].find(i=>i.status==='Todo');
 return {t,open:listed.filter(i=>!finished(i)).length,done,total,late:by.get('late').filter(i=>!finished(i)).length,next,by,notes:inside.filter(i=>String(i.content||'').trim())};
}
// The group a Task is listed in; one that is fading out keeps the group it had.
const projectLastPlace=new Map();
function projectOverviewPlace(item,t){
 if(completionGrace.has(item.id)&&projectLastPlace.has(item.id))return projectLastPlace.get(item.id);
 const place=projectTaskGroup(['Done','Cancelled'].includes(item.status)?{...item,status:'Todo'}:item,t);projectLastPlace.set(item.id,place);return place;
}
function projectTaskDay(item,t){
 const w=itemWhen(['Done','Cancelled'].includes(item.status)?{...item,status:'Todo'}:item,t);if(!w)return '';
 return (w.why==='due'?'due ':'')+(w.why==='target'?ocMonthName(w.month):outlineRowDay(w.date));
}
function ocMonthName(month){const [y,m]=month.split('-').map(Number);return OC_MONTHS[m-1]+' '+y}
// The first line of text, without its Markdown (a heading only when there is nothing else).
function projectNoteLine(text){
 let fence=false,heading='';
 for(const line of String(text||'').split('\n')){
   if(/^(`{3,}|~{3,})/.test(line)){fence=!fence;continue}
   if(fence||/^\s*(\|[\s|:-]+\||[-*_]{3,})\s*$/.test(line))continue;
   const host=document.createElement('template');host.innerHTML=markdownToEditorHTML(line);host.content.querySelectorAll('br').forEach(n=>n.replaceWith(' '));host.content.querySelectorAll('.md-fence,.md-list-marker,svg').forEach(n=>n.remove());
   const plain=host.content.textContent.replace(/[\u200b\s]+/g,' ').trim();if(!plain)continue;if(!/^#{1,6} /.test(line))return plain.slice(0,200);heading=heading||plain;
 }
 return heading.slice(0,200)||'Picture or table';
}
const projectChevron='<svg class="poChevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
function projectOverviewHTML(project,data){
 const {t,by,open,notes}=data,name=i=>esc(i.title||'(untitled)');
 let room=projectTasksAll===project.id?Infinity:PROJECT_TASKS_SHOWN;const listed=[...by.values()].reduce((n,l)=>n+l.length,0);
 const row=(i,group)=>{
   const parent=itemById(db,i.parentId),day=projectTaskDay(i,t),done=['Done','Cancelled'].includes(i.status);
   return `<div class="poTask${done?' poDone':''}" data-po-item="${esc(i.id)}">${itemMarker(i)}<span class="poText"><button type="button" class="poTitle" data-po-open="${esc(i.id)}">${name(i)}</button>${parent&&parent.id!==project.id?`<button type="button" class="poFrom" data-po-open="${esc(parent.id)}" aria-label="Open ${name(parent)}">${name(parent)}</button>`:''}</span><span class="poDay${group==='late'?' poLate':''}">${esc(day)}</span></div>`;
 };
 let html='';
 if(data.total||listed){
   const folded=!!projectOverviewFolds.tasks;
   html+=`<div class="poPart"><button type="button" class="poFold" data-po-fold="tasks" aria-expanded="${!folded}">${projectChevron}Tasks <span>${open?open+' open':'all done'}</span></button>`;
   if(!folded){
     for(const [key,label] of PROJECT_GROUPS){const list=by.get(key).slice(0,Math.max(0,room));room-=list.length;if(list.length)html+=`<div class="poGroup${key==='late'?' poLate':''}" data-po-group="${key}">${label}</div>`+list.map(i=>row(i,key)).join('')}
     if(listed>PROJECT_TASKS_SHOWN)html+=`<button type="button" class="poMore" data-po-all>${projectTasksAll===project.id?'Show fewer':'Show all '+listed}</button>`;
   }
   html+='</div>';
 }
 if(notes.length){
   const folded=!!projectOverviewFolds.notes,all=notes.every(i=>projectNotesOpen.has(i.id));
   html+=`<div class="poPart"><button type="button" class="poFold" data-po-fold="notes" aria-expanded="${!folded}">${projectChevron}Notes in this project <span>${notes.length}</span></button>`;
   if(!folded)html+=notes.map(i=>{const on=projectNotesOpen.has(i.id);
     return `<button type="button" class="poNote" data-po-note="${esc(i.id)}" aria-expanded="${on}">${projectChevron}<span class="poNoteTitle">${name(i)}</span><span class="poNoteLine">${on?'':esc(projectNoteLine(i.content))}</span><span class="poDay">${esc(outlineRowDay(iso(new Date(i.updatedAt))))}</span></button>${on?`<div class="poNoteText" data-po-text="${esc(i.id)}" data-po-changed="${esc(i.updatedAt)}"></div>`:''}`}).join('')
     +`<button type="button" class="poMore" data-po-read>${all?'Fold all notes':'Read all notes'}</button>`;
   html+='</div>';
 }
 return html;
}
function projectSummaryHTML({done,total,late,next,t}){
 if(!total)return '';
 const day=next?projectTaskDay(next,t).replace(/^(Today|Tomorrow)$/,x=>x.toLowerCase()):'';
 return `<span>${done} of ${total} done</span>${late?`<button type="button" class="poLate" data-po-late>${late} late</button>`:''}${next?`<span>next: <button type="button" data-po-open="${esc(next.id)}">${esc(next.title||'(untitled)')}${day?', '+esc(day):''}</button></span>`:''}`;
}
function renderProjectOverview(){
 const project=db&&editorIsOpen()&&editorDisplayedId===selected?itemById(db,editorDisplayedId):null;
 if(!project?.target||project.archived||project.type!=='Todo'){
   if(!projectSummary.hidden||!projectOverview.hidden){projectSummary.hidden=projectOverview.hidden=true;projectSummary.innerHTML=projectOverview.innerHTML='';projectOverviewDrawn='';$('editor').classList.remove('hasOverview')}
   return;
 }
 const data=projectOverviewData(project),summary=projectSummaryHTML(data),html=projectOverviewHTML(project,data),
   // An unfolded note is drawn again when its text changes, or a Task written in it.
   read=projectOverviewFolds.notes?[]:data.notes.filter(i=>projectNotesOpen.has(i.id)),key=project.id+summary+html+(read.length?db.updatedAt+read.map(i=>i.content).join('\n'):'');
 if(key===projectOverviewDrawn)return;
 projectOverviewDrawn=key;
 // The control that had the keyboard keeps it.
 const active=document.activeElement,host=[projectSummary,projectOverview].find(h=>h.contains(active)),again=host&&[...active.attributes].find(a=>a.name.startsWith('data-po-'));
 projectSummary.innerHTML=summary;projectSummary.hidden=!summary;
 projectOverview.innerHTML=html;projectOverview.hidden=!html;$('editor').classList.toggle('hasOverview',!!html);
 for(const box of projectOverview.querySelectorAll('[data-po-text]')){
   const item=itemById(db,box.dataset.poText),body=item&&notesPreview(item,{whole:true});if(!body)continue;
   box.append(body);box.insertAdjacentHTML('beforeend',`<button type="button" class="poMore" data-po-open="${esc(item.id)}">Open ${esc(item.title||'(untitled)')}</button>`);
 }
 if(again)host.querySelector(`[${again.name}="${CSS.escape(again.value)}"]`)?.focus({preventScroll:true});
}
function projectOverviewClick(e){
 const b=e.target.closest('button');if(!b)return;const d=b.dataset,project=editorDisplayedId;
 if(d.poOpen){if(itemById(db,d.poOpen))openSelectedInFullEditor(d.poOpen);return}
 if(d.poFold){projectOverviewFolds={...projectOverviewFolds,[d.poFold]:!projectOverviewFolds[d.poFold]};try{localStorage.setItem(PROJECT_OVERVIEW_KEY,JSON.stringify(projectOverviewFolds))}catch{}}
 else if('poAll' in d)projectTasksAll=projectTasksAll===project?null:project;
 else if(d.poNote)projectNotesOpen.has(d.poNote)?projectNotesOpen.delete(d.poNote):projectNotesOpen.add(d.poNote);
 else if('poRead' in d){
   const notes=projectContents(itemById(db,project)).filter(i=>String(i.content||'').trim()),all=notes.every(i=>projectNotesOpen.has(i.id));
   for(const i of notes)all?projectNotesOpen.delete(i.id):projectNotesOpen.add(i.id);
 }
 else if('poLate' in d){if(projectOverviewFolds.tasks)projectOverviewFolds={...projectOverviewFolds,tasks:false};renderProjectOverview();projectOverview.querySelector('[data-po-group=late]')?.scrollIntoView({block:'center'});return}
 else return;
 renderProjectOverview();
}
for(const host of [projectSummary,projectOverview]){
 host.addEventListener('click',projectOverviewClick);
 host.addEventListener('contextmenu',e=>{const id=e.target.closest('[data-po-note],[data-po-item]')?.dataset,item=id&&itemById(db,id.poNote||id.poItem);if(item&&!e.target.closest('.itemMarker'))itemMenu(e,item)});
}
