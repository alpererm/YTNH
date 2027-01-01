// What comes before and after an item, as text chips: the app shows signs (⧗ ⚠ →N) instead, these only help the tests read the same facts.
function orderChip(item,list,kind,{cls='',lead='',tip=''}={}){
 const arrow=kind==='before'?'←':'→',one=list.length===1;
 const text=one?orderChipTitle(list[0]):list.length+(kind==='before'?' before':' next');
 const full=(tip?tip+' · ':'')+(one?orderChipTitle(list[0]):(kind==='before'?'Before this: ':'After this: ')+list.map(orderChipTitle).join(', '));
 const target=`data-order-menu="${kind}" data-order-of="${esc(item.id)}" aria-haspopup="menu"`;
 return `<button type="button" tabindex="-1" class="orderChip ${kind==='before'?'orderBefore':'orderNext'}${cls}" ${target} data-tip="${esc(full)}" aria-label="${esc((kind==='before'?'Before this: ':'After this: ')+list.map(orderChipTitle).join(', '))}"><span class="orderChipText">${lead}${arrow} ${esc(text)}</span></button>`;
}
function orderOutlineChips(item){
 if(!db||item.heading)return '';
 const out=[],before=orderStillBefore(item),waits=orderWaitsFor(item),next=orderBeforeItems(item);
 if(before.length){
   const warn=orderWarning(item);
   out.push(orderChip(item,before,'before',{cls:(waits.length?' orderWaits':'')+(warn?' orderClash':''),lead:warn?'⚠ ':'',
     tip:warn?warn.replace(/\n/g,' · '):waits.length&&waits.length<before.length?'Still waits for '+waits.map(orderChipTitle).join(', '):''}));
 }
 if(next.length)out.push(orderChip(item,next,'next'));
 return out.join('');
}
window.orderOutlineChips=orderOutlineChips;
