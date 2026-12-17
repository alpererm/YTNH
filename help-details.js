"use strict";
// Help, item Details, tooltips, toasts and small display helpers.
// Declarations only; loaded before the main script.
function openHelp(){
 resetModalShell();
 const modalEl=document.querySelector(".modal");
 if(modalEl)modalEl.classList.add("helpModal");
 $("modalTitle").textContent="Help";
 $("modalText").textContent="";
 const keys=HELP_SHORTCUTS.map(([group,rows])=>`<h4>${esc(group)}</h4><div class="helpGrid">${rows.map(([spec,desc])=>`<span class="helpKeys">${esc(spec.split(' / ').map(part=>part.split(' or ').map(k=>/^[A-Za-z?\/]$|^(Up|Down|Left|Right|Home|Escape|Space|Enter|Tab|Backspace|Delete|Page Up|Page Down|F2|F11|N|T)$/.test(k)||!/[+]/.test(k)?k:shortcutText(k)).join(' or ')).join(' / '))}</span><span>${esc(desc)}</span>`).join('')}</div>`).join('');
 const sourceHTML=`
 <div class="helpContent">
   <details open><summary>Getting started</summary><p>Your notes, todos and plans live in a <strong>library</strong>, a single .ytnh file you choose. Use <strong>☰ → New Library…</strong> or <strong>Open Library…</strong> to start. New to YTNH? <strong>☰ → Open the Tour</strong> creates a practice library that walks you through everything. The <strong>Outline</strong> on the left holds everything; the right side shows the <strong>Calendar</strong>, <strong>Targets</strong> or the <strong>editor</strong> for the selected item.</p><p>Press <strong>N</strong> or <strong>T</strong> in the Outline (or ${esc(shortcutText('Mod+N'))} / ${esc(shortcutText('Mod+T'))} anywhere) to add a Note or a Todo; with the editor open you type its title straight away in the editor (Esc before typing removes it again). Double-click an item to write in it.</p></details>
   <details><summary>Outline and items</summary><p><strong>Notes</strong> hold writing; <strong>Todos</strong> have a status: Todo, Done, Waiting for, On hold or Cancelled. Click a Todo's marker to mark it done, and again to undo it: a Todo that was Waiting for, On hold or Cancelled goes back to that status. Right-click it for the other statuses. Only the marker changes status. Type <code>&gt;&gt;</code> in a title to choose the item’s parent from a list at the cursor; keep typing to narrow it, or create a new parent.</p><p><strong>Clicking items:</strong> everywhere (Outline, Calendar, Targets, milestones, Daily Planner) a click on an item's title selects it and shows it in the Outline, and switches the editor to it when the editor is open; a double-click opens it in the editor. Right-click any item for the same menu everywhere. A Todo's menu starts with a row of status buttons (Todo, Done, Waiting for, On hold, Cancelled); then come Open, <strong>Show in</strong> (Outline, Calendar or Daily Planner), <strong>Dates</strong> (due date, Schedule on…, remove dates), Pin to top, Move to…, Copy link, and Archive… and Delete… last. In the Outline, <strong>New</strong> adds a Note, Todo or heading below the row, a child Note or Todo, or a Todo planned as a Milestone (this week) or Target (this month). Arrow keys move through the menu; Right opens a submenu and Left closes it. With the keyboard, Enter (or Shift+Enter in the Outline) opens the item and the menu key or Shift+F10 shows its menu.</p><p>Drag a row to move it: drop on the top quarter of another row to place it before, the middle to make it a child, the bottom quarter to place it after. Drop on empty space to make it a top-level item. Dropping onto a collapsed item puts it inside without opening it. Use Group by to see items by date, type or tag.</p><p><strong>Sorting:</strong> right-click a parent and choose <strong>Sort children</strong> to put its items in order by title (A–Z or Z–A), due date, scheduled date, date created, last changed or status; right-click an empty part of the Outline to sort the top level (or the branch you've zoomed into), or a heading's <strong>Sort section</strong> to sort only its items. It sorts once: headings stay where they are and each section is sorted on its own, you can keep moving items afterwards, and Undo puts the old order back.</p><p><strong>Several items at once:</strong> ${IS_MAC?'⌘-click':'Ctrl+click'} adds or removes a row from the selection and Shift+click selects a range (${esc(shortcutText('Mod+Space'))} and ${esc(shortcutText('Mod+A'))} do the same from the keyboard). Shift with the arrow keys then moves, indents or outdents the selected rows together, keeping their order, and right-clicking one of them shows a menu for all of them: status, Pin, Move to…, Unschedule, Archive… and Delete….</p><p><strong>Headings</strong> divide a project into sections: select an item and press <strong>Ctrl/Cmd+Alt+Shift+H</strong>. A heading holds the items below it, drawn level with it rather than indented: they move, fold and promote with it, and its name shows in their path and search results. Its tags stay on the heading itself. Click a heading’s arrow to fold its section. With a heading selected, Ctrl/Cmd+N or T adds its first item; Shift+Left moves an item out of the heading’s project. Deleting a heading can keep its items; right-click it to rename it, sort its items or turn it into an ordinary parent or Note.</p><p><strong>Archive</strong> hides a branch but keeps it under its parent; restore it later from <strong>☰ → Archive…</strong>, where archived items are listed under their parent. <strong>Archive completed…</strong> there archives every branch that is finished all the way down, optionally only ones unchanged for 7, 30 or 90 days; finished items with unfinished children stay active, and one Undo reverses it. <strong>Cold archive</strong> moves archived branches into a separate file to keep the library small. Deleting asks whether to delete the children too or keep them; deleted items go to <strong>Recently deleted</strong> in the same dialog, where you can restore them under their parent for 30 days. Items linked in several places go there too when you choose <strong>Delete item everywhere</strong>; restoring puts their links back where those places still exist.</p><p><strong>History…</strong> in an item’s Details lists its earlier versions from this computer’s automatic backups; choose one to read it and <strong>Restore this version</strong> (Undo reverses it).</p><p><strong>Quick Open</strong> (Ctrl/Cmd+P, or Ctrl+Shift+Space from any app) finds items and shows each one’s parent path. Enter opens the item, Shift+Enter shows it in the Outline, and when nothing matches you can create a Note or Todo from what you typed. As in the Outline, <code>&gt;&gt;</code> and a name puts it under that item, <code>@</code> and a day schedules it, <code>!</code> and a day sets a Todo’s due date and <code>#tag</code> tags it; the Create row shows what will happen, and <code>@</code>, <code>#</code> and <code>&gt;&gt;</code> open the same pickers as in the Outline. With the Calendar first in Settings, Create Todo is offered first. Type <strong>&gt;</strong> first to run a command or change a setting, for example “&gt; archive completed” or “&gt; theme graphite”; <em>Item:</em> commands act on the selected item (Move to…, Copy link, History… and more).</p><p><strong>Backups</strong> are taken automatically while you work. YTNH keeps every copy from the last day, then one per day for a month, one per week for six months and one per month after that. To go back to one, use <strong>☰ → Backups and Recovery → Restore Earlier Version…</strong>; your current state is backed up first. If a library file couldn't be saved, or YTNH stopped before saving it, <strong>☰ → Backups and Recovery → Recover Unsaved Copy…</strong> opens the copy YTNH kept on this computer.</p><p><strong>Privacy:</strong> while a library is open, YTNH works on a copy of it on this computer. Once everything is saved to the library file, that copy is removed when you close the library or open another one, so nothing of a library kept in an encrypted folder stays outside it. Copies with work that isn't in the file yet are kept until you recover them; to remove one you don't need, select it in Recover Unsaved Copy and choose <strong>Discard…</strong>. If a library file is missing because you deleted it, the <strong>Library file unavailable</strong> message offers <strong>Forget on This Computer</strong>. <strong>☰ → Backups and Recovery → Automatic Backups…</strong> chooses where this library's backups go on this computer: in YTNH's folder, next to the library file (in a hidden folder, locked along with an encrypted folder; skipped while it's locked) or nowhere. <strong>☰ → Backups and Recovery → Forget This Library on This Computer…</strong> removes its copies, its backups in YTNH's folder and its place in Open Recent; the library file is not touched.</p></details>
   <details><summary>Writing</summary><p>The editor is rich text with Markdown underneath; switch to Source to see the Markdown. Type at the start of a line: <code>-</code> for a bullet, <code>1.</code> for a numbered list, <code>[]</code> for a checklist, <code>&gt;</code> for a quote, <code>#</code> to <code>###</code> for headings, <code>---</code> for a divider and three backticks then Enter for a code block. A numbered list starts at the number you type, such as <code>5.</code> or <code>1)</code>. Type a header row like <code>| Name | Date |</code> and press Enter to start a table.</p><p><strong>Markdown as you type:</strong> <code>**bold**</code>, <code>*italic*</code>, <code>&#96;code&#96;</code>, <code>~~strikethrough~~</code>, <code>==highlight==</code> and <code>[text](https://…)</code> turn into formatting as soon as you type the closing mark, and a web address becomes a link when you type a space after it. A line like <code>![description](https://…/picture.png)</code> imports that image into the library. Two hyphens <code>--</code> become a long dash (—) as you type, in titles and fields too; a third hyphen turns it back into <code>---</code>. Code and the Markdown source keep plain hyphens. Other characters you type that aren't formatting stay exactly as typed. Brackets close themselves; selecting text and typing a bracket, quote, <code>*</code>, <code>&#96;</code>, <code>~</code> or <code>=</code> wraps or formats it. Pasting a web address over selected words makes them a link.</p><p><strong>Folding:</strong> hover over a heading and click the chevron to its left to fold everything under it, up to the next heading of the same level; Ctrl/Cmd+. folds or unfolds the section you are in, and the command palette has Fold All Headings and Unfold All Headings. Folds are remembered for each item on this computer and never change the note. Find, the document outline and Enter on a folded heading unfold it.</p><p><strong>Slash menu:</strong> type <code>/</code> at the start of a line or after a space to pick a heading, list, checklist, quote, code block, divider, table, image, link, inline Todo or date. Keep typing to filter; Enter chooses, Space or Esc closes it and keeps the <code>/</code>. In the middle of a line, a heading, list, checklist or quote changes the whole paragraph, Code block turns the paragraph into code and Divider goes below it; the rest is inserted where you typed. <strong>Date</strong> opens the date picker and types the day you choose.</p><p><strong>Formatting a selection:</strong> select text and a small toolbar appears for bold, italic, underline, code and links.</p><p>Type <code>[[</code> (or <code>![[</code> to embed) to link another item: suggestions appear as you type, best title matches first, with options to create a new Note or Todo. Links show as green text; embeds keep their box. Ctrl/Cmd+click or double-click a link to open it; a plain click places the cursor. Links survive renaming and moving; the side panel lists backlinks, which open with a single click.</p><p><strong>Inline Todos:</strong> type <code>&lt;call the supplier&gt;</code> inside a sentence to create a child Todo. Inside the brackets, <code>@tomorrow</code> schedules it, <code>!friday</code> gives it a due date and <code>[</code> chooses another parent. Start with d, w, h or c for Done, Waiting for, On hold or Cancelled; t or m for a Target or Milestone. <code>!&lt;</code> points to an existing Todo. <code>[</code> and <code>!&lt;</code> open a small list at the cursor, like <code>[[</code>: keep typing to narrow it, then press Enter (Escape closes it). Right-click one to change its status or choose <strong>Show in Outline</strong>; Ctrl/Cmd+click opens it.</p><p><strong>Images:</strong> paste or drop an image into a note. YTNH keeps a copy inside your library, so it still shows on another computer.</p><p><strong>Attached files:</strong> in the desktop app, <strong>Attach file</strong> (the paperclip next to Insert image in Formatting) copies any file into your library, so it travels with the library file and opens on any computer even if the original moves. It shows as a small file chip; double-click it, or Ctrl/Cmd+click, to open it in its app, and Backspace removes it. Large files ask first, because they make the library bigger. To point to a file where it is instead, paste or type a file link.</p><p><strong>Files:</strong> the paperclip tab in the side panel (Alt+3, ⌥3 on a Mac) shows a card for each picture, attached file and linked file in the item, with the icons used in Formatting. Each card starts with its <strong>Date</strong>: the day it was added, which you can change with the date field and its calendar (clearing it goes back to that day). Right-click a card to show it in the note, open it, show it in its folder (<strong>${IS_MAC?'Show in Finder':'Show in File Explorer'}</strong>), <strong>Rename…</strong> it (the name may leave off the extension, the file keeps its type; for an attached file or picture you choose whether the note shows the new name too), take it off the list with <strong>Remove from Files list</strong> (it stays in the note; <strong>Show hidden</strong> brings it back) or <strong>Delete…</strong> it from the note. For a link to a file on your computer, Rename and Remove link change only the note, never the file on your disk. Right-clicking a file link, an attached file or a picture in the note gives the same commands, with <strong>Show in Files pane</strong>. <strong>+ Add field</strong> on the selected card adds a field such as Owner or Status; fields belong to the whole library, so a field you add or remove appears in, or disappears from, every item (YTNH warns you first, and Undo brings it back). Point at a field to show its × for removing it. The chevron beside a card folds it; the buttons at the top fold or unfold them all. Click a file's name to show it in the note; double-click to open it in its app.</p><p><strong>Find and replace:</strong> Ctrl/Cmd+F opens a small panel at the top right of the editor; Ctrl/Cmd+H (⌘⌥F on a Mac) opens it with Replace. Enter and Shift+Enter move between matches, Tab jumps to Replace, Enter there replaces and moves on, and Ctrl/Cmd+Enter replaces all. Matching ignores case.</p></details>
   <details><summary>Calendar</summary><p>Drag an item onto a day to schedule it; drag a chip to another day to move it. An item can have several dates. Todos can repeat daily, on weekdays, weekly on chosen days or monthly; each occurrence keeps its own status.</p><p>Click an empty part of a day to select it (a thin outline marks it); double-click it, or press Enter, to show only that day's items in the Outline. Right-click an empty part of a day for a new Todo or Note on that day, or a Todo due that day; right-click the Due strip for a Todo due that day or to choose when the strip shows; right-click a week number for a new Milestone in that week. New items go at the end of the Outline, ready for their title. While that filter is on it follows the day you select; Escape clears it. Click the month title to jump to a date.</p><p><strong>Choosing dates:</strong> every date field opens the same small calendar. Click the month name for the months of that year, and the year for a range of years; <strong>Today</strong> picks today. Arrow keys move a day, Page Up and Page Down a month, Shift+Page Up and Page Down a year, and Escape steps back out of the month or year view.</p><p> Weekends are hidden by default; show them under Filters → More. There, or in Settings → Calendar, <strong>Notes in Calendar by</strong> also lists unscheduled Notes on the day they were created or last modified, greyed out below the scheduled items, for each library. They open, select and show in the Outline like any item; drag one onto a day to schedule it. With a day selected, press Tab to move into its items: Up and Down select them (and show them in the Outline), Space marks a Todo done, Enter opens one and Escape goes back to the day. A day shows up to 5 items and then ···; click + under the week number to see everything in that week, and − to go back.</p><p><strong>Due dates:</strong> a Todo can have one due date, set under <strong>Due</strong> in Properties, separate from the days it's scheduled. In a Todo's title, or inside an inline Todo's brackets, type <code>!</code> and a day, such as <code>!tomorrow</code> or <code>!12/12/2026</code>, and pick the suggestion (<code>@</code> schedules it instead). Due Todos appear in the <strong>Due strip</strong> under their week's days (marked with a flag beside the week number), up to 3 a day. Click one to highlight the days it's scheduled (Escape clears it); double-click to open it. Drag a Todo into a day's Due box to give it that due date, or between Due boxes to change it; hold Ctrl+Shift (⌘⇧ on a Mac) while dropping on a day to do the same. Drag a due Todo onto a day to schedule it there, or onto the Daily Planner for a time block. Settings → Calendar shows the strip in weeks with due items, always, or never. Repeating Todos have no due date.</p><p><strong>Icons in the Outline:</strong> a calendar icon marks scheduled items, a repeat icon repeating Todos and a clock items planned in the Daily Planner. Hover to see the dates; click to go there. The calendar icon turns red when an unfinished Todo's dates have all passed. A flag marks a due date: grey, amber when it's due today or tomorrow, red when it's overdue. Hover it for the date; click it to see the item in the Due strip. Group by → Due date lists Todos by due date.</p><p><strong>Colours:</strong> a Todo's circle shows its status everywhere: graphite for open, filled for Done, amber for Waiting for, violet for On hold and grey for Cancelled. Meetings are teal.</p><p><strong>Animations:</strong> views, panels and dialogs fade or slide in briefly; switching items and days stays instant. Turn them off under Settings → General → Animations, or with your system’s Reduce motion setting.</p><p>To remove an item from a day, middle-click it, select it and press Delete, or right-click it and choose Remove this date.</p></details>
   <details><summary>Daily Planner</summary><p>Open it with the panel button beside Targets or ${esc(shortcutText('Mod+Shift+D'))}. Click an empty time slot (or press Enter on it) to plan a Note, Todo or meeting, or drag an item from the Outline onto the timeline. Planning an unscheduled item also schedules it for that day.</p><p>Click a planned item to show it in the Outline; double-click to open it. Double-click a meeting to write in its document. The red line shows the current time. The pin keeps the planner on one day while you browse the Calendar.</p></details>
   <details><summary>Targets and milestones</summary><p>A <strong>Target</strong> is a Todo with a start and end month, shown as a bar in Targets. A <strong>Milestone</strong> is a Todo planned for a week. Choose one or the other under <strong>Plan as</strong> in Properties; an item can't be both. Drag a Todo onto a week number in the Calendar to make it a Milestone in that week. Items under a target count towards it; the number on a bar shows milestones done out of the total.</p><p>Notes have no status of their own: a Note under a finished Todo, Target or Milestone is hidden with it, and appears dimmed when you show inactive items.</p><p>In Targets the ‹ › arrows move one year; Page Up and Page Down move five.</p></details>
   <details><summary>Board</summary><p>The <strong>Board</strong> button beside Targets (${esc(shortcutText('Mod+5'))}) shows the items inside the selected item as cards on a grid: columns and rows by Status, Scheduled or Due (by day, week or month), Tags, Note or Todo, or your own fields. The path at the top goes back up; <strong>▸ n inside</strong> on a card opens that card's board. Click a card to select it, double-click to open it, right-click for its menu; Ctrl/⌘+Enter or Space marks a Todo done. ${esc(shortcutText('Mod+Down'))} opens the board inside the selected card and ${esc(shortcutText('Mod+Up'))} goes back up to the board outside. In Focus Mode (${esc(shortcutText(IS_MAC?'Ctrl+Mod+F':'F11'))}) the board fills the window. An arrow says one item comes before another: in the Outline a Todo that waits shows “⧗ after …”, and it is Ready to start once everything it waits for is done (right-click → Comes after… sets the same link).</p><p>Drag a card to another box to change its status, date or tag (one Undo step); a card dropped inside its own box stays where you put it. Double-click an empty spot in a box to add a card there. Drag a card's edge to stretch it over more weeks (a Scheduled date in each), tags or a date field's range. Drag the round handle on a card's right onto another card to draw an arrow: this one comes before that one. Click an arrow and press Delete to remove it; right-click to reverse it.</p><p><strong>Show → Fields…</strong> adds your own fields (a list, several from a list, text, number, date, checkbox); fill them in the editor's Properties or with <strong>Board fields…</strong> in an item's menu. Each board keeps its own <strong>views</strong> (View → New view…), with their columns, rows and the fields the cards show. <strong>☰ → Import → Import Board File…</strong> brings in a board from the Boards app (a .board.json) as a new Note with its cards inside.</p></details>
   <details><summary>Search and filters</summary><p>Press / (or Ctrl/⌘+Shift+F from anywhere) or click the magnifier to search the Outline; the × in the field clears it. Press Down or Tab to move into the results, then Up and Down to go through them while the search stays. Search fields, and the lists that open at the cursor, are never autocorrected by the system. Search is forgiving about typos. Use <code>#tag</code> for tags (it also finds nested tags such as <code>#tag/sub</code>, and <code>#sub</code> finds them too), <code>status:Done</code>, <code>created:&gt;=2026-01-01</code> or <code>scheduled:&lt;=2026-12-31</code>. Filters narrow by type, status, recurrence and dates; chips beside Filters show what's active, and Clear all (Alt+Shift+C, ⌥⇧C on a Mac) resets them.</p><p><strong>Search, filters and the Calendar:</strong> Filters hide items in the Calendar too. A search, or zooming into a branch, only dims Calendar items that don't match, so every day keeps its place; hover a dimmed item to see it clearly.</p><p><strong>Tags</strong> come from the Tags field and from <code>#tags</code> typed in the text; both count as the item's own tags, and children inherit them. Turn tags under items in the Outline on or off under Settings → Appearance.</p></details>
   <details><summary>Files, saving and syncing</summary><p>Changes save automatically to a working copy on this computer. <strong>Save</strong> (and closing the app) updates your library file. Once everything is in the library file, that working copy is removed when you close the library or open another one. If saving fails, your local work is kept and YTNH offers to retry or Save As.</p><p>Keep a backup with <strong>☰ → Backups and Recovery → Back Up Library…</strong>: it saves a complete copy as a separate .ytnh file, which you can open with Open Library. <strong>☰ → Export → Export as JSON…</strong> saves an open-format copy (the library as JSON, plus images and cold archives) for use outside YTNH. If you use OneDrive or another sync service, let it finish before opening the library on another computer, and don't edit the same library on two computers at once. If another computer saved the library while you had unsaved changes here, <strong>Keep Both</strong> copies the items it changed into a “Conflicting changes from another computer” branch and then saves everything, so nothing is lost.</p></details>
   <details><summary>Outlook calendar</summary><p>Export your Outlook calendar as an .ics file, then choose <strong>☰ → Import → Import Outlook Calendar…</strong> and review the changes before importing. To bring in later changes, export again from Outlook into the same folder and choose Reimport: it reads the newest .ics file in that folder. Meetings in a time zone YTNH can't recognise are skipped and listed in the review.</p></details>
   <details><summary>Importing Markdown</summary><p>Choose <strong>☰ → Import → Import Markdown Folder…</strong> and pick a folder. Each Markdown file becomes a Note named after the file, inside an <strong>Imported – folder name</strong> Note; subfolders become Notes with their files inside. Tags and dates from front matter are kept, images the files point to are copied into your library, and links between the files become item links. Hidden folders such as .obsidian are skipped. One Undo removes the whole import.</p></details>
   <details><summary>Keyboard shortcuts</summary><div class="helpShortcuts">${keys}</div></details>
 </div>`;
  buildHelpPanes(sourceHTML);
 $("modalOK").textContent="Close";
 $("modalCancel").classList.add("hidden");
 $("modalbg").classList.add("open");
 $("modalOK").onclick=closeModalShell;
 setTimeout(()=>$('helpSearch').focus(),0);
}
// Help as a dialog with a section list on the left and one page on the right. The text above stays the single
// source: each <details> becomes a page, and a paragraph starting with a bold "Label:" becomes a subheading.
const HELP_GROUPS=[[null,['Getting started']],['Using YTNH',['Outline and items','Writing','Calendar','Daily Planner','Targets and milestones','Board','Search and filters']],['Library',['Files, saving and syncing','Outlook calendar','Importing Markdown']],[null,['Keyboard shortcuts']]];
const HELP_ICONS={'Board':'<rect x="3.5" y="3.5" width="7" height="5.5" rx="1.3"/><rect x="13.5" y="3.5" width="7" height="5.5" rx="1.3"/><rect x="3.5" y="15" width="7" height="5.5" rx="1.3"/><rect x="13.5" y="15" width="7" height="5.5" rx="1.3"/><path d="M7 9v2.2q0 .8.8.8h8.4q.8 0 .8.8v.7"/>','Getting started':'<path d="M6 21V4h11l-2 4 2 4H6"/>','Outline and items':'<path d="M4 5h16M9 12h11M9 19h11M5 5v14h4M5 12h4"/>','Writing':'<path d="m5 19 1-4L16.5 4.5l3 3L9 18z"/>','Calendar':ITEM_ICON_PATHS.calendar,'Daily Planner':ITEM_ICON_PATHS.clock,'Targets and milestones':'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".6"/>','Search and filters':'<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>','Files, saving and syncing':'<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>','Outlook calendar':ITEM_ICON_PATHS.calendar,'Importing Markdown':'<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>','Keyboard shortcuts':'<rect x="3" y="7" width="18" height="11" rx="2"/><path d="M7 11h.01M11 11h.01M15 11h.01M8 14.5h8"/>'};
function helpIcon(title){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(HELP_ICONS[title]||'')+'</svg>'}
function buildHelpPanes(sourceHTML){
 const source=document.createElement('div');source.innerHTML=sourceHTML;
 const pages=new Map();
 for(const d of source.querySelectorAll('details')){
   const title=d.querySelector('summary').textContent.trim();d.querySelector('summary').remove();
   const page=document.createElement('div');page.className='helpPageBody';
   for(const node of [...d.childNodes]){
     const lead=node.nodeType===1&&node.tagName==='P'&&node.firstElementChild?.tagName==='STRONG'&&node.firstChild===node.firstElementChild&&/:\s*$/.test(node.firstElementChild.textContent)?node.firstElementChild:null;
     if(lead){const h=document.createElement('h4');h.textContent=lead.textContent.replace(/:\s*$/,'');lead.remove();if(node.firstChild?.nodeType===3)node.firstChild.data=node.firstChild.data.replace(/^\s+/,'').replace(/^\p{Ll}/u,c=>c.toUpperCase());page.append(h)}
     page.append(node);
   }
   pages.set(title,page);
 }
 const nav=document.createElement('nav'),view=document.createElement('section'),empty=document.createElement('p');
 nav.className='helpNav';nav.setAttribute('aria-label','Help sections');view.className='helpPage';view.tabIndex=-1;empty.className='helpEmpty';empty.textContent='No matches';empty.hidden=true;
 const search=document.createElement('input');search.id='helpSearch';search.className='field helpSearch';search.type='search';search.placeholder='Search help';search.setAttribute('aria-label','Search help');
 for(const name of ['autocorrect','autocapitalize'])search.setAttribute(name,'off');search.spellcheck=false;
 nav.append(search);
 const buttons=new Map();
 for(const [group,titles] of HELP_GROUPS){
   if(group){const g=document.createElement('div');g.className='helpGroup';g.textContent=group;nav.append(g)}
   for(const title of titles){if(!pages.has(title))continue;const b=document.createElement('button');b.type='button';b.className='helpNavItem';b.innerHTML=helpIcon(title);const t=document.createElement('span');t.textContent=title;b.append(t);b.onclick=()=>{show(title);b.focus({preventScroll:true})};buttons.set(title,b);nav.append(b)}
 }
 nav.append(empty);
 let current=null;try{current=localStorage.getItem('ytnh-help-section')}catch{}
 if(!pages.has(current))current='Getting started';
 const query=()=>search.value.trim().toLowerCase();
 function mark(root,q){
   if(!q)return;const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),hits=[];
   while(walker.nextNode())if(walker.currentNode.data.toLowerCase().includes(q))hits.push(walker.currentNode);
   for(const node of hits){let rest=node;for(;;){const i=rest.data.toLowerCase().indexOf(q);if(i<0)break;const hit=rest.splitText(i);rest=hit.splitText(q.length);const m=document.createElement('mark');hit.replaceWith(m);m.append(hit)}}
 }
 function filteredPage(title,q){
   const page=pages.get(title).cloneNode(true);
   // Keyboard shortcuts: show only the matching rows and their groups.
   const grids=[...page.querySelectorAll('.helpGrid')];
   if(q&&grids.length){for(const g of grids){const cells=[...g.children];for(let i=0;i<cells.length;i+=2){const hit=(cells[i].textContent+' '+cells[i+1].textContent).toLowerCase().includes(q);cells[i].hidden=cells[i+1].hidden=!hit}const h=g.previousElementSibling;if(h?.tagName==='H4')h.hidden=cells.every(c=>c.hidden)}}
   mark(page,q);return page;
 }
 function matches(title,q){return !q||(title+' '+pages.get(title).textContent).toLowerCase().includes(q)}
 function show(title,{focus=false}={}){
   current=title;try{localStorage.setItem('ytnh-help-section',title)}catch{}
   for(const [t,b] of buttons){b.classList.toggle('active',t===title);b.setAttribute('aria-current',t===title?'page':'false')}
   const h=document.createElement('h3');h.textContent=title;h.id='helpPageTitle';view.setAttribute('aria-labelledby','helpPageTitle');
   view.replaceChildren(h,filteredPage(title,query()));view.scrollTop=0;
   if(focus)view.focus({preventScroll:true});
   view.querySelector('mark')?.scrollIntoView({block:'nearest'});
 }
 search.oninput=()=>{
   const q=query();let first=null;
   for(const [t,b] of buttons){const hit=matches(t,q);b.hidden=!hit;if(hit&&!first)first=t}
   nav.querySelectorAll('.helpGroup').forEach(g=>{let n=g.nextElementSibling,any=false;while(n&&!n.classList.contains('helpGroup')){if(n.classList.contains('helpNavItem')&&!n.hidden)any=true;n=n.nextElementSibling}g.hidden=!any});
   empty.hidden=!!first;
   if(!first){view.replaceChildren();return}
   show(q&&!matches(current,q)?first:current);
 };
 // Up and Down move through the sections (also from the search field); Enter or Tab goes to the page.
 nav.addEventListener('keydown',e=>{
   const list=[...buttons.entries()].filter(([,b])=>!b.hidden),i=list.findIndex(([t])=>t===current);
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const next=list[Math.max(0,Math.min(list.length-1,i+(e.key==='ArrowDown'?1:-1)))];if(next){show(next[0]);if(e.target!==search)next[1].focus()}}
   else if(e.key==='Enter'&&e.target===search){e.preventDefault();view.focus()}
 });
 const wrap=document.createElement('div');wrap.className='helpContent helpPanes';wrap.append(nav,view);
 const close=document.createElement('button');close.type='button';close.className='helpClose';close.setAttribute('aria-label','Close Help');close.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';close.onclick=closeModalShell;
 $("modalExtra").replaceChildren(wrap,close);show(current);
}
function copyPlainText(textValue){
 const fallback=()=>{
   const t=document.createElement("textarea");t.value=textValue;t.style.position="fixed";t.style.opacity="0";
   document.body.append(t);t.select();let ok=false;try{ok=document.execCommand("copy")}catch{}t.remove();
   if(ok)toast("Copied");else toast("Copy failed — select the reference manually.");
 };
 if(navigator.clipboard?.writeText)navigator.clipboard.writeText(textValue).then(()=>toast("Copied")).catch(fallback);
 else fallback();
}
function openItemDetails(){if(!selected)return;if(!editorIsOpen())edit(selected);selectSidebarTab('details')}
function renderItemDetails(host){
 const i=itemById(db,selected);if(!i)return;
 const parent=i.parentId?itemById(db,i.parentId):null;
 const childCount=childrenOf(db,i.id).length;
 const explicit=normalizeTagList(i.explicitTags||[]);
 const inherited=inheritedTags(db,i);
 const dates=(i.scheduledDates||[]);
 const recurrenceLabels={daily:"Daily",weekdays:"Weekdays (Mon–Fri)",weekly:"Weekly",monthly:"Monthly"};
 const recurrence=i.type==="Todo"&&i.recurrence?.frequency
   ?`${recurrenceLabels[i.recurrence.frequency]||i.recurrence.frequency} · every ${Math.max(1,Number(i.recurrence.interval)||1)} · from ${i.recurrence.startDate?displayDate(i.recurrence.startDate):"not set"}`
   :"None";
 const nextOccurrence=i.type==="Todo"&&i.recurrence?.frequency
   ?(occurrenceDates(i,today(),iso(new Date(new Date().getFullYear()+2,new Date().getMonth(),new Date().getDate(),12)))[0]||"None in next 2 years")
   :"—";
 const linkRef=`[[${refToken(i.id)}]]`,embedRef=`![[${refToken(i.id)}]]`;
 // The same kind names as the markers and menus; Targets and Milestones are Todos underneath, Headings are Notes.
 const kind=i.heading?'Heading':i.target?'Target':isMilestone(i)?'Milestone':isRecurringTodo(i)?'Repeating Todo':i.type;
 const repeats=i.type==="Todo"&&!!i.recurrence?.frequency;
 const own=ownTags(i),fromParents=inherited.filter(t=>!own.includes(t));
 const chips=list=>list.map(t=>`<span class="detailChip">#${esc(t)}</span>`).join("");
 host.innerHTML=`
   <div class="detailsGrid"><div><span>Type</span><strong>${esc(kind)}</strong></div>
     <div><span>Status</span><strong>${esc(i.type==="Todo"?(i.status||"Todo"):"—")}</strong></div>
     <div><span>Created</span><strong>${esc(new Date(i.createdAt).toLocaleString('en-GB',{hourCycle:'h23'}))}</strong></div>
     <div><span>Updated</span><strong>${esc(new Date(i.updatedAt).toLocaleString('en-GB',{hourCycle:'h23'}))} <button type="button" class="itemHistoryButton" data-item-history="${esc(i.id)}">History…</button></strong></div>
     <div><span>Parent</span><strong>${parent?esc(parent.title||"(untitled)"):"Root"}</strong></div>
     <div><span>Direct children</span><strong>${childCount}</strong></div>
     <div><span>Backlinks</span><strong>${backlinksFor(i.id).length}</strong></div>
     ${repeats?`<div><span>Repeats</span><strong>${esc(recurrence)}</strong></div><div><span>Next occurrence</span><strong>${esc(/^\d{4}-\d\d-\d\d$/.test(nextOccurrence)?displayDate(nextOccurrence):nextOccurrence)}</strong></div>`:''}
   </div>
   <div class="detailsSection"><strong>Scheduled dates</strong><div>${dates.length?dates.map(d=>`<span class="detailChip">${esc(displayDate(d))}</span>`).join(""):'<span class="muted">None</span>'}</div></div>
   ${dueDateOf(i)?`<div class="detailsSection"><strong>Due</strong><div><span class="detailChip">${esc(displayDate(dueDateOf(i)))}</span></div></div>`:''}
   <div class="detailsSection"><strong>Tags</strong><div>${own.length?chips(own):'<span class="muted">None</span>'}</div></div>
   ${fromParents.length?`<div class="detailsSection"><strong>Inherited tags</strong><div>${chips(fromParents)}</div></div>`:''}
   <div class="detailsSection"><strong>ID</strong><div class="copyRow detailIdRow"><input id="detailUuid" class="field mono-code detailUuid" readonly value="${esc(i.id)}" aria-label="Item ID"></div>
     <div class="detailCopyButtons"><span class="muted">Copy:</span><button type="button" data-copy-ref="uuid" title="Copy the ID">ID</button><button type="button" data-copy-ref="link" title="Copy a link to paste in a note">Link</button><button type="button" data-copy-ref="embed" title="Copy an embed to paste in a note">Embed</button></div></div>`;
 host.querySelector('[data-copy-ref="uuid"]').onclick=()=>copyPlainText(i.id);
 host.querySelector('[data-copy-ref="link"]').onclick=()=>copyPlainText(linkRef);
 host.querySelector('[data-copy-ref="embed"]').onclick=()=>copyPlainText(embedRef);
 host.querySelectorAll("[data-item-history]").forEach(b=>b.onclick=()=>openItemHistory(b.dataset.itemHistory));
}
function suppressTooltipTitles(root=document){
 const nodes=[];
 if(root instanceof Element&&root.hasAttribute("title"))nodes.push(root);
 if(root.querySelectorAll)nodes.push(...root.querySelectorAll("[title]"));
 for(const el of nodes){
   if(el.classList.contains('targetBar'))continue;
   const value=el.getAttribute("title");
   if(value&&!el.getAttribute("aria-label")&&!el.textContent.trim())el.setAttribute("aria-label",value);
   el.removeAttribute("title");
 }
}
function installTooltipSuppression(){
 suppressTooltipTitles(document);
 const observer=new MutationObserver(records=>{
   for(const r of records){
     if(r.type==="attributes"&&r.target instanceof Element&&r.target.hasAttribute("title"))suppressTooltipTitles(r.target);
     for(const n of r.addedNodes)if(n instanceof Element)suppressTooltipTitles(n);
   }
 });
 observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["title"]});
}

function toast(s){$("toast").textContent=s;$("toast").classList.remove("hidden");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.add("hidden"),2600)}
function md(s){let x=esc(s||"");x=x.replace(/^### (.*)$/gm,"<h3>$1</h3>").replace(/^## (.*)$/gm,"<h2>$1</h2>").replace(/^# (.*)$/gm,"<h1>$1</h1>").replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/\*(.+?)\*/g,"<em>$1</em>").replace(/`([^`]+)`/g,"<code>$1</code>").replace(/\n/g,"<br>");return x}


const APP_THEMES={light:'Paper White',dark:'Graphite Dark'};
function appearanceTheme(value){
 if(value==='midnight'||value==='amber')return 'dark';
 if(value==='sepia')return 'light';
 return Object.hasOwn(APP_THEMES,value)?value:null;
}
const APPEARANCE_KEY='local-notes-todos-appearance';
const APP_FONTS={system:['System default','system-ui,-apple-system,"Segoe UI",sans-serif'],sans:['Arial / Helvetica','Arial,Helvetica,sans-serif'],serif:['Georgia','Georgia,"Times New Roman",serif'],mono:['Monospace','ui-monospace,SFMono-Regular,Consolas,monospace'],bearSans:['Bear Sans','"Bear Sans",system-ui,sans-serif'],avenir:['Avenir','Avenir,system-ui,sans-serif'],avenirNext:['Avenir Next','"Avenir Next",Avenir,system-ui,sans-serif']};
const CUSTOM_FONTS_KEY='ytnh-added-fonts';
let addedFontFamilies=[];

// Item history: earlier versions of one item from this computer's automatic backups.
async function openItemHistory(id){
 const item=itemById(db,id);if(!item)return;
 const reader=window.notesDesktop?.sqlite?.itemHistory;
 if(!reader){toast('Version history comes from the automatic backups of the desktop app.');return}
 let versions;try{versions=await reader(id)}catch(e){toast('Could not read version history: '+e.message);return}
 const same=v=>v.title===item.title&&v.content===item.content&&(item.type!=='Todo'||v.status===item.status);
 versions=(versions||[]).filter(v=>!same(v));
 const when=v=>new Date(v.savedAt).toLocaleString('en-GB',{hourCycle:'h23',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}).replace(/\bSept\b/,'Sep');
 resetModalShell();$('modalTitle').textContent='History';
 $('modalText').textContent=versions.length?`${versions.length} earlier version${versions.length===1?'':'s'} of “${item.title||'(untitled)'}” from this computer’s automatic backups. Versions saved on your other computers appear only there.`:`No earlier versions of “${item.title||'(untitled)'}” in this computer’s backups yet. Backups are made while you work, and each computer keeps its own.`;
 $('modalExtra').innerHTML=versions.length?`<div class="historyPicker"><div class="historyList" role="listbox" aria-label="Versions">${versions.map((v,n)=>`<button type="button" role="option" data-version="${n}"><strong>${esc(when(v))}</strong><small>${esc(v.title||'(untitled)')}${item.type==='Todo'?' · '+esc(v.status):''}${v.archived?' · archived':''}</small></button>`).join('')}</div><div class="historyPreview"><h4 id="historyTitle"></h4><pre id="historyText"></pre><button type="button" id="historyRestore" class="primary">Restore this version</button></div></div>`:'';
 $('modalOK').textContent='Close';$('modalOK').onclick=closeModalShell;$('modalCancel').classList.add('hidden');$('modalbg').classList.add('open');
 if(!versions.length)return;
 let current=0;
 const show=n=>{current=n;const v=versions[n];$('modalExtra').querySelectorAll('[data-version]').forEach(b=>b.setAttribute('aria-selected',String(Number(b.dataset.version)===n)));$('historyTitle').textContent=v.title||'(untitled)';$('historyText').textContent=v.content||'(empty)'};
 $('modalExtra').querySelectorAll('[data-version]').forEach(b=>b.onclick=()=>show(Number(b.dataset.version)));
 $('historyRestore').onclick=()=>{
   const v=versions[current],target=itemById(db,id);if(!target)return;
   checkpoint();target.title=v.title;target.content=v.content;if(target.type==='Todo'&&TODO_STATUSES.includes(v.status))target.status=v.status;touch(db,target);
   closeModalShell();render();if(editorIsOpen()&&selected===id)edit(id);toast('Restored the version from '+when(v)+'. Undo reverses it.');
 };
 show(0);
}
