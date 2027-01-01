# Changelog

User-visible changes to YTNH. Older entries keep their original wording; names such as "Local Notes & Todos", "database" and "master" refer to how the app was called at the time.

## 11.23.0 — 2027-01-01

- **Saving never stops quietly.** A save that fails is tried again every few seconds, and a bar above the app, with Retry and Export a Copy, stays until it works.
- **Opening and closing a note never changes it.** Cells beyond a table's header row were lost; a table is now as wide as its longest row. Other bullets and numbers (`*`, `1. 1. 1.`) stay as you wrote them until you edit the note.
- **The same library in two tabs (browser version):** the second tab says so at once, and a tab you come back to says when the library was changed elsewhere. The recovery window explains it too.
- **Earlier versions go back a month (browser version):** the last 40, and before those one a day for 31 days.
- **The library file stops growing with every save (browser version).** Autosaves between two saves to the file count as one, and repeated history records are left out. The Windows and Mac app reads these files as before.
- **One pane at a time on a phone held upright,** with Outline, Calendar, Note and Details at the bottom. A tap on a row opens the item.
- **Much faster with thousands of rows:** the Outline is redrawn in a fraction of the time, most of all on a Mac.
- **Dates in Dutch:** 5 januari, morgen, overmorgen, volgende vrijdag, over 3 dagen. Also dates with dashes (31-12-2026), and dates from 2000 on.
- **Replace image works again.**
- **Keyboard and screen readers:** the Outline's headings are part of its tree, and items in the Calendar no longer hold a button inside a button.
- **The folder windows for attached files** say what is really copied: the file's name, without its path.
- **A calmer Outline:** Tasks written in a note stay in the note, and the Outline hides them until you press the button with two circles at its top (⌥⇧I / Alt+Shift+I). The same button hides the Tasks of Projects; it replaces “Tasks hidden” beside Projects. A Task outside a Project that has text or items of its own stays visible, and notes keep their counts.
- **New filter: Planned or Unplanned Tasks.** Unplanned lists the open Tasks without a date, ready to drag to the Calendar, which stays complete. Filters that look for Tasks also show the ones the button hides.
- **Lines into Tasks:** ⌘⌥↩ / Ctrl+Alt+Enter turns the line you are in, or every selected line, into a Task that stays in the note. Also in the / menu: Turn this line into a Task. Lines with a link or a picture stay as they are.
- **Pasted bullets become real lists:** lines that start with •, ◦, ▪ and so on, and two or more lines with –.
- **⌘F / Ctrl+F searches what you look at:** the Outline, also beside an open note, the note, or Project tasks.
- **Move all late Tasks to today:** right-click the Late group in the Outline or in Project tasks, or use Quick Open. YTNH asks first, and one Undo takes it back.
- **The right panel and Quick Open follow the Interface size** too.
- **Drop or paste any file on a note.** Pictures are shown, other files are attached; one that can't be added no longer keeps the others out. A picture pasted in a table or code block goes below it, and BMP pictures work.
- **Text copied from Word with a picture** is pasted in the Mac and Windows app too, and says that the picture didn't come along.
- **Outlook import:** a meeting that can't be read is skipped and named instead of stopping the import, and a meeting that repeats without an end comes in for the past year and the year ahead.
- **The Board, Project tasks and the Calendar's numbers follow the Interface size** in Settings.
- **Smaller fixes:** Take the Tour no longer asks to discard changes when no library is open, a file dropped beside the note no longer replaces YTNH in a browser, letting an arrow go on its own card makes no new card, and dropping an Outline row in a large library is quicker.
- **Edits are safer.** Undo after a paste, a split line or a deleted Task takes back exactly that step. Half an emoji in a text no longer stops saving, and a save the browser refused is tried again instead of being taken as saved.
- **Fixed: a library that could no longer be saved** after restoring a branch in which something had been archived or deleted earlier. What comes back with the branch is no longer removed for good after 30 days either.
- **Keep Both keeps everything.** When the library changed on two computers, YTNH first saves a copy of the other file, then merges it, and says what came along.
- **The browser version opens what it has** when a library file was moved or deleted, and helps you find it. Opening a file you have unsaved edits for asks which version to continue with; your edits stay available under Restore Earlier Version. Earlier versions come back with their pictures, files and cold archives, or aren't restored at all.
- **Plainer messages** instead of technical ones, for example when a library was saved by a newer YTNH, a file isn't complete, or the disk is full. A link to a program asks before opening it.
- **Move unfinished** works on the day you click, skips hidden weekends, never goes to a passed day, and names both days. One item's menu has Move to today, tomorrow, next Monday and Move to… too. A late Task whose Scheduled dates have passed leaves Late as a whole.
- **On hold is never late,** and it's “Late” everywhere (it was “Overdue” in places). Archiving finished Tasks keeps a Project's progress.
- **Dates typed in braces count** without picking from the list: `{send offer !friday}`. `{` around selected words makes them a Task, and `{1, 2}` stays text.
- **Deleting a line with a Task in it** keeps the Task in the Outline, says so, and offers to delete it too.
- **On a Mac, Option types characters in text fields** (⌥2 for €, for example). Everywhere else ⌥1–6 and ⌥⇧ with a letter are shortcuts as before. Jump to Date is ⌃⌘J on a Mac.
- **Shift+Enter inside a bullet, checklist, quote or heading** is still there after reopening the note.
- **Pasting:** lists from Word, text from Google Docs, ticked lists and bullets with two paragraphs arrive as they were.
- **A search result opens at the place found** and marks it for a moment. Find in a note treats accents and Turkish letters as Quick Open does.
- **`==` and `~~` with spaces beside them stay text,** and a letter typed with two keys (´ then e) is its own Undo step.
- **Keyboard:** Tab goes through the items of the Calendar and the bars in Projects. Shift+F10 opens the item menu in the Outline on a Mac.
- **Typing stays fast in a large library** on Windows and in Chrome and Edge, also after you opened the Board.
- **Narrow windows:** the right panel no longer covers the editor's buttons, and the Board's View and Display buttons keep their names.
- **Help and the Tour** match the app again, and Help lists all its pages.
- **Screen readers** are told about messages, and the Calendar's days have names. Week numbers and counts are darker.

## 11.22.0 — 2026-12-31

- **Fixed in the browser version: a library that could no longer be saved.** After Remove from this location on the first place of an item shown in several places, every save, Save As and backup failed (“Missing item”, “Unknown linked placement”), and Save As left an empty file. Such libraries now save again. The desktop app was not affected.
- **The browser version never leaves an empty library file behind:** it checks each file after writing it and says when saving failed. Export as JSON works even when saving doesn't, and a picture or file that is missing no longer stops the rest of the library from being saved.
- **Attachment folder:** pictures and attached files can be kept as ordinary files in a folder you choose, so the library file stays small. ☰ → Attachment Folder… sets the folder, moves the files out of the library (after a backup, checking each one), brings them back, and lists files that are missing or that no note uses. Once a library uses a folder, older versions of YTNH can’t open it.
- **The browser version shows the pictures in your notes,** and with an attachment folder (Chrome and Edge) you can add pictures and files there too.
- **Project tasks is now a full table,** as in the Boards app, and has a shortcut: ⌥6 / Alt+6. Sort, move, resize, add and hide its columns, your own fields too. Rows show the Tasks inside a Task, what it comes after (⧗) and before (→), and a ⚠ when the dates clash. Change status, dates, order and fields in the row, choose several Tasks at once, filter and save filters, search, and see a Task beside the list. It opens full screen. Group by Structure shows them nested as in the Outline.
- **Counts in the Outline:** a top-level item with Tasks below it shows how many are done (1/3) and how many are late, like a Project. An item with a checklist in its text shows the ticked lines under its title (☑ 1/3), at every level.
- **The Outline remembers what you fold,** also after you close YTNH.
- **Areas are saved in the library:** the tags you choose for Areas now come along to every computer, and Undo works on the choice. Areas stand above Meetings.
- **New top-level items go to the top of their group** in the Outline, also when another item is selected.
- **New shortcuts for views and tabs:** ⌥1–6 / Alt+1–6 switch between Outline, Editor, Calendar, Projects, Board and Project tasks (instead of ⌘ / Ctrl). ⌘⌥1–3 / Ctrl+Alt+1–3 open Properties, Headings and Files. Headings in the text are now ⌥⇧1–6 / Alt+Shift+1–6. Focus Mode keeps F11.
- **Right-click a group in the Outline** (Projects, Areas, Meetings, Other) to sort it, add an item to it, or fold it and the others.
- **One right-panel tab for the whole session:** Properties at first, then the one you last chose, in the editor and everywhere else.
- **A file’s name in the note and in the Files list are separate again,** also for linked files: Rename asks whether to change one or both, and editing a link’s text leaves the list alone.
- **Dividers:** pasting just above a divider no longer lands below it, and deleting the last line below one no longer removes it.
- **Files in the right panel** of the Calendar and Projects look like the editor’s Files again (they had lost their styling).
- **The wide Outline with columns is gone;** Project tasks does this now.
- **Shortcuts are shown** in more tooltips and in the right-click menus.
- **The space between paragraphs, lists and other blocks is the same everywhere** in the editor. An empty line adds exactly one line.
- **Repeating Tasks can repeat yearly** in the Board's panel too.
- **Fixed:** Show in Outline works when the item is in a folded group: Projects, Meetings, Areas, Recurring or Other.
- **A Project shows how it stands** when you open it. A line under the title says how many Tasks are done, how many are late and what is next. Below its text are its open Tasks by when (Late, This week, Later, No date, On hold) and the notes of the items inside it: click one to read it there, or Read all notes. Both lists fold and stay as you left them. Focus Mode and Source hide them.
- **A Project counts all its Tasks,** also those inside its Notes and Tasks, in the Outline, Projects and Properties. It used to count only the ones directly under it. Repeating Tasks don't count, since they never finish.
- **Inline Tasks show their status in the text:** each has the Outline's marker before it (Todo, Waiting for, On hold, Done or Cancelled). Click the marker to mark the Task done, and again to undo it; right-click for the other statuses. The wording is red, late or not, and grey once the Task is Done, On hold or Cancelled.
- **Files show their icon in the text,** the same as on the Files tab: a paperclip before an attached file and a chain link before a linked one, both in green, also in the right panel.
- **Delete a heading from its right-click menu:** Delete… asks whether to keep its items or delete them with it.
- **On hold and Cancelled fade out like Done:** the Task stays for two seconds with its new marker, then fades out of the Outline and Calendar, and the message at the bottom has Undo. This now also happens when you choose the status in the editor, the right panel or for several items.
- **Board from an open item** opens the board inside that item, also when it has no items yet. It used to open the level above.
- **Fixed:** a short note in the right panel no longer leaves an empty space under its text.
- **Fixed:** a new Task that you make repeating leaves the Outline when a filter hides repeating Tasks. A message says why; the editor stays open.

## 11.21.0 — 2026-12-27

- **Fixed: a library that wouldn't open again.** Restoring an item from Recently deleted while its parent was archived saved a library YTNH then refused to open. The item now moves up to the nearest active parent (or the top level), and libraries saved that way open again.
- **Fixed: one item's text saved into another.** Cancelling Archive… or Delete… for another item left it selected while the editor still showed the first one, and typing then replaced its title and notes. The editor now only saves to the item it shows.
- **Fixed: damaged text in notes.** Bold text with italics inside it, links whose text has code or characters such as `*`, and code with `$` now stay as written. “5 * 3 * 2” keeps its stars, web addresses end before a quotation mark or `>`, and lists written with `*` or `+` read as lists.
- **Fixed:** the order of Tasks can no longer go round in a circle; Created and Changed use the day where you are; “Keep both” after a conflict also copies due dates, recurrence, milestones, project months and the order between the copies.
- **Fixed: text lost in the editor.** Text typed on a divider line, or beside a table's cells, is now saved. Backspace and Delete no longer run a line into a table, code block or picture; a code block at the top of a note takes what you type; and Enter after a link or code leaves no stray marks behind.
- **Fixed in the editor:** Delete above a ticked line joins the two and keeps other ticks; a tick has its own Undo step; ⌘A / Ctrl+A in a table takes the cell first and the whole note the second time; typing after Shift+Enter stays on the new line; Tab stays in the text; and bold text turns plain at the first press.
- **Fixed for linked files:** links to files with brackets in their names, such as “Report (1).pdf”, open the right file, and removing a link on the Files tab changes nothing else in the note.
- **Fixed in the side panels:** the first click on another item counts after you type in a field; a tag you typed is saved when you leave the field; and dates such as 5/1/27 or 05.01.2027 are understood. One that isn't a date gets a red edge and a message.
- **Smaller fixes:** choosing the status an item already has adds no Undo step; Quick Open reads a date before tags (“Lunch today #food”) and leaves “Report for next week” as a title; the “Late” label in the dark theme and the names of the views are easier to read.
- **Todos are now called Tasks** everywhere in the app: New Task, the filters, the menus, the board, Help and the tour. The status of a Task that is still to do keeps the name Todo. Only the name changes; your libraries open as before.
- **Dates in plain words in Quick Open:** “Call Sam tomorrow”, “Pay rent Friday” or “Dentist 12 Jan” schedules the new item. A chip under the field says so before you press Enter, and its × keeps the words in the title. Typing the name of a view, such as Board, and Enter opens it.
- **Undo after marking done:** the message at the bottom says “Marked done · Undo” for a few seconds.
- **The library's name** is at the top of the Outline.
- **Tags always show** in the editor's Properties, as in the right panel.
- **Quieter empty places:** empty Scheduled and Due share one line; empty cells in the wide Outline stay blank until you point at the row; rows without cards on the Board fold like the columns, except this week and the next; the “Drag cards anywhere…” hint goes after your first move.
- **Fewer menu entries:** Import and Export are one submenu, and the Recurrence filters are under More in Filters.
- **+ New… under the Outline** makes a Task, Note, Heading, Project or Milestone at the end of the list. An empty library starts with New Task and New Note buttons and the right keys for them.
- **Today is always in the Calendar:** with weekends hidden, a Saturday still shows on a Saturday and a Sunday on a Sunday. When the hidden days hold something, the Calendar's top row says how many items, with Show beside it. The Calendar's title shows this month when it opens.
- **Calendar, Projects and Board have their names on the buttons** where there is room.
- **The Board opens at full size** from its top left and scrolls, instead of shrinking to fit; ⤢ still fits all of it. Columns without cards fold to a narrow strip: click one to open it, or drop a card on it. “(empty)” is now “Notes” or “No date”, column heads show how many cards they hold, and the weeks around now read This week and Next week.
- **Plan as is below the title** in Properties, in the editor and in the right panel: Task, Milestone or Project, with the week or months and a Project's progress.
- **One count for a Project everywhere:** its bar now counts Tasks done, like the Outline, and shows its milestones as diamonds at their weeks.
- **Dates of several items:** select items in the Outline and right-click for Dates: Move to today, tomorrow, next Monday or a day you choose; 1 day, 1 week or 1 month later, each from its own date; Set due date… and Unschedule all dates. The date a row shows is the one that moves. Repeating and finished Tasks are left alone. One Undo step.
- **Move the Tasks that come after:** when a Task is moved so late that Tasks after it would start too early, YTNH asks whether to move them too, with their old and new dates. The Calendar shows the new days dashed. New days skip weekends, and Tasks with only a due date start unticked. Nothing moves without an answer, Cancel also takes your own move back, and one Undo takes everything back.
- **The list stays open beside an item:** in the wide Outline, opening an item (double-click or Shift+Enter) shows it at the right with its status, dates and order under the title. ↑ and ↓ in the list go through the items; Esc or Close gives the list the whole window again.
- **Show in note** in the right-click menu of a Task that is written inside a note (also Alt+I).
- **Before and after:** clicking ⧗, ⚠ or →1 in the Outline, or an item in the Order column, opens the list of those Tasks even when there is only one. Finished Tasks before an item are no longer listed there, and the Order column no longer says “Ready to start”. Pointing at an item under Order in the side panel shows its full title.
- **Calmer columns:** a plain Task's Status cell is empty until you point at it, and the date under a title is hidden when the Scheduled or Due column already shows it.
- **Tasks written inside a note show a small badge on their circle** in the Outline, instead of a dot in a column of its own at the far left. The column is gone, so every row starts 14 px further left. Click the badge, or press Alt+I, to show the Task in its note.
- **The panes at the right match the Outline:** the editor's side panel, the Daily Planner and the board's side panel have the Outline's shade and no line between them and the middle pane.
- **Targets are now called Projects** everywhere in the app: the view, Plan as, the filters, the lists of `<` and `>`, the board and Help. Only the name changes; your libraries open as before, and `t{…}` still makes one inside a sentence.
- **One width for every panel at the right:** the Daily Planner opens at the same width as the right panel, in the editor, Calendar, Projects and Board. Resizing one resizes all; double-click the edge of the right panel for the standard width.
- **Projects in the Outline read as headings:** no marker, a larger bold title with how many of its Tasks are done on the right (for example 1/3), and the months under the title, before the tags. Mark a Project done from its right-click menu or in the editor; a finished one turns grey and says Done. With the When column shown, the months are there instead.
- **Renaming a linked file on the Files tab asks first**, since it changes the link's text in the note, as renaming an attached file or picture already did.
- **Dates in Quick Open:** after choosing a date with ! or @, the first Enter sets it and the next Enter creates the Task. The date list used to open again and take every Enter.
- **Browser version:** `node scripts/build-web.cjs` builds `ytnh-web.html`, the whole app in one file to open from disk in a browser, for computers where you can't install apps. It loads nothing from the internet.
  - **Library files in Edge and Chrome:** Open File… opens a `.ytnh` library saved by the desktop app, and New Library… → Save as File… creates one. Edits autosave in the browser; Save writes them to the file, and so do leaving the page and a quiet minute once you've allowed it. A file changed elsewhere stops the save and offers Keep Both or Save As…, as in the desktop app. Cold archives, pictures and attachments in the file are kept.
  - **Libraries kept in the browser:** New Library… → Keep in Browser. Restore Earlier Version (a copy every ten minutes, up to 40), item History, Rename and Delete work there. Import JSON… brings in a library exported with Export as JSON….
  - **Other browsers** open a library file as a copy in the browser, and Save As… downloads one. Back Up Library… downloads a complete `.ytnh` copy everywhere.
  - **Opening files:** attached files and pictures the browser can show (PDF, pictures, text, audio, video) open in a new tab. In Edge and Chrome other files go to one folder you choose once, one copy per file, and their path is copied so Win+R opens them; a copy you edited there can update the attached file in the library. Other browsers download them. A link to a file on the computer copies its path, so Win+R opens the original. Library copies, Save As and Back Up Library keep the attached files and pictures.
  - **Keys:** Alt+N and Alt+T create a new Note or Task, because the browser keeps Ctrl+N and Ctrl+T. Help has a page on the browser version, and Edge and Chrome list installed fonts.
- **The right panel shows the selected item, in every view.** It has the same three tabs in the editor, Calendar, Projects and Board: Properties, Headings (was Contents) and Files. Outside the editor it starts with the title and an Open link, and Properties ends with the first lines of the item's text (tick its checkboxes there, or click the text to open it).
- **The Daily Planner has its own button**, a clock to the left of the panel button, in every view and in the editor. The planner and the panel take turns in the same place.
- **Order in the right panel:** **Before this** and **After this** (were “Waits for” and “Then”) list the Tasks over the full width, each with + Add; with nothing set there is one + Order link. The menus say What comes before this… and What comes after this….
- **History and links** replaces the Details tab: a folded section at the bottom of Properties with when the item was created and changed, its History, and the items that link to it. The ID and its copy buttons are gone; Copy link is in the item's right-click menu.
- **Board: Display** beside the view's name holds Layout, Cards, Text and Arrows, which were tabs of the board's panel. The board's properties and arrow types moved to **Settings → Board**, which opens from any view.

## 11.20.0 — 2026-12-20

- **Calendar, Apple style:** day numbers sit in the top right corner of each day, and today's number has a filled circle in the theme's accent colour (instead of a Today badge and a tinted day). In a week with a milestone, the week number lines up with the milestone line.
- **Due Todos in their day:** the Calendar's Due strip is gone. A due Todo sits at the top of its day with a flag on the right, coloured as in the Outline (grey, amber the day before and on the day, red when overdue); a Todo scheduled and due the same day shows once. Each day lists due Todos first, then scheduled items, then repeating ones. Drag a due Todo to another day to move its due date. Settings → Calendar now has one checkbox, Show due Todos in their days.
- **Outline details under the title:** a Todo's date (with the planned dot), its Milestone week or Target, the before/after signs (⧗ waits for, →1 then) and its tags now share one small line under the title, left-aligned with it, instead of sitting at the right edge and after the title. Titles get the full width. In the columns view (⤢), that line leaves out what a shown column already says (When: date, week and Target; Order: the signs; Tags: tags), so rows stay one line.
- **Less boxy:** the month view drops the lines between days and keeps a faint line between weeks, starting after the week numbers, which are lighter. The selected day has a soft fill instead of a frame. The Outline is set apart by a slightly darker background instead of a line; the resize line shows when you hover it.

## 11.19.0 — 2026-12-20

- **Quick Open** moves to Ctrl/Cmd+K (Ctrl/Cmd+P no longer opens it). In the editor, Ctrl/Cmd+K with text selected, or with the caret in a link, still adds or edits a link.
- **Quick Open, redesigned:** a larger search bar with sections. Before you type it lists the selected item, recent items, the views and common actions; typing shows items, Create Note or Todo, then matching views and commands. A footer lists the keys.
- **Quick Open keys:** Enter and Shift+Enter open the item in the editor; Ctrl/Cmd+Alt+Left shows it in the Outline and Ctrl/Cmd+Alt+Right in the Calendar; Ctrl/Cmd+Enter marks a Todo done, or back to its earlier status, and Quick Open stays open. Tab or Right lists the item's actions (its right-click menu, with Status and Dates as lists); Esc, or Left or Backspace in an empty field, goes back.
- **Inline Todos:** hovering one shows its due date.
- **Order and parent while you type**, everywhere a Todo is made or its title edited (the Outline, the editor, Quick Open, inline Todos, the Daily Planner's Create dialog and new board cards): `<` picks what it comes after (it waits for that), `>` what it comes before, and `^` its parent, each from a list at the cursor, like `@` and `!`. The `<` and `>` lists show Todos, Milestones and Targets (never Notes) and offer Create Todo, Create Milestone and Create Target when nothing matches. In Quick Open a `>` as the very first character still lists commands.
- **Inline Todos are typed between braces:** `{call the supplier}`, `w{phone call}` and so on (they were `<…>`); the closing `}` or Enter makes them. `^` chooses the parent inside them (it was `[`).
- **Marks you type but don't pick from the list** act when you finish the item: `}` or Enter for an inline Todo, Enter or leaving the field for an Outline or editor title, the Create button in Quick Open and the Daily Planner, and saving a board card. `^`, `<` and `>` take the item with exactly that name (any case). If there is none, they make one: a Note for `^` (the list's first Create row), a Todo for `<` and `>`. Near matches are never taken, so a Todo written inside another Todo is not linked to it by accident. The preview shows what will be made before you finish.
- **Enter in a mark's list takes the item and lets you go on typing** (Tab does the same); Enter on a Create row finishes the item, as before. The list starts with items whose title, or a word in it, starts with what you typed (`^proj` → Project X), then the Create rows, then looser matches, so `<1` inside “Parent1” offers to create “1”. The space before the mark is kept, and a title edit with marks is one Undo step.
- **A Todo planned only for a Saturday or Sunday stays in the Outline** when weekends are hidden: that setting now only leaves weekends out of the Calendar.
- **Board:** Ctrl/⌘+↑ goes up to the board outside with the card you came from selected, on the board and in the Outline.
- **The Calendar opens with last week as the first row** in any window height (it used to stop short when the rows were low), and again when you come back from the Board or Targets.
- The old `[` mark in `code` (as in “Type `[` to pick”) is converted to `^` too.
- **Waiting clears at once:** when a Todo before another is done, the one after it loses its ⧗ and its dashed status box straight away, wherever you tick it.
- **See the new Todo before it is made:** a line under the title (or under an inline Todo, or a new board card) shows it as it will be: its status, its title without the marks, and what the marks do (under Delivery · after Install valves · before Hand over · Tue 12 Jan · #site). A mark that won't act is shown in red.
- **`[[` points to an existing Todo** (it was `!<`), the same link as for any item. A link to a Todo shows its status box; click the box to mark it done.
- **Right-click a Todo** (also an inline Todo): Comes after… and Comes before… now offer to create the Todo, Milestone or Target when it doesn't exist yet. They no longer show on Notes.
- **Old marks are converted** the first time a library is opened: examples in `code` (as in the Tour's notes) are rewritten to `{…}`, `^` and `[[`. `>>`, `[` and `!<` no longer do anything.

## 11.18.0 — 2026-12-20

- **Calmer Outline rows:** each row shows one date instead of up to three icons. It is the When date: a passed Due date (red ⚑), else the next Scheduled date (red once every Scheduled date has passed), else the Due date (⚑, amber today and tomorrow), else the next planned session. A dot after the date means a planned session is coming; click the dot for the Daily Planner, or the date for the Calendar. Hover the date to see every Planned, Scheduled and Due date, the order and the note a Todo is written in.
- **Order shows as a small sign after the title** instead of chips: ⧗ while a Todo waits, →2 when two Todos wait for it. A click jumps to the item, or opens a list when there are several. The Order column keeps its chips.
- **Red ⚠ when a Todo is held up:** what it waits for is still open and late (its Due date or its last Scheduled date has passed), or the dates clash as before. Before, two overdue Todos due the same day showed no warning.
- **A heading's board shows its own section** (Top › Project › Delivery), instead of the whole project or the top level. An empty heading opens its own empty board.
- **Fixed:** the Tour built its sections with the items beside their headings, not inside them, so a heading's board and folding didn't match. New Tours are built correctly, and existing libraries are repaired when opened: an item right after a heading, at the heading's level, moves into it.
- **Calmer screen:** fewer controls show until you need them.
  - Properties: Status, Scheduled and Due always show. Tags, Repeat and Plan as are under "+ Add property" until they have a value, and Backlinks show only when there are some.
  - Toolbar icons stay faint until you point at the toolbar. Search, an active filter and the current view always show.
  - The Calendar opens with last week as the first row, with lighter lines and day numbers.
  - "Show weekends" is no longer shown as a filter chip; it stays in the Filters menu.
  - Rows slide to their new place when they move, and the drop line eases in while you drag. With Reduce motion on, nothing moves.

## 11.17.0 — 2026-12-19

- **Dates shown as** on the board lists just Day, Date, Week, Month, Quarter and Year; each example (e.g. W48 2026) shows when you hover the option or the field.
- **The board's side panel looks like the editor's Properties.** Card: Scheduled and Due are the editor's date fields (type DD/MM/YYYY or pick from the calendar; scheduled dates show as chips, and clicking one shows that day in the Calendar), tags sit inside one field, Order and Board fields have the editor's bold heading, and "Open in editor" and "Open its board" are links. Board: labels above full-width fields, short ones two to a line, on/off options as checkboxes, "Reset colours" in words. Arrows: each type on one line with Show · Fade · Hide, and "Arrow types…" as a link.
- Fixed: in the board's Card tab, "▸ N inside" did nothing once that board was already shown (the item stays selected after opening its board). The button is now left out there.
- **The board's side panel is arranged like the editor's:** it runs from the top of the pane, its tabs Board · Card · Arrows on the same line as the top row, in the editor's plain style (no shading, no ✕: the side panel button closes it). Layout · Cards · Text in the Board tab are plain sub-tabs too. The board's own search and filter buttons are gone: YTNH's search and filters (now including Show inactive) apply to it. The selected view in the Calendar · Targets · Board control stands out more.
- **The board follows YTNH's search and filters**, as the Calendar does: the type, status, recurrence, Show inactive and Ready to start filters leave cards off the board, and a search or a zoomed branch dims the cards that don't match. Hidden cards stay in your library, links included, while you edit the board.
- **Fewer buttons in the top row:** Calendar, Targets and Board are one segmented control (the view you are in is raised), and the Editor button is gone: open an item, or press Mod+2. The editor's row starts with a link back to the view you came from (‹ Board, ‹ Calendar…), as Esc does.
- **Fixed:** with Limit editor width on and the side panel closed, the editor's top-row icons sat over the text column instead of at the right edge like the other views'.
- **Group by When** in the Outline: Overdue, Today, This week, Later, No date, Done this week, Done earlier and Cancelled, as in the Boards app's Tasks. A **When column** shows one date per row (a passed Due date, else the next Scheduled date, the Due date, the Milestone week or the Target month; done Todos the day they were done). **Alt+Shift+E** folds or unfolds everything in the Outline (also on the right-click menu of its empty part). Parents' progress says how many are late, and the Ready to start chip says how many waiting Todos it hides.
- **The Board view is now the Boards app's own board**, working on your library: everything it does works here, and what you change on it changes your items (one Undo step each, YTNH's Undo). New on the board: dots on all four edges of a card to draw arrows, and dragging an arrow onto an empty spot makes a new card there; Delete deletes the selected cards' items (to Recently deleted); several cards selected at once (Shift- or ⌘/Ctrl-click, or a frame) and moved together; ← → ↑ ↓ to go from card to card and Alt + arrows to move cards to the next box; F2 to rename in place; arrow types (Relates to and others are only drawn on the board, Before is "comes before"), text on arrows you can drag aside; colours, card sizes, zoom and more in the board's side panel. Enter or a double-click opens a card in the editor, and YTNH's own shortcuts (new item, Quick Open, search) work on the board.
- **The board YTNH drew before is gone**, with its hidden switch back to it. Board fields, their dialogs, Focus Mode and the board's Card tab stay.
- **The board's side panel has YTNH's tabs**: Board (layout, cards, text), Card (YTNH's own card editor, with Undo) and Arrows (arrow types in this view, or the selected arrows). Selecting a card shows Card, an arrow Arrows, and the tab you pick is remembered. Changing a board setting no longer drops all but one of several selected cards, and Esc closes Board settings.
- **Everything the board keeps is saved in your library**: a card shown on more than one board, a card's own "show on card" choices, hidden cards, text sizes, arrow types, Relates to arrows and their text, property colours (a colour you remove stays removed), date grouping and default values. A Todo now remembers the day it was done (forgotten when it's opened again).
- **The editor's side panel stays as you left it:** closed stays closed when you open the editor again (from Calendar, for another item, or after a restart); open stays open.
- **Outline with columns:** pinned items are left out while the Outline shows columns (they repeated rows with squeezed cells above the headings). A **+** at the end of the headings, or a right-click on them, shows, hides or adds columns, as the ▦ button does.
- **Tooltips wait a little longer** (0.8 s instead of 0.35 s) before they show; long order chips end in "…".
- **Order chips:** what a Todo comes after now shows as "← Install valves" (dashed while it still waits, ⚠ when its dates clash), next to "→ Pressure test" for what comes next, in the Outline and in its Order column. Every item it comes after counts, not only the first one: with several the chip says "← 2 before" or "→ 3 next", and a click opens a small list to jump to one (↑ ↓ and Enter work too). Hovering a chip or a list entry shows the full title.
- **Long titles in the editor** show in full: the title no longer stops after about two lines.
- **Board cards stay in their row:** a card with Sched, Due and tag lines no longer runs into the row below; the board makes every row tall enough for its cards. **Double-clicking a box** now makes the new card where you double-clicked, not at the box's left edge.
- **Board arrows** end on a card's edge even when the card is taller than usual (a long title, Sched and Due lines); before, some ended in the middle of the card.
- **The Outline with columns:** the new ⤢ button in the Outline's header makes the Outline fill the window (⤡, Esc or Ctrl/⌘+2–5 bring the right pane back), and each row shows columns after its title: Status, Scheduled, Due, Order and Tags to start with. The ▦ button chooses them, including Parent, Created, Changed and your board fields. Dragging the Outline wider than about 700 px shows the columns that fit, without the button. A click on a heading sorts within each parent (again turns the order round, a third time goes back to your own order); only the display changes. Parent rows show their progress (1/4 done) and the span of their children's dates, a number field its sum. A click on a Status, date or list cell edits it in place; Tab moves from a row into its cells, ← → ↑ ↓ move between cells, Enter edits, typing picks a status ("wa" → Waiting for), Delete clears a date. Drag the line before a column to resize it (double-click the line to reset it).
- **Move through the Outline from the right pane:** ⌥⌘↑ / ⌥⌘↓ (Ctrl+Alt+Up/Down on Windows) selects the Outline item above or below while you're in the editor, Calendar, Targets or Board, and focus stays where it is. The editor opens that item with the cursor in its text; on the board a card of the open board is selected, another item opens its own board.
- **Side panel tabs are words, in the top row:** the editor's side panel shows Properties · Contents · Files · Details (Outline is now Contents, since the left pane is the Outline), and the board's shows Board · Card, both in the Boards app's style with a line under the open tab, level with the main icons. The board's panel now sits beside the board instead of over it, runs to the top of the window, slides in like the editor's, and can be resized by dragging its left edge (double-click resets; the width is remembered).
- **Same top row in the editor as in Calendar, Targets and Board:** the editor's row has the active-view line on the left, then Find, Formatting and Focus Mode, a divider, the view buttons and the side panel button, each at the same spot as in the other views. The view buttons are now **Editor · Calendar · Targets · Board** everywhere (Ctrl/⌘+2 to 5); the shaded one is the open view. The board's Focus Mode button moved from the bar above the board to the top row, where the editor has its own, with the editor's icon and look (no ring). The Formatting menu opens under its button.
- **Board tab in the board's side panel:** the panel beside the board has two tabs, Board and Card, styled like the Boards app's panel. The view, Columns, Rows and Show (arrows and fields on cards) moved there from the bar above the board, which now keeps only the path and Focus Mode. Board has a Layout part (Columns, Rows, ⇅ swap, arrows) and a Cards part (fields as chips, Board fields…). Selecting another card switches to the Card tab; opening the panel keeps the tab it had.
- **Links and embeds have a right-click menu:** Open, Show in Outline, Show in Calendar (dated items), Edit link text…, Use the item's title, Rename the item…, Link to another item…, Show as embed / Show as link, Edit source… (embeds), Mark done / not done (Todos), Copy link, and Remove link (keep the text, or delete). Broken links offer Choose the item… and Remove. A link's own text is saved as `[[…|text]]`, kept by Markdown import (`[[Note|text]]` and `[text](Note.md)`).
- **Outline marker for Todos written inside a note:** a dot in its own narrow column at the left edge, between the active-item line and the chevrons, at the same spot on every row. Settings has one switch for it (on or off); the other marker styles are gone.
- **Marking a Todo done in the Outline** by clicking its marker no longer selects it, opens it in the editor or shows it in the calendar; the selection stays where it was.
- **Board view:** the Board button, with the Boards app's icon, sits next to Calendar and Targets. It shows the items inside the selected item as cards, laid out by two fields (Status × Scheduled week to start; also Due, Tags or Note/Todo, by week or month). An item with nothing inside shows the board it is on. Click a card to select it, double-click to open it, right-click for its menu; "▸ n inside" opens a card's own board and the path at the top goes back up. Drag a card to another box to change its status, its Scheduled or Due date (by whole weeks or months, keeping the day) or its tag; each move is one Undo step, and a move that can't be made (a Note into a status, a repeating Todo to another week, a tag written in the text) says why. Double-click a box to add a card there. Ctrl/Cmd+Enter or Space marks the selected card's Todo done, Enter opens it. Date rows always reach the current week or month and one past the last card, so there is room to drop. Board fields: add your own fields (one or several from a list, text, number, date, checkbox) under Show → Fields…; every board can lay its cards out by them, show them on cards, and drag cards between their values. An item's values are in the editor's Properties and in its menu (Board fields…). Each board keeps its own saved views (View → New view…, Rename, Delete) with its columns, rows and the fields its cards show. Fields, values and views are kept in the library, and every change is one Undo step. Arrows: drag the round handle on a card's right onto another card to say it comes before that one; click an arrow and press Delete to remove it, or right-click it to reverse it. An item's arrows are listed in the editor's Properties, and Show → Arrows hides them. Stretch a card by its edge: over weeks or months its Todo gets a Scheduled date in each (same weekday), and Scheduled dates in back-to-back weeks show as one stretched card; a date field gets a range; over tag columns it gets each tag. A card dropped inside its own box stays where it was dropped (onto another card, the two swap). ☰ → Import → Import Board File… brings in a board from the Boards app (.board.json) once, as a new Note: cards become Notes and Todos (cards inside cards become items inside items), with their status, Scheduled and Due dates, tags, notes, Milestone and Target; its own fields become board fields (one with the same name and type is reused), arrows become "comes before" links and the views YTNH can show become the board's views. One Undo step takes it back. Ctrl/⌘+5 (View → Board) shows the Board; Quick Open has Show Board, Import Board File…, Board: Fields…, Item: Open as Board and Item: Board Fields…; Help has a Board section.
- **Task order:** a Todo can wait for other Todos: right-click → Comes after… (Ctrl/⌘+Alt+A) or Comes before…, the + buttons under Order in the editor's Properties, or an arrow on the Board, which is the same link. In the Outline a waiting Todo has a dashed marker and "⧗ after …"; when everything it waits for is done it shows Ready to start; "→ …" shows what comes next (click a chip to go there), and a red ⚠ marks a Todo scheduled or due before what it waits for ends. Filters → Ready to start hides the Todos that still wait. Nothing is blocked and no dates move: marking a waiting Todo done only warns. Remove order ▸ in the menu or ✕ in Properties takes a link away; a loop is refused.
- **Card panel beside the board:** on the board the sidebar button (or Ctrl/⌘+\\) opens a panel with the selected card's title, status, scheduled and due dates, tags, board fields and order, instead of the Daily Planner. It follows the card you select; every change can be undone. Open in editor takes you to the full editor.
- **Board arrows:** write text on an arrow (double-click it, or right-click → Add text…); select an arrow and drag the dot at either end onto another card to move that end (its text goes along). Text on arrows imported from the Boards app is kept.
- **Board cards:** clicking a card's Todo marker marks it done at once: the card is struck through and moves to Done (before, the board often missed it). Cards no longer have a coloured bar on the left, and the Focus Mode button is the same round button as the editor's.
- **Board days:** Scheduled · day and Due · day (and · day for your own date fields) as columns or rows, headed "Thu 17 Dec". Every day from the first card to one past the last is there to drop on (weekends only when shown, or when a card is on one); Todos on back-to-back days are one stretched card, and dragging moves a date by whole days.
- **Board levels:** Ctrl/⌘+↓ opens the board inside the selected card, Ctrl/⌘+↑ goes up to the board outside with the card you came from selected, as in the Boards app.
- **Board Focus Mode:** F11 (Ctrl+⌘+F on a Mac) or the button at the end of the board's bar hides the Outline so the board fills the window; Esc or the same key brings it back, and going to another pane ends it.
- **Board in the desktop app:** cards, headings and boxes no longer pile up in the top left corner.
- **Outline:** a marker on a Todo that is written inside a note (its style is in Settings: Dot, Pilcrow, Quote mark, Text lines or Off); click it, or press Alt+I on the selected Todo, to see it in the note, flashed. Pressing again goes to the next note it is written in.

## 11.16.0 — 2026-12-10

- **Links in the editor:** right-click a link to a file, an attached file or a picture for the Files pane's commands: Show in Files pane, Open, Rename…, Remove from Files list and Delete… / Remove link…. Web links get Open link, Copy link address and Edit link….
- **Show in Finder / Show in File Explorer:** on a file link, an attached file, a picture or a Files card, shows the file in its folder.
- **Renaming files:** the new name is kept as typed, so the extension can be left off (the file keeps its type). Renaming asks whether the note shows the new name too, and the default is only the Files list.
- **Shortcuts:** Alt+1 to 4 (⌥1 to 4) open the side panel's Properties, document outline, Files and Details; Mod+N and Mod+T create a Note or Todo at the same level, also in the Outline (N and T alone no longer do); Mod+Alt+N and Mod+Alt+T create a child; Mod+Enter marks the open Todo done or not done in the editor, and the selected Todo in the Outline; Mod+Right shows the item in the Calendar and Mod+Left in the Outline, from the Outline, the editor or a calendar item (add Alt while typing); zooming into a branch and back out moves to Mod+Shift+Right and Mod+Shift+Left; Mod+Alt+Shift+H adds a heading above the selected item (plain H no longer does), and Mod+Alt+Shift+N or T puts the selected items under a new parent Note or Todo (Esc cancels). Pressing a letter the Outline doesn't use no longer beeps.
- **Paste a list into the Outline:** with a row selected, Mod+V makes one item per line below it. Indented lines become children, bullets and numbers are dropped, `[ ]` and `[x]` lines become Todos and `# ` lines headings.
- **New items go to the top** of the Outline, or of their parent, instead of the bottom.
- **Slash menu:** Clear formatting.
- **Headings hold their items:** the items below a heading now belong to it, still drawn level with it. They move, fold and promote with the heading, show it in their path and search results, and a heading can be chosen with `>>` and Move to…. A heading's tags aren't passed down. Deleting a heading asks whether to keep its items; Convert to Note leaves them in place. Existing libraries are converted once when opened.
- **Headings:** right-click a heading to sort only its items; Quick Open and Show in Outline open a folded heading to show an item under it.
- **Quick Open:** with the Calendar first, Create Todo is offered first; `@`, `#` and `>>` open the date, tag and parent pickers while creating.

## 11.15.0 — 2026-12-09

- **Sort children:** right-click a parent to sort its items once by title, due date, scheduled date, date created, last changed or status; right-click an empty part of the Outline to sort the top level. Headings stay in place, and Undo restores the old order.
- **Quick Open:** creating a Note or Todo reads `>>parent`, `@date`, `!due date` and `#tags` like a title typed in the Outline, and the Create row shows what will happen.
- **Files pane:** right-click a card to show it in the note, open it, rename it (choosing whether the note shows the new name), take it off the list, or delete it from the note. Links to files on your computer are never changed on disk.
- **Attach file:** works when the cursor is below the last line; the file goes on a new line. Pictures inserted the same way are fixed too.
- **Formatting menu:** Insert image and Attach file sit side by side with the link buttons.
- **Fixes:** a link inside a table shows the link menu; opening or closing a branch with its arrow no longer scrolls to the selected item.

## 11.14.0 — 2026-12-07

- **Help:** a list of sections on the left and one page at a time on the right, with search that narrows the list and highlights matches. Up and Down move between sections, and Help reopens where you left it.
- **Undoing Done:** clicking a done Todo's marker again (or Space, or the Done button) brings back Waiting for, On hold or Cancelled if it had that status before, also for an occurrence of a repeating Todo.
- **Selecting several items:** ⌘-click (Ctrl+click on Windows) anywhere on an Outline row adds or removes it from the selection, and the row you Shift-click keeps the selection background.
- **Item menu:** the status icons are centered and show their names when you point at them.
- **Updates:** newer versions of the windows, sha2, tauri-plugin-dialog and zip libraries.

## 11.13.0 — 2026-12-07

- **Right-click menus:** a Todo's menu starts with a row of status buttons, and the rest is grouped: Open, **Show in**, **New**, **Dates**, then Pin, Move to… and Copy link, with Archive… and Delete… last. In the Outline, **New** adds a Note, Todo or heading below the row, a child, or a Todo planned as a Milestone or Target. **Dates** sets the due date, schedules on a day or removes dates.
- **New items from the Calendar:** right-click an empty part of a day for a new Todo or Note on that day or a Todo due that day, the Due strip for a Todo due that day, or a week number for a new Milestone in that week.
- **Several items at once:** with several Outline rows selected, Shift and the arrow keys move, indent and outdent them together, and right-clicking one shows a menu for all of them.
- **Slash menu anywhere:** type `/` after a space anywhere in a line. A heading, list, checklist or quote changes the whole paragraph; Space or Escape keeps the `/`. **Date** opens the date picker and types the chosen day.
- **Long dash:** typing `--` gives `—` in titles, fields and notes; a third hyphen gives `---`.
- **Outline fixes:** scrolling while a completed Todo fades out no longer jumps back; Up and Down skip the items under a folded heading; dropping an item onto a collapsed item keeps it collapsed.

## 11.12.0 — 2026-12-06

- **Due dates:** a Todo can have a due date, separate from the days it's scheduled. Set it under **Due** in Properties, or type `!friday` in a title or inside an inline Todo's brackets. A flag at the right of the Outline row turns amber the day before and red once it's overdue; hover it for the date and click it to see the item on the Calendar. **Group by → Due date** lists Todos by due date.
- **Due strip:** each Calendar week shows its due Todos in a strip under the days, up to 3 a day. Click one to highlight the days it's scheduled (Escape clears it). Drag a Todo into a day's Due box, or hold Ctrl/Cmd+Shift while dropping it on a day, to set its due date; drag a Todo onto a week number to make it a Milestone in that week. Settings → Calendar shows the strip in weeks with due items, always or never.
- **Calendar:** a day shows up to 5 items and then ···; the + and − beside the week number show or hide everything in that week. Searching or zooming into a branch dims Calendar items that don't match instead of hiding them; Filters still hide.
- **Date picker:** every date field opens the same small calendar, with a month and year overview (click the month name), a Today button and keys for days, months and years.
- **Lists at the cursor:** `[` inside an inline Todo, `!<` and `>>` in a title open a small list at the cursor, like `[[`, and typing after `!<` searches every Todo. These lists, the search field and other search boxes are no longer autocorrected by the system.
- **Search:** Down moves from the search field into the results, and moving through them keeps the search, however it was opened.
- **Files pane:** files are shown as cards with a date and fields you add for the whole library; Attach file copies any file into the library, and the side panel can be resized.
- **Formatting toolbar:** the small toolbar over selected text uses the same icons as the Formatting menu, adds highlight, and hides while the menu is open.

## 11.11.0 — 2026-11-28

- **Files tab:** the paperclip tab in the side panel lists an item's pictures and the files on your computer it links to, with the date each was added. Notes, From and any column you add are yours to fill in; click a file to show it in the note, double-click to open it. Alt+F opens the tab.
- **☰ menu:** Backups and Recovery, Import and Export are now submenus, as in the macOS File menu. Restore Cold Archive moved into the Archive window.
- **Image captions:** Enter in a caption, or with an image selected, continues right below the image, and Add/Edit caption shows the cursor in the caption.
- **Editor fixes:** pasting several lines into a code block keeps the text after it out of the code; Backspace below a divider removes the divider instead of hiding the line; a divider under text is saved as `***` so other Markdown apps don't read the text as a heading; `a < b and c > d` stays text instead of becoming a Todo; spaces at the edge of bold or italic stay outside the markers; code blocks keep indentation on Enter and can be left with ↓ or → at the end of a note; pasting a list into an empty note starts on the first line; choosing an existing Todo with `!<` and Enter no longer adds a blank line.
- **Long notes:** typing is about twice as fast in notes with thousands of paragraphs.

## 11.10.0 — 2026-11-28

- **Plan as:** a dropdown (None, Milestone, Target) replaces the separate checkboxes; an item is never both. Notes under a finished parent leave the Outline with it, and Target titles are semi-bold.
- **Writing:** strikethrough, highlight, links and web addresses turn into formatting as you type, and characters that aren't formatting stay exactly as typed. New shortcuts for strikethrough, highlight and headings; brackets close themselves and wrap selected text; a typed header row starts a table; "1)" lists; pasting a web address over words links them.
- **Folding:** headings fold the text under them with a chevron or Ctrl/Cmd+., remembered for each item on this computer.
- **Calendar:** can also list unscheduled Notes on the day they were created or modified. Middle-click or Delete removes a date from an item.
- **Privacy:** a library's working copy on this computer is removed once everything is saved and the library is closed. Automatic backups can be kept next to the library file or turned off, and a library can be forgotten on this computer. Recover Unsaved Copy can discard a copy.
- **Backups:** Back Up Library saves a separate .ytnh copy; Export as JSON is its own command. Restore Earlier Version and Recover Unsaved Copy have clearer names.
- **Fixes:** pasting puts text where you clicked, copying keeps formatting in Word and Outlook, an embed at the end of a note keeps a line after it, tags typed in the text count as the item's own tags, and several keyboard and focus fixes.
- A new app icon; completed Todos show a check in a blue circle. README screenshots.

## 11.9.2 — 2026-11-26

- The Calendar's day header matches the Targets month header and says "Week" instead of "Wk".
- Target months read and are typed as MM/YYYY (11/2026), under a plain "Target" checkbox.
- A milestone's week reads and is typed as "W48 2026", labelled "Week", without the explanatory note.
- Switching from Targets to Calendar no longer jumps: the current week is centred before it is shown.

## 11.9.1 — 2026-11-26

- The editor toolbar shows Find before Formatting (11.9.0 changed only the underlying order).
- Side panels and the Daily Planner slide in a little more slowly (280 ms instead of 200 ms).

## 11.9.0 — 2026-11-26

- Outline search shows its magnifier inside the field and a × to clear it, and no longer covers the ☰ menu.
- Find and replace is a compact floating panel at the top right of the editor: Tab jumps to Replace, Enter replaces and moves on, Ctrl/Cmd+Enter replaces all. The Match case and Whole word buttons are gone; the Find button now comes before Formatting.
- Smooth, short transitions for views, Focus Mode, panels, dialogs and menus; switching items and days stays instant. Settings → General → Animations (and the system's Reduce motion) turns them off. Items revealed in the Outline flash briefly.
- Calendar toolbar: click the month title to jump to a date; Today, Calendar and Targets are icons; day boxes show the month only where it changes. A click selects a day; a double-click or Enter shows only that day in the Outline, and the filter then follows the selected day. Tab moves into a day's items.
- Details shows Target, Milestone, Heading and Repeating Todo as types, drops the item move buttons and old codes, and has one ID row with Copy ID, Copy link and Copy embed. Archive… and Delete… are in every right-click item menu.
- Dates read unambiguously: targets "Nov 2026 – Feb 2027", milestones "W49 2026", "Sep" instead of "Sept"; the day filter chip shows just the date.
- Calendar items stay on one line; the Targets view has clearer tooltips and a "This year" button; the Archive dialog lists come first; an empty library invites the first item; Settings fits its content.
- The same item can no longer be planned twice at the same time in the Daily Planner; a message says when it already is.

## 11.8.1 — 2026-11-25

- Icons: Notes are as tall as Todo circles; Targets and Milestones are slightly smaller; Waiting for shows clock hands, not only amber; repeat arrows match the Scheduled and Planned indicators; Formatting is "Aa", the document outline tab is a stepped list and Daily Planner meetings show people. Each icon has one drawing everywhere.
- Focus Mode hides the active-pane bar and dims the title's icon.
- 15-minute Daily Planner blocks centre their title and icon.

## 11.8.0 — 2026-11-24

- One click model everywhere: a click on an item's title in the Calendar, Targets, milestones or Daily Planner selects it and shows it in the Outline; a double-click opens it. Only the marker changes a Todo's status, and middle-clicking any marker cancels it (one occurrence for a repeating Todo).
- One right-click menu for items everywhere: Open, Show in Outline, Calendar or Daily Planner, statuses, Remove this date, Move to…, Pin to top and Copy link.
- The Calendar shows up to 5 items per day with a +N button for the rest, and its items can be reached with the keyboard.
- Back and Forward step through the items you opened (up to 50), not every selection.
- Quick Open opens with Ctrl/Cmd+P, shows each item's parent path, shows an item in the Outline with Shift+Enter, creates a Note or Todo when nothing matches, and lists Item: commands for the selected item.
- Links open with Ctrl/Cmd+click or a double-click; links and backlinks also show the item in the Outline and work with Back.
- Type `>>` in a title to choose the item's parent (`[[` is only for links now).
- Ctrl/Cmd +/−/0 change the saved Interface and Editor sizes instead of an unsaved window zoom.
- Archive and Recently deleted search tolerates typos, and restoring shows the item in the Outline.
- Windows: a portable version (zip, no installation) that keeps its data in a YTNH-data folder next to YTNH.exe. Quick Open's Focus Mode and Find and Replace commands now work on Windows.
- Focus Mode dims the editor's toolbar icons, and the side panel can be opened there with its button or Ctrl/Cmd+Backslash.
- Clicking the item whose editor is open moves the focus to the Outline.
- Consistent wording, capitalisation and date format throughout.

## 11.7.0 — 2026-11-23

- Keep Both: when another computer saved the library while this one had unsaved changes, the items it changed are copied into a "Conflicting changes from another computer" branch and then everything is saved, so nothing is lost.
- Delete item everywhere moves linked items to Recently deleted; restoring puts their links back where those places still exist.
- Images and archives that only thinned-out backups needed are cleaned up.
- The Windows build is installed and started automatically in CI before release.

## 11.6.0 — 2026-11-23

- Quick Open runs commands and changes settings: type `>` to list them.
- Recently deleted: deleted branches stay in the Archive dialog for 30 days and can be restored under their parent.
- Details → History… shows an item's earlier versions from this computer's automatic backups and restores one as an undoable change.
- Archive completed… archives every finished branch in one step, with a preview and a single Undo; archived items are listed under their parent.
- Dates in words in English and Turkish, with or without Turkish letters (yarın/yarin, haftaya cuma, 3 gün sonra).
- Search treats ı, İ and I alike and ignores accents, so "isik" finds "Işık"; tags sort in Turkish alphabetical order.
- Much faster large libraries: marking done, renaming and opening items update just the affected row (20,000 items: mark done 2.6 s → 0.8 s), and archiving 1,000 branches drops from 38 s to 1 s.
- Item codes are hidden; links and search by code keep working.
- Old automatic backups are thinned out (hourly for a day, then daily, weekly and monthly) instead of piling up.
- Headings open in the editor like other items; nested tags form a collapsible tree in Group by Tag; Ctrl/Cmd+Right zooms into a branch.
- Accessibility: Calendar items are no longer separate Tab stops, checklist checkboxes are named after their line, and small controls have 24 px targets.
- Calendar titles break between words; "library" wording and the app's own dialogs everywhere.
- Reimport picks up the newest Outlook export in the remembered folder; the Windows installer embeds the WebView2 bootstrapper.
- Security updates for bundled SQLite and other dependencies.

## 11.5.0 — 2026-11-22

- Renamed to YTNH, with "library" wording throughout and a standard About window.
- Flat application menu with keyboard shortcuts shown; Settings open with Cmd+, (macOS) or Ctrl+, (Windows) and apply instantly.
- New shortcuts: Cmd/Ctrl+1–4 for panes, Cmd/Ctrl+N and Cmd/Ctrl+T for new items, Cmd/Ctrl+O to open, Cmd/Ctrl+Shift+S to Save As, Cmd/Ctrl+Shift+D for the Daily Planner, F11 for Focus Mode, Delete in the Outline. Alt/Option shortcuts no longer block typing AltGr or Option characters.
- One system-wide Quick Open shortcut (Ctrl+Shift+Space) that can be turned off, replacing Ctrl+Alt+T/N/K.
- Editor: clearer heading sizes, paragraph spacing, real code blocks, joined quotes, smaller checkboxes with a tick, tags as removable chips.
- Calendar and Targets fit their pane, a stronger "today", month title, year labels, and readable Daily Planner blocks with a red now-line.
- Two panes at every window size; centred Focus Mode; faster Outline redraws in large libraries.
- Outlook imports skip and report meetings in unknown time zones instead of failing.
- Accessibility: the Outline is a single Tab stop announced as a tree; dialogs are announced as dialogs.
- Rewritten Help with search and grouped shortcuts.
- The YTNH Tour: a practice library with hands-on exercises, offered on the welcome screen and under ☰ → Open the Tour….
- Import Markdown Folder…: a folder of Markdown files becomes Notes named after the files, with subfolders as parent Notes, front matter tags and dates, copied images and working links between the files.
- Headings inside projects, Things-style completion with a short undo window, and quieter Outline arrows with deeper indentation.
- Outline icons for scheduled, recurring and planned items, with date tooltips; the clock steps through planned sessions and never moves a pinned Planner date.
- Search results are ranked the same way everywhere (Outline search, Quick Open, link and parent pickers): titles before text, whole words before partial ones, active before finished; typo matching handles swapped letters and half-typed words; finished items stay findable in pickers, dimmed.
- Slash menu ("/" at the start of a line), [[ suggestions at the caret, and a formatting toolbar for selected text.
- Native macOS menu bar with every command; Windows keeps the ☰ menu.
- Settings in four tabs (General, Appearance, Editor, Calendar).
- Long pinned items wrap instead of adding a sideways scrollbar.
- Alt+Shift+C (⌥⇧C) clears all filters, like the Clear all button; the selected Calendar day has a thin outline.
- One status colour palette everywhere: graphite open, accent Done, amber Waiting for, violet On hold, grey Cancelled, teal meetings; red only for overdue dates. Accent-coloured list markers.
- Numbered lists keep the number you start them with; the Tour explains inline Todos and shows Mac and Windows shortcuts.
- Consistent toolbars with SVG icons, softer pane separators, a growing search field and an optional "Scroll past end".

## Earlier releases

## Historical validation and release notes

The entries below describe their original release state, not current certification.
For current repeatable checks and their limits, see [tests/README.md](tests/README.md).

### Validation of the first desktop build

- Native Rust tests cover exact JSON writes, conflict rejection, invalid writes, and file grants.
- The shared standalone app passes the existing recovery and editor suites.
- Desktop bridge tests run in Chromium and WebKit with a simulated native command transport.
- The macOS application and DMG compile and package successfully with ad-hoc signing.
- The macOS app process launches. Native UI inspection was unavailable in this session,
  so actual native dialogs and desktop-file launching still need a manual smoke test.
- Windows compilation and runtime verification require the first GitHub Actions run.

Before using your working database in the desktop app, open a disposable copy and verify:
Open, edit, Save, reopen, Backup, a local document link, and cancelling an unsaved close.

### Version 10.2.0

About in the application menu shows the application version, separately from JSON schema 10. Recent files remembers up to ten previously opened or saved JSON locations; file contents are read from disk when opened, and switching still checks unsaved changes.

macOS focus history uses Command+[ and Command+]. Windows retains Alt+Left/Right. In the rich editor, Ctrl/Command+K adds or edits a URL/file link with a Show as label, and Ctrl/Command+Shift+Enter toggles selected checklist entries. Type `[] ` to start a checklist. Tab/Shift+Tab nests/un-nests list and checklist selections; the existing platform paragraph movement shortcuts also work on selections.

CI uses the [Tauri-recommended Rust cache](https://v2.tauri.app/distribute/pipelines/github/), with explicit workspace mapping and a versioned packaging-tool key. The pinned Tauri CLI is reused when its version matches; Cargo lockfile/toolchain/platform inputs continue to invalidate dependency caches. There is no frontend package manager or dependency installation to cache: the frontend is bundled from repository HTML, JavaScript and CSS. Windows NSIS per-user installer artifacts remain unchanged.

### Version 10.3.0

While the desktop app is running, Ctrl+Alt+T and Ctrl+Alt+N bring it forward and start a new root Todo or Note in the current database. Open or create a database first. Capture does not automatically save. Existing dialogs must be finished before capturing.

Desktop zoom: Ctrl+Plus/Minus on Windows, Command+Plus/Minus on macOS, and Ctrl/Command+0 to reset. Zoom ranges from 50% to 250%. Windows scrollbars fade after scrolling; pane borders remain outside the scrolling content.

Editor list shortcuts: Ctrl/Command+Shift+7 = numbered list, +8 = bullet list, +9 = checklist. Physical number keys are used so shifted keyboard symbols do not break them.

### Compact formatting palette

Formatting uses four icon columns with independent active indicators and a compact Clear formatting footer. All icons are embedded SVGs and work offline. Mixed text selections show a format as active only when all selected text has it.

macOS global capture: Control+Option+T (Todo) and Control+Option+N (Note), while the app is running.

Windows uninstall: the existing per-user NSIS installer creates `uninstall.exe` in the installed app folder and registers it in Windows Installed apps. Run that file or use Windows Settings to uninstall. The uninstaller is generated during installation; it is not a separate portable download.

### Version 10.3.2

Formatting uses aligned icon rows without visible group headings; hover or keyboard focus shows tooltips. Source mode fits within the document viewport and scrolls internally. Native capture queues window actions after the OS hotkey callback returns. Registration conflicts are shown on startup and in About; unsuccessful registrations retry when the app regains focus. Windows native shortcut delivery still needs confirmation on Windows.

### Version 10.3.3

Settings in the application menu provides theme, an offline system-font selection, separate interface/editor sizes, a preview, and restore defaults. Preferences are saved locally on the device, outside the notes JSON; Cancel and Escape discard unapplied changes. Existing file theme is respected until a device preference is saved. Source and code blocks retain their monospace fonts.

### Version 10.4.0

Todos can now have an optional Milestone property with one ISO Target Week. Enable it in the editor; milestones appear in a wrapping strip above that week's Calendar days. Click to highlight descendants (nearest Milestone ancestor), click again or press Escape to clear, double-click to edit, or drag to another week. Hover for title, code, week and status. Target bars show Done/Total milestone counts, using the nearest Target ancestor and excluding archives. Milestones do not create scheduled dates or automatically complete any item.

Alt/Option+Shift+D toggles Show done in HTML and desktop versions. After clicking a calendar day to filter the Outline, Left/Right steps one calendar day while preserving other filters; Escape clears the day filter. Text-field navigation and modified arrow shortcuts remain unchanged.

The optional `milestone: {targetWeek: "2027-W04"}` field is a backward-compatible extension to schema 10; absent/null metadata means an ordinary Todo. Validation rejects nonexistent ISO weeks and metadata on Notes. Existing JSON needs no rewrite or migration. Archive payloads, conflict detection and undo snapshots preserve the field. No build or packaging changes.

### Version 10.4.1

Outline rebuilds preserve scroll position when switching or creating items with the editor open, while offscreen active rows remain reachable. Removed item disclosure arrows and their spacer; Left/Right still collapses/expands branches. Milestones show `w45/26`; Targets show `11/26-02/27`.

Type → Targets includes descendant milestones and their ancestor path. Group by → Target preserves hierarchy within the nearest Target, places nested Targets in separate groups, and places No Target last. Existing visibility/search filters still apply. Alt/Option+Shift+R toggles recurring-item visibility using the existing Recurrence filter (also clears legacy hide-recurring state when showing them).

### Version 10.4.2

Outline titles retain their three-line limit and now use the full space after the code. Tags, milestone weeks (`W45/26`), Target ranges (`Nov 26 – Feb 27`) and recurrence indicators wrap underneath in smaller muted text; rows without metadata remain compact. Target grouping renders the actual Target row as its heading, with the existing count and a separate collapse button. The heading uses the original UUID and shared selection, editing, drag and context handlers. No data-model, storage, calendar, or grouping-membership changes.

### Version 10.4.3

Target, Milestone and recurrence icons sit beside Outline titles, including Target group headings. Dates and tags remain below; Target icons no longer precede item codes.

### Version 10.4.4

Pane resizing saves the exact displayed split percentage, avoiding a width shift after saving or reopening JSON. Clicking the splitter without dragging leaves the saved split unchanged.

### Version 10.5.0

Ctrl+Shift+Right (Command+Shift+Right on macOS) zooms into the focused Outline branch; Left with the same modifiers returns to the previous scope. The branch root is left-aligned, and Calendar/Targets visibility is scoped to the same UUID subtree. Zoom is temporary and is not stored in JSON. Filters remain active; grouping is temporarily replaced by hierarchy and returns on zoom-out. A scope bar provides a mouse-accessible Zoom out button. Creating a Note/Todo while the zoom root is focused creates it inside that branch.

Promoting an item places it immediately after its former parent (or its former root for the existing root-promotion action), preserving surrounding sibling order instead of appending at the end.

### Version 10.5.1

Rich-editor paste keeps the caret visible, including formatted content. Checklist caret positions are constrained to the text side of the checkbox. Branch zoom uses a smaller, unfilled scope indicator. Day-filter ancestor context is faded. Completing an Outline item now removes it immediately when Done is hidden and focuses the next visible item; context parents remain where needed. Plain calendar day clicks filter that day; Ctrl-click (Command-click on macOS) schedules the selection. Drag/drop semantics are unchanged.

### Version 10.5.2

Typing `[[` or `![[` in rich-editor text opens the existing item-link or embed picker; choosing an item replaces the trigger. Per-item editor caret/selection, Source mode and scroll position are retained through focus history and saving. Existing history shortcuts remain unchanged. Week inputs use native dark-mode styling. Editor properties are content-sized, scroll only when needed, and adapt to the right-pane width; the writing area takes the remaining space. Add scheduled date stays beside its Add button. Repeat remains available for Todos; dependent recurrence controls are hidden only when recurrence is off, with stored recurrence and occurrence data unchanged by visibility.

### Version 10.5.3

The editable title shares the editor header with the code, formatting, Source and Details controls. Status, scheduled date and explicit tags share a compact row, wrapping tags below on narrow panes. Picking a date registers it immediately; keyboard date entry waits for Enter. The Add button is removed. Scheduled-date chips appear below the date input, retaining removal and date-jump behavior.

### 10.5.4
Global capture selects the Outline title while opening the editor. Existing-item editor shortcuts and double-click focus the body. Alt/Option+Shift+N toggles Notes visibility. Settings include device-local spellcheck enablement and language preference (dictionary support depends on the browser/system).

### 10.6.0
Titles in the Outline and editor support `@` date scheduling: today, tomorrow/tom, weekdays, next weekday, DD/MM/YYYY, ISO dates, and day/month names. Enter or click confirms a suggestion; Escape dismisses it. Confirmed expressions are removed from the title and added to ordinary explicit scheduled dates, with duplicate prevention and undo/redo. Dates use local calendar time and the app's existing 2026–2150 calendar range.

### 10.6.2
Editor headers omit the redundant type label. A bare @ opens a date dialog after one second. Titles support [[ to choose a parent; reference pickers support arrow navigation and restore the editing caret on Escape. Internal rich-text paste preserves block formatting, list nesting and checklist state.

### 10.6.3
A bare @ immediately shows a compact caret-adjacent calendar with today selected. Arrow keys navigate days and weeks; Enter or clicking schedules the date. Typing an expression switches to suggestions. The delayed modal date picker has been removed.

### 10.7.0 — Basic editor tables
Insert tables from the formatting palette's 6×6 picker. Right-click a cell for row/column insertion or deletion, header toggling and table deletion. Tab/Shift+Tab moves between cells; Tab at the end adds a row. Enter moves down a column (adding a row at the end); Shift+Enter inserts a cell line break.
Tables use pipe Markdown, inline formatting, `<br>` for cell line breaks and character entities for literal Markdown punctuation. Standard pipe tables always have headers; the optional `<!-- table:no-header -->` comment preserves a disabled header in YuTaNoHe without changing JSON storage. Other Markdown viewers may still style that first row as a header. No new dependencies.

### 10.7.2
The title and body share a permanent, subtle themed writing-area border below the toolbar; properties remain outside. Scheduled-date grouping now has a dedicated Milestones section immediately before Targets. Milestones are excluded from Unscheduled and still appear under any explicit scheduled dates.

The Outline now uses a compact two-row header with Group by alongside Filters. Clear all is visible only with active filters and leaves grouping unchanged. Selected rows use background highlighting only; the current week highlights only its week-number cell.

### 10.8.0
Adds Sepia Paper, Midnight Blue and Amber Night alongside existing Light and Dark. Theme selection in Settings applies and persists immediately on the device, without changing JSON documents. Restores the borderless writing surface and retains the editable header title, Source menu, tables and all other editor features.

### 10.8.1
Custom-theme pane focus frames remain visible over headers and scrolling content. Past calendar days use subdued surfaces, and only the current week number receives a highlight. The Settings title stays visible while scrolling in every theme.

### 10.9.0 — Editor sidebar
The editor follows the supplied mockup: editable code/title header aligned with the borderless writing area, and a 240px right sidebar. Icon tabs show document headings, existing Properties controls, or the complete existing Details information/actions. Headings support H1–H6, navigation, current-section indication and branch collapse. Sidebar visibility and active tab are device-local preferences; narrow editor panes use an overlay. The header also has a Focus Mode toggle that hides the Outline and restores the previous pane split when exited. The separate Details button and bottom properties area are replaced by these sidebar tabs; Alt+D still opens Details. Existing JSON, recurrence, tables, Source, saving and history mechanisms are reused.

### 10.9.1 — Sidebar refinements

Properties is the initial sidebar tab, followed by Outline and Details. Ctrl+Alt+1/2 opens Properties/Outline; Ctrl+Alt+0 toggles the sidebar (Cmd+Option on macOS). Writing width remains stable when hiding the sidebar or entering Focus Mode. Heading indentation and Note property stacking are corrected; redundant child/done buttons are removed from the interface.

### 10.10.0 — Inline Todos

Rich Text supports `<wording>`, `d<wording>`, `w<wording>`, `h<wording>` and `c<wording>` for UUID-linked Todos with independent inline wording. Use the existing @ picker before closing the expression, or `[` to choose another parent. `!<` selects an existing Todo contextually, with an explicit global-search action. Modifier-click opens the Todo; its context menu offers status changes and unlinking. Occurrence-specific backlinks return to the exact phrase. Private clipboard data preserves links within the app while external clipboard text stays readable.

Each occurrence is stored in document Markdown as a sanitized `<span data-inline-todo="UUID" data-occurrence="UUID">wording</span>`; Todo data and JSON schema remain unchanged. Status and parent indicators are derived from the real item. Existing files remain compatible.

### 10.10.1 — Outline and linking workflow fixes

Shift+Arrow hierarchy moves update only the Outline. The editor fills the available workspace; the device-local Limit editor width setting optionally centers a maximum 900px document column. Alt/Option+Shift+T filters the Outline to today's entries and centers its calendar week without filtering Calendar entries. Global inline-Todo search starts with all Todos and a fresh query. The [[ / ![[ selectors can create a root Note or Todo; title [[ can create a new root parent and move the current item beneath it. Creation plus linking/reparenting is one undo operation.

### 10.10.2 — Desktop Quick Open

Ctrl+Alt+K (Windows), Cmd+Option+K (macOS) restores the existing desktop window and opens the shared item picker in navigation-only mode. Existing capture shortcuts are retained. Registration failures are nonfatal and reported through the existing shortcut status notification; successful registrations are not repeated, and shortcuts are released on exit. Registration is Rust-owned using the official Tauri v2 global-shortcut plugin, so no frontend global-shortcut command permissions are required or exposed.

### 10.10.3 — Native title-bar theme

The desktop bridge calls Tauri Window.setTheme using the existing appearance preference: Light/Sepia → light; Dark/Midnight/Amber → dark. It synchronizes at startup and immediately on theme changes, with ordered native calls. Native decorations and app palettes are unchanged. macOS follows Tauri's supported application-wide theme behavior. Browser use makes no native calls.

### 10.11.0 — Autosave and recovery

Autosave is enabled by default: 2 seconds idle, 15 seconds during continuous changes, and on item/Focus Mode navigation. Manual Save uses the same serialized queue. The existing local save-status indicator opens saving/recovery options, including disabling autosave, exporting unsaved content, explicitly reloading and browser recovery snapshots. A conflict stops writes until reload; permission errors require an explicit manual action. Desktop close attempts a flush before the existing discard confirmation.

Desktop writes retain SHA-256 checks and atomic temporary-file replacement. Every five minutes at most, a validated pre-save snapshot is kept in `<database>.json.backups`, with up to ten timestamped copies. Browser snapshots are stored separately in IndexedDB (up to ten across databases) and downloadable from recovery options; clearing browser storage removes them. No browser permission prompts or downloads are initiated by autosave. “Saved” confirms a local JSON write only, not OneDrive synchronization. OS/OneDrive writers cannot be locked across devices: fingerprints are checked immediately before replacement, but no local app can provide distributed locking for OneDrive.

### 10.11.3 — Compact menu and local font choices

Quick Open shows item codes and titles. The application menu uses compact, borderless actions and section dividers, without headings or Undo/Redo buttons. Keyboard undo/redo remains available.

Settings offers Bear Sans, Avenir and Avenir Next only when a named local font is available. Fonts are neither downloaded nor bundled. Existing font choices, theme preferences and database content are preserved. Validation: `tests/menu-fonts.cjs`, `tests/quick-open.cjs`, `tests/settings.cjs` and `tests/workflow-regressions.cjs`.

### 10.11.4 — Workspace refinements

The interface now uses one continuous workspace background without outer pane frames. Writing-area and editor-sidebar borders remain. The straight Outline selection accent appears only while the Outline has focus; its selection shading stays visible elsewhere. Header actions use borderless, softly shaded active states. Details uses compact, unboxed label/value rows. Calendar dates are muted, Today uses accented `4 Nov - Today` text, and selected days, current-week numbers and milestone labels have no background fill.

### 10.11.5 — Workspace refinements and narrow sidebar

The interface uses theme-accent checkboxes, quieter Properties fields, plain editor codes and Backlinks, slightly larger calendar dates and Outline metadata, and sentence-case Filters headings with fewer dividers. Target bars retain their status/duration fills without surrounding outlines; selection uses one accent stripe.

In narrow editor panes, returning to the document dismisses the sidebar drawer without changing the saved wide-pane visibility preference. Its button and existing shortcuts reopen it. Writing width, caret, undo and document data are preserved.

Validation: `tests/workspace-polish.cjs` passes in Chromium and WebKit across all five themes. Native Cargo check passes.

### 10.11.6 — Compact layout and smaller fonts

Interface and editor font sizes now support 8 px through their existing maximums. The interface removes inactive header fills and redundant Outline/calendar/editor dividers, aligns the Outline controls across the available header width, and uses the sidebar selection fill for selected items. Outer margins and pane gaps are reduced by 60%; writing-area padding and sidebar width behavior remain unchanged. Calendar items follow the interface font size on both platforms. Calendar grid directions share the same 1 px weight and muted color.

Validation: settings persistence at 8 px, five-theme density checks in Chromium and WebKit and the existing interface regression suite.

### 10.11.7 — Consistent item code sizes

Outline codes, Outline titles and Calendar codes now follow the same interface font-size preference on all platforms. Calendar items have no background fill, including selected items; the selected accent and existing code colors remain.

### 10.11.8 — Editor focus return

Alt/Option+2 returns to an already-open item without rebuilding its document. Paragraph normalization preserves selection endpoints when wrapping browser-created root text, preventing subsequent letters from becoming separate paragraphs. Existing Source selection and pane navigation are retained. Regression checks cover repeated shortcut round trips, empty text, checklists, tables and the root-text caret failure in Chromium and WebKit.

### 10.11.9 — Compact Outline toolbar

The interface uses one row with the existing application menu and Search, Filters and Group by icons. Search expands leftward; `/` focuses it outside text fields, and Escape clears/closes it. Filter chips and Clear all occupy a row only while filters are active. The original Filters panel and grouping select retain their handlers and semantics. Alt/Option+Shift+F toggles Filters; Alt/Option+Shift+G toggles grouping, with arrows to navigate, Enter to confirm and Escape to cancel. Toolbar labels/tooltips expose filter counts and the current group. Reduced-motion preferences disable Search animation.

Validation: toolbar checks in Chromium and WebKit cover all five themes, narrow panes, stationary controls, filtering/grouping, editor shortcuts, tooltips and reduced motion. No local desktop packaging; GitHub builds the desktop apps.

### 10.11.10 — Visible movement, inactive filtering and readability

Outline Shift+Arrow commands and the existing movement actions use visible siblings and hierarchy. Vertical moves exchange visible ordering slots, skipping hidden siblings. Indent/outdent reuse hierarchy validation and reference maintenance while retaining hidden siblings' parent/order values. Invalid boundary/grouped moves are no-ops. New items allocate the next available integer order after the current maximum so files with preserved ordering gaps remain valid.

Show inactive replaces Show done using the same control and shortcut: unchecked hides Done, Cancelled and On hold, while Todo, Waiting for and Notes remain eligible. Active descendants of hidden inactive ancestors remain accessible without changing parent relationships. Explicit status filters still apply after this independent visibility gate.

Group by renders theme-aware choices from the existing select options and commits through the same handler. Light/Sepia primary text is near-black; metadata and Note/Todo code colors are darker, without changing backgrounds. Completed items retain readable opacity. Tests cover visible movement, hidden records, hierarchy validation, undo/redo and JSON reopening, inactive statuses across grouping modes, all-theme menu behavior and light-theme text/code contrast.

### 10.11.11 — Permanent interface

The Outline toolbar, calendar grid and responsive editor sidebar are now the standard interface. Settings offers the five color themes. On upgrade the app discards the retired layout preference and keeps the user’s other appearance settings. Quick Open shows the code and title of every result.

### 10.11.12 — Calendar titles and pane navigation

Calendar entries show their code and title on one line, with the full title on hover. Targets spanning several years keep their lane across year boundaries. The Outline, Calendar, Targets and editor controls share a top alignment, and the editor sidebar uses a single vertical divider.

Ctrl+Shift+F (Cmd+Shift+F on macOS) focuses Outline Search throughout the app. Activating the right pane clears and collapses Search while keeping focus there. Calendar arrow keys step the selected day filter backward or forward and skip hidden weekends.

### 10.11.13 — Keyboard navigation and search

Escape returns from an editor search to its saved caret. Outline Search lists matches across the active database and restores the filtered Outline when cancelled. Escape during initial Outline creation cancels the draft. Up/Down in Calendar step one week and Left/Right step one visible day. Day filters appear in the chip row. Code text is 2 px smaller, with Dusty Rose and Muted Teal codes in Amber Night. Dark palettes use themed dropdowns. GitHub Actions publishes desktop installers only.

The current editor, flat Pinned shortcuts, text sizing, installed-font picker and navigation changes are documented in [Editor usability verification](docs/development/EDITOR-USABILITY-VERIFICATION.md), including test coverage and native-input limitations.
