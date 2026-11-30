'use strict';
// The tutorial: a practice board that teaches the app by doing. Each lesson is a card; select it to read
// its steps in the side panel, try them, then drag the card to Done. Chapters are rows; the Playground
// column holds cards to practise on. Opened with ≡ → Open the tutorial (in its own tab and storage).
const BoardTutorial = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const K = key => '⌘' + key + ' / Ctrl+' + key; // shortcuts are written for Mac and Windows

  const CHAPTERS = ['1 Cards', '2 Moving', '3 Stretching', '4 Layout', '5 Colour', '6 Search & filter', '7 Views',
    '8 Properties', '9 Arrows', '10 Calculate', '11 Files'];

  // [chapter index, title, minutes, steps]
  const LESSONS = [
    [0, 'Start here: select me', 1, `Welcome! This board teaches the app by doing.

• Each card is a lesson. Select it (one click) and its steps appear here, in the side panel's Card tab, under Notes.
• The side panel has three tabs: Board (the view, filter, layout, look and properties), Card (the selected card) and Arrows (the selected arrow, arrow types and calculations). Selecting a card or an arrow opens its tab; Esc goes back to Board.
• Rows are the chapters, from top to bottom. The Playground column has cards to practise on.
• When you have tried a lesson, drag its card to the Done column.

Your own boards are not touched: the tutorial is a board of its own. ≡ → Boards switches between your boards; ≡ → Start the tutorial over gives you a fresh copy of this one.`],
    [0, 'Rename me', 1, `• Double-click me (or select me and press Enter): the side panel's Card tab opens with my title ready to edit. Type and press Enter.
• To rename me right here on the card instead, press F2 (or right-click → Rename). Enter keeps it, Esc cancels.`],
    [0, 'Add a card', 1, `• Double-click an empty spot in any box: a new card appears there, ready for its title.
• Or press ${K('I')}, or the + button in the toolbar.

A new card takes the values of its box (here: its chapter and column).`],
    [0, 'Duplicate, delete, undo', 2, `1. Select a card and press ${K('D')} to duplicate it.
2. Press Delete (or Backspace) to delete the copy.
3. Press ${K('Z')} to undo, ${K('Shift+Z')} to redo. The ↶ ↷ buttons do the same.

Right-click a card for the same commands.`],
    [0, 'Edit values in the side panel', 2, `With a card selected, the Card tab lists all its values.
• Values with a list (like Level) are dropdowns; "New value…" adds one to the list.
• Dates have a calendar: click the calendar icon or press Alt+↓. Arrows move a day or a week, Page Up/Down a month, Enter picks.
• In a date field, Tab and Shift+Tab move between day, month and year.
• Select several cards (Shift-click or drag a frame around them) to change them all at once.`],
    [0, 'Paste a list', 1, `Copy a few lines of text (a list from an email or a note), click an empty spot in a box and paste (${K('V')}).
Each line becomes a card in that box; bullets and numbers are left out. ${K('Z')} removes them again.
Cells copied from a spreadsheet work too: one card per row. When the first row holds property names (Title, Level…), each column fills that property.`],
    [0, 'Notes, links and pictures', 2, `Select "Click my picture" in the Playground.
• Its notes show web addresses as links: click one to open it, click anywhere else in the notes to edit them.
• Click its picture (on the card or in the side panel) to see it large; a click or Esc closes it.
• Add a picture by dropping an image file onto a card, or by pasting one while a card is selected.`],

    [1, 'Drag a card to another box', 1, `Drag a card into another box and it takes that box's values.
Try it: drag this card to the Done column. Its Progress becomes "Done".`],
    [1, 'Place cards inside a box', 1, `In this view cards are placed by hand ("Manual" under Layout → In boxes).
Drag "Move me around" in the Playground to another spot in its box. Dotted cells show where it will land.`],
    [1, 'Swap two cards', 1, `Drop a card onto another card in the same box and they swap places.
Try it with the two Playground cards in this row.`],
    [1, 'Move with the keyboard', 2, `• The arrow keys select the next card to the left, right, above or below.
• Alt + an arrow key moves the selected cards to the next box in that direction (their values change, as with dragging).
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
Revert under View puts this view back afterwards.`],
    [3, 'Group dates', 2, `Set Columns to "Due". Layout → Group then shows "Due by week"; try month.
Grouped dates make a timeline: every week (month…) from the first to the last date, even empty ones.`],
    [3, 'Headers', 2, `• Right-click a column or row header to hide it or turn its text.
• Drag the edge of a header to make it wider or taller.
• Layout → Headers shows or hides the names and values of columns and rows.`],
    [3, 'Hide empty columns and rows', 1, `Layout → Hide empty: Columns and Rows hide the ones without cards. Useful on timelines with empty weeks. Click again to show them.`],
    [3, 'Count cards and set limits', 2, `Layout → Totals of: "Number of cards" counts the cards in every column, row and box.
Right-click a column header → Set a card limit…: the header then shows "cards/limit", in red when there are too many.`],
    [3, 'Sort inside boxes', 1, `Layout → In boxes: pick "Sort by Minutes" to order the cards in every box; "Manual" lets you place them yourself again.`],

    [4, 'Colour by a property', 1, `In the Board tab, open "Colour, fields and text" (click its label to unfold it).
Colour by: Progress, then back to Level. Each value gets its own colour.`],
    [4, 'Choose colours', 1, `Under Colour by, click a colour square next to a value and pick another colour. "Reset colours" goes back to the defaults.`],
    [4, 'Compact cards', 1, `"Colour, fields and text" → Card size: "Compact" shows titles only, so large boards fit on screen; "Complete title" makes cards tall enough for the longest title. Switch back to Normal.`],
    [4, 'Text sizes', 1, `"Colour, fields and text" → Text sizes: pick the size of the property names, the values in the headers, the card titles and the values on cards. Cards and headers grow to fit.`],
    [4, 'Show values on cards', 1, `"Show on cards" picks which values cards show under their title; the Title chip hides or shows the titles themselves. Turn Due on, then off again. Long values wrap, and hovering a card lists all its values.`],

    [5, 'Search', 1, `Type in the search field at the top of the side panel (${K('F')}). Matching cards stay, others fade.
Enter or ↓ jumps to the next match, Shift+Enter or ↑ to the previous one. Try searching for "kiwi". Esc clears it.`],
    [5, 'Filter', 2, `Filter hides cards that do not match.
1. Under Filter, click "+ Add condition": Level is Basics → Add.
2. Only the basic lessons are left. The status line says how many cards are shown.
3. Clear (next to Filter) shows all cards again.`],
    [5, 'All or any condition', 2, `With two or more conditions, choose whether cards must match all of them or any of them. Add "Chapter is 1 Cards" and "Chapter is 2 Moving", then pick "any condition".`],

    [6, 'Switch views', 1, `A view is a saved set of layout, colour, filter and arrow settings. Under View, pick "By level", then "Timeline", then back to "Tutorial".`],
    [6, 'Save or revert changes', 1, `Change any setting: View shows "Changed since saved". Save keeps it in this view; Revert goes back to how it was saved.`],
    [6, 'Save as a new view', 1, `The + next to the view list saves the current settings as a new view. The ⋯ button renames or deletes a view.`],

    [7, 'Properties', 2, `In the Board tab, open "Properties" (at the bottom). Each property has a type: text, number, date, checkbox or tags.
Click "Level" to edit it: its list of values, their order and colours, and the value new cards get.`],
    [7, 'Add a property', 2, `"New property…" adds one. A number property can show totals: Layout → Totals of picks it (this view totals Minutes per chapter and column).`],
    [7, 'Deadlines and late cards', 2, `A date property can be a deadline. Edit "Deadline" in Properties: it is marked as a deadline, and cards are not late once Progress is Done.
"I am late" in the Playground has a deadline in the past, so it has a red frame and a Late badge; the status line counts late cards. Drag it to Done and it is no longer late.`],
    [7, 'Amounts per period', 3, `A number can hold one amount per period of a date: edit "Minutes", set Amounts to "One amount per week of Due".
A card whose Due covers several weeks then gets an amount for each week, and with Due as columns each column counts its own week.`],

    [8, 'Draw an arrow', 1, `Hover over "Arrow from me" in the Playground. Drag one of the dots on its edges onto "…to me".
Drop on an empty spot in a box instead to create a new card the arrow points to.`],
    [8, 'Edit an arrow', 2, `Click the arrow from A to B: the Arrows tab shows it.
• Change its type, or the side it leaves from or enters at.
• Drag the round handle at either end to another card or side.
• Reverse or Delete it.`],
    [8, 'Arrow types', 1, `In the Arrows tab, "Arrow types" shows how each type looks. Click a colour square to recolour it; ⋯ changes the line, the arrowheads or the name. "+ New arrow type" adds one; Show/Fade/Hide decides how this view shows it.`],
    [8, 'Arrows against the dates', 1, `Arrow types that mean "before" are checked against the deadline: the arrow from A to B is red because A's deadline is after B's. Change A's Deadline to an earlier date and it turns normal.
The ⋯ menu of an arrow type switches this check on or off.`],
    [8, 'Trace connections', 1, `Select "Plan" in the Calculate chapter. In the Card tab, set "Trace arrows" to "All connected": cards it does not reach fade. Stop (at the top of the panel) ends tracing.`],

    [9, 'Calculate along arrows', 2, `In the Arrows tab, under "Calculate along arrows", tick Calculate. Number: Minutes, Arrows: Before, Method: Longest path.
Each connected card shows a badge: the longest chain of minutes that leads to it.`],
    [9, 'Critical path', 1, `With Longest path on, "Select critical path" selects the chain that decides the total; its cards and arrows turn red.`],
    [9, 'Roll-up sum', 1, `Method: Roll-up sum adds the numbers along the arrows; Flow: Against the arrows rolls them up towards the start.`],

    [10, 'Several boards', 1, `The browser keeps several boards. ≡ → Boards lists them; click one to switch. New boards, opened files and imports each get their own entry. Rename or remove a board in the same menu.`],
    [10, 'Earlier versions', 1, `Each board keeps up to 10 earlier versions: one every 10 minutes while you work and one each time you open it. ≡ → Boards → Restore an earlier version… puts one back (undo brings the current one back).`],
    [10, 'Save to a file', 1, `Your work is saved in this browser automatically. To keep a file, use ≡ → Save (${K('S')}) or Save as…; ≡ → Open… (${K('O')}) opens one again.`],
    [10, 'Import and export', 1, `≡ → Import CSV or a Hyper Plan file (.hp). ≡ → Export CSV, a picture (SVG or PNG) of the current view, or Print or save as PDF.`],
    [10, 'Dark theme and shortcuts', 1, `≡ → Dark theme switches the colours. ≡ → Keyboard shortcuts (or press ?) lists every shortcut.
${K('.')} hides or shows the side panel; ${K('0')} fits the board to the window.`],
    [10, 'You are done!', 1, `That is the whole app. ≡ → Boards takes you back to your own boards; ≡ → Start the tutorial over gives you a fresh copy of this one.`]
  ];

  // [chapter index, title, minutes, notes, extra values]
  const PLAYGROUND = [
    [1, 'Move me around', 0, 'Drag me to another spot in this box.'],
    [1, 'Swap with me', 0, 'Drop "Move me around" onto me to swap our places.'],
    [2, 'Stretch me', 0, 'Drag the bar on my bottom edge down into the next row.'],
    [2, 'I span two chapters', 0, 'My Chapter value is a range: 3 Stretching – 4 Layout.', { span: true }],
    [2, 'Mouse and keyboard', 0, 'I have the tags mouse and keyboard.', { tools: ['mouse', 'keyboard'] }],
    [2, 'Menu and mouse', 0, 'My tags, menu and mouse, are not next to each other in the Tools list, so I appear twice when Tools are the rows.', { tools: ['menu', 'mouse'] }],
    [0, 'Click my picture', 0, 'More about links: https://example.com/board-help — click it to open, or click here to edit these notes.', { image: true }],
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
