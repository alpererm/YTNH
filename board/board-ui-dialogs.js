'use strict';
// Board UI, dialogs with a list of pages on the left: Settings (≡ → Settings…, ⌘,) and Help (≡ → Help, ?).
// Shares the top-level names of the other UI parts (see index.html); loads after board-ui-templates.js.

  // A small line icon for the list of pages.
  const sdIcon = d => svg('svg', { class: 'i', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, svg('path', { d }));
  const ICONS = {
    props: 'M4 6h16M4 12h16M4 18h10', arrows: 'M4 12h14M14 7l5 5-5 5', templates: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    general: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', start: 'M5 21V4h11l-2 4 2 4H5', chapter: 'M5 4h14v16H5zM9 9h6M9 13h6',
    notes: 'M6 3h9l4 4v14H6zM9 11h7M9 15h5', keys: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8', editor: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4'
  };

  // The dialog: a title and × on top; on the left, an optional search field and groups of pages; on the right,
  // the page. `draw(key, main, redraw, opts)` fills the page; `redraw()` draws it again where it was scrolled to.
  // `search(q)`: what a search shows instead of a page (Help).
  function sideDialog({ cls, title, groups, page, draw, search }) {
    const main = h('div', { class: 'sd-main', role: 'tabpanel' });
    const items = groups.flatMap(g => g.items);
    let cur = items.some(i => i.key === page) ? page : items[0].key;
    const find = search ? h('input', { type: 'search', class: 'sd-search', placeholder: 'Search ' + title.toLowerCase(), 'aria-label': 'Search ' + title.toLowerCase(),
      onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); main.querySelector('.sd-hit')?.click(); } },
      oninput: () => { const q = find.value.trim(); if (q) { mark(null); main.replaceChildren(); main.scrollTop = 0; search(q, main); } else go(cur); } }) : null;
    const nav = h('nav', { class: 'sd-nav', role: 'tablist', 'aria-orientation': 'vertical' },
      find,
      groups.map(g => [g.label ? h('div', { class: 'sd-group' }, g.label, g.sub ? h('span', { class: 'sd-sub', title: g.sub }, g.sub) : null) : null,
        g.items.map(i => h('button', { type: 'button', class: 'sd-item', role: 'tab', 'data-key': i.key, onclick: () => { if (find) find.value = ''; go(i.key); } },
          sdIcon(ICONS[i.icon || i.key] || ICONS.chapter), h('span', {}, i.label)))]).flat());
    const mark = key => { for (const b of nav.querySelectorAll('.sd-item')) { const on = b.dataset.key === key; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); if (on) b.scrollIntoView({ block: 'nearest' }); } };
    const go = (key, opts = {}) => {
      cur = key; mark(key);
      const y = opts.keep ? main.scrollTop : 0;
      main.replaceChildren();
      draw(key, main, () => go(key, { keep: true }), opts);
      main.scrollTop = y;
    };
    // ↑ ↓ move through the pages while the list has focus.
    nav.addEventListener('keydown', e => {
      if (e.target === find || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      const i = items.findIndex(x => x.key === cur), next = items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
      go(next.key); nav.querySelector('[data-key="' + next.key + '"]')?.focus();
    });
    openDialog([h('div', { class: 'sd-head' }, h('h2', {}, title), h('button', { type: 'button', class: 'ib sd-close', title: 'Close (Esc)', 'aria-label': 'Close', onclick: () => dialog.close('') }, '×')),
      h('div', { class: 'sd-body' }, nav, main)]);
    dialog.classList.add('side-dialog', cls);
    go(cur, { first: true });
    (find || nav.querySelector('.sd-item.on'))?.focus({ preventScroll: true }); // not the × the dialog would pick
    return { go, main };
  }
  const sdTitle = (text, note) => [h('h1', { class: 'sd-title' }, text), ...(note ? [h('p', { class: 'muted small sd-note' }, note)] : [])];

  // ---------- Settings ----------
  // Pages for this board file (properties, arrow types), for the templates (kept in a folder, shared by all
  // boards) and for the app on this computer.
  let settingsPage = 'props';
  function settingsDialog(page = settingsPage) {
    settingsPage = page;
    sideDialog({
      cls: 'settings', title: 'Settings', page,
      groups: [
        { label: 'This board file', sub: docTitle(), items: [{ key: 'props', label: 'Properties' }, { key: 'arrows', label: 'Arrow types' }, { key: 'files', label: 'Files' }, { key: 'portfolio', label: 'Projects' }] },
        { label: 'All boards', items: [{ key: 'templates', label: 'Templates' }] },
        { label: 'This app', items: [{ key: 'general', label: 'General' }] }
      ],
      draw: (key, main, redraw) => {
        settingsPage = key;
        if (key === 'props') { main.append(...sdTitle('Properties')); propsPage(main, redraw); }
        else if (key === 'arrows') { main.append(...sdTitle('Arrow types')); arrowsPage(main, redraw); }
        else if (key === 'files') { main.append(...sdTitle('Files', 'Pictures and files in notes, and on the Files tabs, are kept in a folder next to the board file.')); filesPage(main, redraw); }
        else if (key === 'portfolio') portfolioPage(main, redraw);
        else if (key === 'templates') { main.append(...sdTitle('Templates', 'Boards to copy in again and again. They are kept in a folder, so every board (and every computer using that folder) has them.')); templatesDialog({ host: main }); }
        else generalPage(main, redraw);
      }
    });
  }
  // The app on this computer: theme, sound, the name others see.
  function generalPage(main, redraw) {
    const dark = document.documentElement.dataset.theme === 'dark';
    const row = (label, ...kids) => h('div', { class: 'sd-row' }, h('span', { class: 'sd-label' }, label), h('div', { class: 'sd-ctl' }, ...kids));
    const theme = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Theme' }, [['light', 'Light'], ['dark', 'Dark']].map(([k, n]) =>
      h('button', { type: 'button', role: 'radio', class: (dark ? 'dark' : 'light') === k ? 'on' : '', 'aria-checked': String((dark ? 'dark' : 'light') === k), onclick: () => { setTheme(k); redraw(); } }, n)));
    const sound = h('input', { type: 'checkbox', class: 'switch', checked: doneSoundOn(), 'aria-label': 'Sound when a todo is done',
      onchange: e => setDoneSound(e.target.checked) });
    const rich = h('input', { type: 'checkbox', class: 'switch', checked: richNotesOn(), 'aria-label': 'Rich notes editor',
      onchange: e => { try { localStorage.setItem('board.richNotes', e.target.checked ? 'on' : 'off'); } catch { /* private mode */ } renderPane(); } });
    const kind = newCardKind(), kindSeg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'New cards are' }, [['note', 'Note'], ['todo', 'Todo']].map(([k, n]) =>
      h('button', { type: 'button', role: 'radio', class: kind === k ? 'on' : '', 'aria-checked': String(kind === k), onclick: () => { try { localStorage.setItem('board.newCardKind', k); } catch { /* private mode */ } redraw(); } }, n)));
    const name = h('input', { value: S.deviceName(), 'aria-label': 'Name of this computer', onchange: e => { const n = e.target.value.trim(); if (n) S.deviceName(n); else e.target.value = S.deviceName(); } });
    // Your name and its other spellings (kept as one list: the first is your name).
    const names = S.yourNames();
    const saveNames = () => S.yourNames([yourName.value, ...spellings.value.split(',')]);
    const yourName = h('input', { value: names[0] || '', placeholder: 'e.g. Alper E.', 'aria-label': 'Your name', onchange: saveNames });
    const spellings = h('input', { value: names.slice(1).join(', '), placeholder: 'e.g. Alper, AE', 'aria-label': 'Other spellings of your name', onchange: saveNames });
    main.append(...sdTitle('General', 'For this app on this computer: every board uses these.'),
      row('Theme', theme),
      row('New cards are', kindSeg, h('span', { class: 'muted small' }, 'What a card you make is (+, ' + modKey('I') + ', a double-click, pasted lines, + New card in notes). Each card can be changed in its Card tab.')),
      row('Sound when a todo is done', sound, h('span', { class: 'muted small' }, 'A short, quiet chime')),
      row('Rich notes editor', rich, h('span', { class: 'muted small' }, 'Edit notes as they look: links as chips, lists numbered by indent. The text is kept as Markdown; M↓ above the notes shows it. Off: notes are edited as plain Markdown text.')),
      row('Name of this computer', name, h('span', { class: 'muted small' }, 'Shown to others while you edit a file')),
      row('Your name', yourName, h('span', { class: 'muted small' }, 'As it is written in Assigned and Project Leader, so Tasks can find what is yours')),
      row('Other spellings', spellings, h('span', { class: 'muted small' }, 'Other ways your name is written, separated by commas: initials, a short name')));
  }

  // ---------- Help ----------
  // Topics: getting started, one per tutorial chapter (its lessons, as the tutorial has them), notes and todos,
  // and the shortcuts. Search looks through all of them.
  let helpPage = 'start';
  const helpChapters = () => BoardTutorial.CHAPTERS.map((name, i) => ({ key: 'ch' + i, label: name.replace(/^\d+\s*/, ''),
    sections: BoardTutorial.LESSONS.filter(l => l[0] === i && !/^Start here|^You are done/.test(l[1])).map(l => ({ title: l[1], text: l[3] })) }));
  const NOTES_HELP = () => [
    { title: 'Formatting', text: `Notes are written in Markdown, a few marks in the text. The buttons above the text box write them for you:
- **bold**, *italic*, ~~struck~~
- # heading, ## subheading, ### small heading
- lists with - or 1., to-do lines with [ ], and --- for a line
Click the notes to edit them; ${modKey('Enter')} or a click outside keeps them.` },
    { title: 'Links to cards and boards', text: `Type [[ in the notes: a list shows cards with their paths, boards, cards on your other boards, and **+ New card**.
- ↑ ↓ choose, Enter or Tab puts the link in, → looks inside a board, ← goes back.
- A link to a card selects it; a link to a board (a card that holds cards, ▦) opens it, Alt+click goes to the card; ▤ is another board file.
- When two cards have the same title, the link has a path: [[Parent › Card]]. Renaming a card updates its links.` },
    { title: 'Pictures and files', text: `Paste or drop a picture or a file into the notes, or use / or Aa → Insert. They are kept in a folder “<board name> files” next to the board file (the app asks once to be shown the folder the board file is in), so they go along when the folder is shared.
- Click a picture while editing: size (S, M, L, Full or drag its corner), Centre, Caption, Alt text, Open, Remove.
- A file link opens with a click (${isMac ? '⌘' : 'Ctrl+'}click while editing). Pictures show large; other files open in a tab or download.
- Right-click a picture or a file link (in the notes or on the Files tab): Show in Files pane / Show in note, Open, Rename…, Remove from Files list, Delete… (or Remove link…), and for pictures align, caption, alt text, Replace image…, Copy and Cut.
- **Link to a file on this computer** (or Alt while dropping) leaves the file where it is; only this browser can open it. **Copy into the board’s folder** (in that menu) shares it.
- The **Files** tab lists a card’s pictures and files (or the board’s, with no card selected), one card each, as in YTNH: its Date (the day it was added unless you set one) and the board file’s fields (**+ Add field** on the card you clicked; × removes one). The chevron folds a card. Files dropped on the tab or on a card are added to the list without going into the notes.
- Settings → Files → **Unused files…** moves files nothing uses any more to a “Removed” folder.` },
    { title: 'To-do lines become todo cards', text: `A to-do line ([ ] …) can become a todo card:
- **→ todo** at the end of the line, or ${isMac ? '⇧⌘' : 'Ctrl+Shift+'}Enter while editing it: that line.
- **→ Todos (N)** above the notes, or right-click the card → Make todos from notes…: all open lines.
A dialog asks where the cards go: inside this card (the default), next to it, or another card.
On the line, **@Name** assigns it, **due 20/12** sets the due date and **sch 18/12** the scheduled date (also today, tomorrow, a weekday or 20 Dec). After due or sch, wait a moment for a calendar.
The line then links to the card: ticking one ticks the other, and the card's Contents shows where it came from ("Linked from").` }
  ];
  function helpTopics() {
    return [
      { label: '', items: [{ key: 'start', label: 'Getting started', icon: 'start' }] },
      { label: 'Using Board', items: helpChapters().map(c => ({ ...c, icon: 'chapter' })) },
      { label: 'Notes and todos', items: [{ key: 'notes', label: 'Writing notes', icon: 'notes', sections: NOTES_HELP() }] },
      { label: 'Reference', items: [{ key: 'keys', label: 'Keyboard shortcuts', icon: 'keys' }, { key: 'editor', label: 'Editor shortcuts', icon: 'editor' }] }
    ];
  }
  // Lesson texts are written as notes are: shown the same way, without the parts that only work on the tutorial board.
  function helpText(text) {
    const node = notesNode(text);
    for (const el of node.querySelectorAll('.md-card')) el.replaceWith(h('b', {}, '[[' + el.textContent + ']]'));
    for (const el of node.querySelectorAll('input[type=checkbox]')) el.disabled = true;
    return node;
  }
  function helpDialog(page = helpPage, { section } = {}) {
    helpPage = page;
    const groups = helpTopics(), all = groups.flatMap(g => g.items);
    const sectionsOf = t => t.sections || [];
    const draw = (key, main, redraw, opts = {}) => {
      helpPage = key;
      const t = all.find(x => x.key === key);
      if (key === 'start') {
        main.append(...sdTitle('Getting started'),
          helpText(`A board shows cards in boxes: columns and rows come from the cards' values, such as Status or a date. Drag a card to another box and its values change.
- **Select** a card to see and edit it in the side panel; double-click an empty spot in a box for a new card.
- **Views** (the name in the top bar) are ways to arrange the same cards. Search and Filter are at the top right.
- **Cards can hold cards**: a project holds its tasks; ${modKey('↓')} opens the board inside.
- **Files**: each board is a file (.board.json), for example in OneDrive; changes are saved by themselves.
- **Settings** (${modKey(',')}) has the file's properties and arrow types, the templates, and the theme.`),
          h('div', { class: 'inline sd-actions' },
            h('button', { type: 'button', class: 'primary', onclick: () => { dialog.close(''); boardMeta.tutorial ? restartTutorial() : openTutorial(); } }, boardMeta.tutorial ? 'Start the tutorial over' : 'Open the tutorial'),
            h('button', { type: 'button', onclick: () => { dialog.close(''); newFileBoard(M.sample(), 'Sample board'); } }, S.canWrite ? 'New sample board…' : 'New sample board'),
            h('button', { type: 'button', onclick: () => helpDialog('keys') }, 'Keyboard shortcuts')),
          h('p', { class: 'muted small' }, 'The tutorial is a board of lessons you try out, kept in this browser; your own boards are not touched. The topics on the left have the same lessons to read. A sample board is a small finished board to look around in.'));
      } else if (key === 'keys') {
        main.append(...sdTitle('Keyboard shortcuts', 'In the notes editor, see Editor shortcuts.'), shortcutTables(shortcutGroups()));
      } else if (key === 'editor') {
        main.append(...sdTitle('Editor shortcuts', 'For the notes of a card or a board (the Notes tab of the side panel).'), shortcutTables(editorShortcutGroups()));
      } else {
        main.append(...sdTitle(t.label), ...sectionsOf(t).map(s => h('section', { class: 'sd-section', 'data-title': s.title }, h('h3', {}, s.title), helpText(s.text))));
        if (/^ch/.test(key)) main.append(h('p', { class: 'muted small' }, 'These are the tutorial’s lessons: ', h('button', { type: 'button', class: 'link small', onclick: () => { dialog.close(''); openTutorial(); } }, 'open the tutorial'), ' to try them on a practice board.'));
      }
      const want = opts.section;
      if (want) requestAnimationFrame(() => { const el = [...main.querySelectorAll('.sd-section')].find(x => x.dataset.title === want); if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('md-flash'); } });
    };
    // Search: every section (and shortcut) whose text has all the words typed.
    const search = (q, main) => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean), has = s => words.every(w => s.toLowerCase().includes(w));
      const hits = [];
      for (const t of all) for (const s of sectionsOf(t)) if (has(s.title + ' ' + s.text)) hits.push({ t, s: s.title, snip: s.text.replace(/[*#\[\]`]/g, '').replace(/\s+/g, ' ') });
      for (const [key, groupsOf] of [['keys', shortcutGroups], ['editor', editorShortcutGroups]])
        for (const [g, rows] of groupsOf()) for (const [k, what] of rows) if (has(k + ' ' + what + ' ' + g)) hits.push({ t: all.find(x => x.key === key), s: null, snip: k + ' — ' + what });
      const at = s => { const i = words.length ? s.toLowerCase().indexOf(words[0]) : 0; return (i > 60 ? '…' : '') + s.slice(Math.max(0, i - 60), i + 200) + (s.length > i + 200 ? '…' : ''); };
      main.append(...sdTitle(hits.length ? hits.length + ' result' + (hits.length === 1 ? '' : 's') + ' for “' + q + '”' : 'Nothing found for “' + q + '”'),
        h('div', { class: 'sd-hits' }, hits.slice(0, 60).map(x => h('button', { type: 'button', class: 'sd-hit', onclick: () => { dlg.go(x.t.key, { section: x.s }); dlg.clear(); } },
          h('span', { class: 'sd-hit-title' }, x.t.label + (x.s ? ' › ' + x.s : '')), h('span', { class: 'muted small' }, at(x.snip))))));
    };
    const dlg = sideDialog({ cls: 'help', title: 'Help', page, groups, draw, search });
    dlg.clear = () => { const f = dialog.querySelector('.sd-search'); if (f) f.value = ''; };
    if (section) dlg.go(page, { section });
  }
