'use strict';
// The tutorial: a practice board that teaches the app by doing. Each lesson is a card; select it to read
// its steps in the side panel, try them, then drag the card to Done. Chapters are rows; the Playground
// column holds cards to practise on. Opened with ≡ → Help → Getting started → Open the tutorial (in its own tab and storage).
const BoardTutorial = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const K = key => '⌘' + key + ' / Ctrl+' + key; // shortcuts are written for Mac and Windows
  // #190: lessons updated for the changes up to #189 (Markdown notes, hiding, templates, files…).

  const CHAPTERS = ['1 Cards', '2 Moving', '3 Stretching', '4 Layout', '5 Colour', '6 Search & filter', '7 Views',
    '8 Properties', '9 Arrows', '10 Calculate', '11 Files', '12 Todos & cards inside'];

  // [chapter index, title, minutes, steps]
  const LESSONS = [
    [0, 'Start here: select me', 1, `# Welcome!
This board teaches the app by doing.
- Each card is a lesson. Select it (one click) and its steps appear in the side panel's **Notes** tab.
- The side panel has two tabs. The first is named after what is selected: **Board** when nothing is, with a strip for Layout, Cards, Text and Arrows (Calculate is under Arrows), **Card** or **Cards**, **Arrow** or **Arrows** (several are edited together). **Notes** shows the selected card's notes, or the board's own notes when no card is selected. Esc clears the selection and goes back to Board.
- The view's name is in the top bar, after the board's name: click it to switch, save or undo views. Search (the magnifier) and Filter (the funnel) are at the top right, next to the side panel button; zoom is at the bottom right.
- **⚙ Board settings** (at the bottom of the Board tab, or ≡ → Settings…, ${K(',')}) holds what the whole file shares: its properties and arrow types. Settings also has the templates and the theme.
- **Help** (≡ → Help, or press ?) has these lessons to read, and every shortcut.
- Rows are the chapters, from top to bottom. The Playground column has cards to practise on.
- When you have tried a lesson, drag its card to the Done column.
Your own boards are not touched: the tutorial is a board of its own. ≡ → Help → Getting started → Start the tutorial over gives you a fresh copy of this one.`],
    [0, 'Rename me', 1, `- Double-click me (or select me and press Enter): the side panel shows the card with my title ready to edit. Type and press Enter.
- To rename me right here on the card instead, press F2 (or right-click → Rename). Enter keeps it, Esc cancels.
- **Shift+Enter** starts a new line in a title, in both places.`],
    [0, 'Add a card', 1, `- Double-click an empty spot in any box: a new card appears there, ready for its title.
- Or press ${K('I')}.
A new card takes the values of its box (here: its chapter and column).`],
    [0, 'Duplicate, delete, undo', 2, `1. Select a card and press ${K('D')} to duplicate it.
2. Press Delete (or Backspace) to delete the copy.
3. Press ${K('Z')} to undo, ${K('Shift+Z')} to redo. The ↶ ↷ buttons do the same.
Right-click a card for the same commands.`],
    [0, 'Hide a card', 1, `Right-click a card → **Hide**: it disappears from this view as if it were deleted. Totals and calculations leave it out, and the status line says how many cards are hidden.
To bring it back, right-click an empty spot in a box → **Show hidden cards ›** (one at a time) or **Show all hidden cards**.
Hiding belongs to the view: the view's menu → Undo changes shows them again too.`],
    [0, 'Edit values in the side panel', 2, `With a card selected, the side panel (its first tab is then named Card) shows its title and a strip: **Values**, **Contents** (what is inside it, links, picture), **Arrows** and **Look**.
- Values with a list (like Level) are dropdowns; "New value…" adds one to the list.
- Dates have a calendar: click the calendar icon or press Alt+↓. Arrows move a day or a week, Page Up/Down a month, Enter picks.
- In a date field, type the digits: the slashes come by themselves; Tab and Shift+Tab move between day, month and year.
- Select several cards (Shift-click or drag a frame around them) to change them all at once.`],
    [0, 'Paste a list', 1, `Copy a few lines of text (a list from an email or a note), click an empty spot in a box and paste (${K('V')}).
Each line becomes a card in that box; bullets and numbers are left out. ${K('Z')} removes them again.
Cells copied from a spreadsheet work too: one card per row. When the first row holds property names (Title, Level…), each column fills that property.`],
    [0, 'Notes, links and pictures', 2, `Select "Click my picture" in the Playground.
- Its notes show web addresses as links: click one to open it, click anywhere else in the notes to edit them.
- **Hover** its picture to see it larger, or its notes icon (the little page in the corner) to read its notes. Click the picture to see it full size; a click or Esc closes it.
- Add a picture by dropping an image file onto a card, or by pasting one while a card is selected.
- Double-click the notes shown on a card to edit them straight away in the Notes tab.
- With no card selected, the Notes tab holds **notes for the board itself**.`],
    [0, 'Format notes', 2, `## Notes can be formatted
These notes show it. Click them (Notes tab) to see how they are written, and use the buttons above the text box:
- **bold**, *italic*, ~~struck~~
- # heading, ## smaller heading
- lists with - or 1., and --- for a line
---
[[Click my picture]] is a link to another card: type [[ and pick one. Clicking it selects that card.
[ ] Tick this box, here or right on the card
**Ctrl+Enter** keeps the notes, as clicking outside does.`],
    [1, 'Drag a card to another box', 1, `Drag a card into another box and it takes that box's values.
Try it: drag this card to the Done column. Its Progress becomes "Done".`],
    [1, 'Place cards inside a box', 1, `In this view cards are placed by hand ("Manual" under Layout → In boxes).
Drag "Move me around" in the Playground to another spot in its box. Dotted cells show where it will land.`],
    [1, 'Make room at the edge of a box', 1, `Drag a card to the top, bottom, left or right edge of a box and hold it there for half a second: the edge lights up and a dashed cell shows where the card goes.
Let go and the box gets a new line (top, bottom) or column (left, right) of cells for it. It works between other boxes too: the whole row or column gets the room.`],
    [1, 'Swap two cards', 1, `Drop a card onto another card in the same box and they swap places.
Try it with the two Playground cards in this row.`],
    [1, 'Move with the keyboard', 2, `- The arrow keys select the next card to the left, right, above or below.
- Alt + an arrow key moves the selected cards to the next box in that direction (their values change, as with dragging).
Try it with "Move me around".`],
    [1, 'Tidy a box', 1, `Right-click an empty spot in a box → Tidy this box packs its cards again.
Layout → Tidy does it for the whole board.`],
    [2, 'Stretch a card', 2, `Cards can span several columns or rows: their value becomes a range.
1. Hover over "Stretch me" in the Playground.
2. Drag the small bar on its bottom edge down into the next chapter's row.
In the side panel its Chapter now shows a range ("from – to"). The ↔ button there switches between a single value and a range.`],
    [2, 'A card that spans two rows', 1, `"I span two chapters" covers rows 3 and 4. Drag its edges to make it shorter or longer, or drag the whole card to move it.
To move it to another spot inside the boxes it covers, drag it sideways within its column (or, for a card stretched across columns, up or down within its row); a stretched card already there swaps places with it.
When a stretched card cannot get the space it needs, it is shown once with a dashed frame around the boxes it covers.`],
    [2, 'Tags make linked copies', 2, `A tags property can put a card in several places at once.
1. Open Layout and set Rows to "Tools".
2. Cards with tags that are not next to each other appear more than once, marked ⧉ 1/2, 2/2. They are the same card: edit one and all change.
3. Set Rows back to "Chapter".`],
    [3, 'Columns and rows', 2, `Layout → Columns and Rows choose the properties that make the grid. Try Columns: Level.
The ⇅ button (or ${K('\\')}) swaps columns and rows.
The view's menu in the top bar → Undo changes puts this view back afterwards.`],
    [3, 'Group dates', 2, `Set Columns to "Due". Layout → Group then shows "Due by week"; try month.
Grouped dates make a timeline: every week (month…) from the first to the last date, even empty ones.`],
    [3, 'Headers', 2, `- Right-click a column or row header to turn its text.
- Drag the edge of a header to make it wider or taller.
- Layout → Headers shows or hides the names and values of columns and rows.`],
    [3, 'Hide a column or row', 1, `Right-click a column or row header → **Hide this column** (row). A small badge with a number on the header line marks where it was: click it to show it again.
The header's right-click menu also has **Show ›** (one at a time) and **Show all columns** (rows).`],
    [3, 'Freeze headers', 1, `Layout → **Freeze**: Columns and/or Rows keep the headers in view while you scroll, as in Excel. Handy on large boards and timelines.`],
    [3, 'Hide empty columns and rows', 1, `Layout → Hide empty: Columns and Rows hide the ones without cards. Useful on timelines with empty weeks. Click again to show them.`],
    [3, 'Count cards and set limits', 2, `Layout → Totals: "Number of cards" counts the cards in every column, row and box.
Right-click a column header → Set a card limit…: the header then shows "cards/limit", in red when there are too many.`],
    [3, 'Sort inside boxes', 1, `Layout → In boxes: pick "Sort by Minutes" to order the cards in every box; "Manual" lets you place them yourself again.`],
    [4, 'Colour by a property', 1, `With nothing selected (Board in the side panel), click "Cards" in the strip at the top of the panel.
Colour: Progress, then back to Level. Each value gets its own colour.`],
    [4, 'Choose colours', 1, `Under Colour, click a colour square next to a value and pick another colour. ↺ goes back to the defaults.`],
    [4, 'Show values on cards', 1, `Cards → Show picks what cards show: the Title chip, a chip per property, **Names** (the property names next to the values; without them the values are centred) and **Notes** (the notes at the bottom of the card).
- Turn Due on, then off again. Long values wrap, and hovering a card lists all its values.
- **Dates shown as** shows a date as a date, week, month, quarter or year.
- A card that shows only its notes gives them the whole card.`],
    [4, 'Compact cards', 1, `Cards → Size: "Compact" shows titles only, so large boards fit on screen; "Complete title" makes cards tall enough for the longest title; "Full" shows everything, notes too. Switch back to Normal.`],
    [4, "One card's own look", 1, `A single card can look different from the board: select it, then in the side panel click **Look** in the strip.
- **Size**: only that card changes height.
- **Colour**: colour it by another property, or not at all.
- Show: its own choice of title, values, names, notes and date formats.
"Use board settings" there forgets the card's own choices. Several selected cards change together.`],
    [4, 'Text sizes', 1, `Text (in the Board tab's strip): pick the size of the property names, the values in the headers, the card titles, the values on cards, the notes, the totals and the text on arrows. Cards and headers grow to fit. Below them, set the thickness, type and colour of the lines between rows and columns.`],
    [5, 'Search', 1, `Click the magnifier at the top right (or press ${K('F')}): it opens into a search field. Matching cards are outlined.
Enter or ↓ jumps to the next match, Shift+Enter or ↑ to the previous one. Try searching for "kiwi". Esc clears it and closes the field.`],
    [5, 'Filter', 2, `Filter hides cards that do not match. Click the funnel at the top right.
1. Click "+ Add condition": Level is Basics → Add.
2. Only the basic lessons are left. The funnel shows how many filters are on; the status line says how many cards are shown.
3. Clear all (in the funnel's popup) shows all cards again.`],
    [5, 'All or any condition', 2, `In the funnel's popup, with two or more conditions, choose whether cards must match all of them or any of them. Add "Chapter is 1 Cards" and "Chapter is 2 Moving", then pick "any condition".`],
    [6, 'Switch views', 1, `A view is a saved set of layout, colour, filter and arrow settings. Click the view's name in the top bar ("Tutorial ▾") and pick "By level", then "Timeline", then back to "Tutorial".`],
    [6, 'Save or revert changes', 1, `Change any setting: a dot appears next to the view's name in the top bar. In its menu, Save changes keeps them in this view; Undo changes goes back to how it was saved.`],
    [6, 'Save as a new view', 1, `In the view's menu, "Save as a new view…" saves the current settings as a new view. The same menu renames or deletes a view.`],
    [7, 'Properties', 2, `Open ⚙ Board settings (at the bottom of the Board tab, or ≡ → Settings…): Properties lists them, in the order cards show them (drag ⋮⋮ to change it). Each property has a type: text, number, date, checkbox or tags.
Click "Level" to edit it: its list of values, their order and colours, and the value new cards get.`],
    [7, 'Add a property', 2, `In Board settings, "New property…" adds one (or "+ Add a board property" under a card's values). A number property can show totals: Layout → Totals picks it (this view totals Minutes per chapter and column).`],
    [7, 'Several values', 2, `A text property with a list can allow **several values**: edit it in Board settings and tick "Allow several values".
In the side panel its values become chips to switch on and off. On the board the card shows in the box of each of its values, marked with two squares: it is one card, so editing one edits all.
Hold Ctrl (⌘) while dropping such a card in another column to add that value instead of moving it.`],
    [7, 'Deadlines and late cards', 2, `A date property can be a deadline. Edit "Deadline" in Board settings → Properties (or click its header): it is marked as a deadline, and cards are not late once Progress is Done.
"I am late" in the Playground has a deadline in the past, so it has a red frame and a Late badge; the status line counts late cards. Drag it to Done and it is no longer late.`],
    [7, 'Amounts per period', 3, `A number can hold one amount per period of a date: edit "Minutes", set Amounts to "One amount per week of Due".
A card whose Due covers several weeks then gets an amount for each week, and with Due as columns each column counts its own week.`],
    [8, 'Draw an arrow', 1, `Hover over "Arrow from me" in the Playground. Drag one of the dots on its edges onto "…to me".
Drop on an empty spot in a box instead to create a new card the arrow points to.`],
    [8, 'Edit an arrow', 2, `Click the arrow from A to B: the side panel shows it (its tab is named Arrow). Shift-click another arrow to edit both together.
- Change its type, or the side it leaves from or enters at.
- Drag the round handle at either end to another card or side.
- Right-click it to reverse or delete it (with several selected, all of them); the Delete key deletes it too.`],
    [8, 'Text on arrows', 1, `Double-click an arrow (or right-click → Add text…) and type; Enter keeps it. Long texts wrap onto more lines.
Drag the text to move it: a dotted line joins it to its arrow. Right-click → Reset text position puts it back.
Board tab → Arrows → Text shows texts always, on hover or never; Text → Arrows sets their size (down to 8 px).`],
    [8, 'Arrow types', 1, `⚙ Board settings → Arrow types: each type's colour, name, line and arrowheads; type a name and Add for a new one. In the Board tab, Arrows shows, fades or hides each type in this view.`],
    [8, 'Arrows against the dates', 1, `Arrow types that mean "before" are checked against the deadline: the arrow from A to B is red because A's deadline is after B's. Change A's Deadline to an earlier date and it turns normal.
The "Before" box of an arrow type in Board settings → Arrow types switches this check on or off.`],
    [8, 'Trace connections', 1, `Select "Plan" in the Calculate chapter. In the side panel, click Arrows in the strip and set Trace to "All connected": cards it does not reach fade. Stop (at the top of the panel) ends tracing.`],
    [9, 'Calculate along arrows', 2, `With nothing selected (Board in the side panel), click Arrows in the strip; under "Calculate along arrows", tick the box. Number: Minutes, Arrows: Before, Method: Longest path.
Each connected card shows a badge: the longest chain of minutes that leads to it. "Float" is how much a card could grow without making the end later.`],
    [9, 'Critical path', 1, `With Longest path on, "Select critical path" selects the chain that decides the total; its cards and arrows turn red.`],
    [9, 'Roll-up sum', 1, `Method: Roll-up sum adds the numbers along the arrows; Flow: Against the arrows rolls them up towards the start.`],
    [10, 'Boards are files', 1, `Your boards are files (.board.json), for example in a OneDrive folder. In Chrome and Edge every change is saved to the file by itself.
- ≡ → New board… asks for a name and where to keep it; ≡ → Open… (${K('O')}) opens one.
- ≡ → Recent files lists the ones you opened; the last one opens again when you start the app.
- ≡ → Save as… keeps a copy under another name.
(The tutorial itself lives in this browser.)`],
    [10, 'Several people edit one file', 1, `Several people can edit the same file at once, each on their own computer (the file in a shared OneDrive folder).
- Before every save the app reads the file: what others saved in the meantime is merged with your changes, card by card and field by field, so nobody's work is overwritten.
- Every few seconds their saved changes come in by themselves. Undo takes back only your own changes.
- When two people changed the same field of the same card, yours is kept and the status line says so.
- The status line shows who else saved changes lately ("Also editing: …"). Name this computer in Settings → General.`],
    [10, 'Recovery copies', 1, `The browser keeps a recovery copy of every board, with up to 10 earlier versions. ≡ → Recent files → Recovery copies → Restore an earlier version… puts one back (undo brings the current one back).`],
    [10, 'Templates', 2, `A template is a board you can copy in again and again, for example a project with its tasks. ≡ → Settings… → Templates:
1. Choose the Templates folder once (for example Boards/Templates in OneDrive).
2. **Save this board as a template…** or **Add from a file…**.
3. **Insert…** copies it into a new card, a card or this board. Write {{name}} in titles or notes and you are asked for it; dates can move to a new start, and todos start fresh.
Right-click a card → Insert template…, or an empty spot in a box → Insert template here….
Edit opens the template itself; a bar leads back to your board.`],
    [10, 'Import and export', 1, `≡ → Import → CSV. ≡ → Export → CSV, a picture (SVG or PNG) of the current view, or Print or save as PDF.`],
    [10, 'Dark theme and shortcuts', 1, `≡ → Settings… → General switches to the dark theme. ≡ → Help (or press ?) → Keyboard shortcuts lists every shortcut.
${K('.')} hides or shows the side panel; ${K('0')} fits the board to the window.`],
    [11, 'Make a card a todo', 1, `Right-click a card → Make it a todo (or, in the side panel, Kind: Todo).
- A todo gets a circle before its title: click it to mark the todo done; click again to undo.
- In the side panel a todo has Todo status (Todo, Waiting for, On hold, Done, Cancelled), Scheduled, Due, Assigned, Milestone and Target. These are shared by every todo in the file.
- Due works as a deadline: the card shows Late when the date has passed and the todo is not Done or Cancelled.
- A Milestone date shows a diamond, a Target a ringed circle.`],
    [11, 'A repeating todo', 1, `Select a todo; in the side panel, Repeat: Weekly (or Daily, Weekdays, Monthly), every 1 week, from a date.
- It stays one card, marked ↻. Its Scheduled date is the next time it is due.
- Ticking it done records that date and moves it on to the next one.`],
    [11, 'Cards inside cards', 2, `Any card can hold cards: a project can hold its tasks, a portfolio its projects.
1. Drag a card onto another card and rest there for a moment: "Put inside …" appears. Let go to move it inside. Hold Alt while letting go to put a copy inside.
2. The card now shows a badge "1 ›" at its bottom edge. Click it (or select the card and press ${K('↓')}) to open the board inside.
3. The path at the top shows where you are. Click a part of it, or press ${K('↑')}, to go back up.
Right-click a card → Move to, Copy to or Link into does the same from a list. **+ New card…** at the top of that list makes a new card (you name it) and puts the card inside it; long lists have a Find field.`],
    [11, 'Linked cards', 1, `Hold **Alt+Shift** while dragging a card onto another one (or right-click → Link into): the same card shows in both places, marked ⇄. Its original shows a filled ⇄; hovering it says where it is linked. Editing one edits it everywhere.`],
    [11, 'Progress of a card', 1, `A card holding todos shows how many are done, like "3/5", with a thin bar under its badge.
- It counts the todos at every level inside it (linked ones too); Cancelled and repeating ones are left out.
- To take a card out, drag it onto a part of the path at the top.
- Each board inside has its own views: a project can be a timeline while the main board is by status.`],
    [11, 'You are done!', 1, `That is the whole app. ≡ → Recent files takes you back to your own boards; ≡ → Help → Getting started → Start the tutorial over gives you a fresh copy of this one.`]
  ];

  // [chapter index, title, minutes, notes, extra values]
  const PLAYGROUND = [
    [1, 'Move me around', 0, 'Drag me to another spot in this box.'],
    [1, 'Swap with me', 0, 'Drop "Move me around" onto me to swap our places.'],
    [2, 'Stretch me', 0, 'Drag the bar on my bottom edge down into the next row.'],
    [2, 'I span two chapters', 0, 'My Chapter value is a range: 3 Stretching – 4 Layout.', { span: true }],
    [2, 'Mouse and keyboard', 0, 'I have the tags mouse and keyboard.', { tools: ['mouse', 'keyboard'] }],
    [2, 'Menu and mouse', 0, 'My tags, menu and mouse, are not next to each other in the Tools list, so I appear twice when Tools are the rows.', { tools: ['menu', 'mouse'] }],
    [0, 'Click my picture', 0, 'More about links: https://example.com/board-help — click it to open, or click here to edit these notes.\nHover my picture to see it larger.', { image: true }],
    [5, 'A kiwi is hiding here', 0, 'Search for "kiwi" to find me.'],
    [7, 'I am late', 0, 'My deadline has passed and I am not done. Drag me to the Done column.', { late: true }],
    [8, 'Arrow from me', 0, 'Drag a dot on my edge to "…to me".'],
    [8, '…to me', 0, 'Arrows can point to me.'],
    [8, 'A', 0, 'Click the arrow from A to B. My deadline is after B\'s, so the arrow is red.', { deadline: 14 }],
    [8, 'B', 0, 'The arrow from A ends here.', { deadline: 7 }],
    [9, 'Plan', 30, 'Start of the chain: Plan → Build → Check, and Write help → Check.'],
    [9, 'Build', 60, 'Takes 60 minutes.'],
    [9, 'Write help', 40, 'Takes 40 minutes; also leads to Check.'],
    [9, 'Check', 20, 'The longest path to me decides when everything is done.']
  ];

  // A small picture for the "Click my picture" card (an SVG, so it needs no image file).
  const PICTURE = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="#9fd0f2"/><circle cx="122" cy="32" r="16" fill="#ffe27a"/><path d="M0 120 L52 54 L86 92 L108 70 L160 120 Z" fill="#456b52"/></svg>');

  function create(today = new Date()) {
    const doc = { version: M.VERSION, properties: [], cards: [], views: [], activeView: null, connectionTypes: [], connections: [], bothEnds: true };
    doc.connectionTypes = M.blank().connectionTypes;
    const P = (n, t, e) => { const p = M.createProperty(n, t, e); doc.properties.push(p); return p; };
    const title = P('Title', 'text', { id: 'title' });
    const chapter = P('Chapter', 'text', { values: CHAPTERS, default: CHAPTERS[0] });
    const progress = P('Progress', 'text', { values: ['To try', 'Playground', 'Done'], default: 'To try',
      colors: { 'To try': '#9fd0f2', Playground: '#ffe27a', Done: '#a8e0a1' } });
    const level = P('Level', 'text', { values: ['Basics', 'Advanced', 'Practice'], default: 'Basics',
      colors: { Basics: '#9fd0f2', Advanced: '#c9b6f2', Practice: '#ffe27a' } });
    const due = P('Due', 'date', { bin: 'week' });
    const minutes = P('Minutes', 'number', { default: 1 });
    const tools = P('Tools', 'tags', { values: ['mouse', 'keyboard', 'pane', 'menu'] });
    const deadline = P('Deadline', 'date', {});
    const day = n => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const toolsFor = text => ['mouse', 'keyboard', 'pane', 'menu'].filter(t =>
      t === 'mouse' ? /drag|click|hover/i.test(text) : t === 'keyboard' ? /⌘|Ctrl|Enter|Esc/.test(text) : t === 'pane' ? /side panel/i.test(text) : /≡/.test(text));

    let first = null;
    for (const [ch, name, mins, notes] of LESSONS) {
      const c = M.addCard(doc, { [title.id]: name, [chapter.id]: CHAPTERS[ch], [progress.id]: 'To try', [level.id]: ch < 7 ? 'Basics' : 'Advanced',
        [due.id]: day(ch * 7), [minutes.id]: mins, [tools.id]: toolsFor(notes) });
      c.notes = notes;
      first ||= c;
    }
    const byTitle = {};
    for (const [ch, name, mins, notes, extra = {}] of PLAYGROUND) {
      const c = M.addCard(doc, { [title.id]: name, [chapter.id]: extra.span ? { from: CHAPTERS[ch], to: CHAPTERS[ch + 1] } : CHAPTERS[ch],
        [progress.id]: 'Playground', [level.id]: 'Practice', [due.id]: day(ch * 7), [minutes.id]: mins, [tools.id]: extra.tools || [],
        [deadline.id]: extra.late ? day(-2) : extra.deadline !== undefined ? day(extra.deadline) : '' });
      c.notes = notes;
      if (extra.image) c.image = PICTURE;
      byTitle[name] = c.id;
    }
    // Cards are late once their Deadline has passed, unless their Progress is Done.
    deadline.deadline = { done: progress.id, value: 'Done' };
    M.addConnection(doc, byTitle.A, byTitle.B, 'before');
    M.addConnection(doc, byTitle.Plan, byTitle.Build, 'before');
    M.addConnection(doc, byTitle.Build, byTitle.Check, 'before');
    M.addConnection(doc, byTitle['Write help'], byTitle.Check, 'before');

    const tutorial = { ...M.createView(doc, 'Tutorial'), x: progress.id, y: chapter.id, color: level.id, labels: [minutes.id], total: minutes.id };
    const byLevel = { ...M.createView(doc, 'By level'), x: level.id, y: progress.id, color: level.id, labels: [chapter.id], total: minutes.id };
    const timeline = { ...M.createView(doc, 'Timeline'), x: due.id, y: level.id, color: progress.id, labels: [chapter.id], total: null };
    doc.views.push(tutorial, byLevel, timeline);
    for (const v of doc.views) M.markSaved(v);
    doc.activeView = tutorial.id;
    const out = M.validate(doc);
    out.firstLesson = first.id;
    return out;
  }

  return { create, CHAPTERS, LESSONS, PLAYGROUND };
})();
if (typeof module !== 'undefined') module.exports = BoardTutorial;
