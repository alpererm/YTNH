# Editor test prompt

Paste everything below the line into a Claude Code session opened in this repository.
It drives the editor in a real browser and ends with a problems report.

---

You are testing the rich-text **editor** of YTNH (`app.html` + `editor-markdown.js`, with
`item-files.js`, `help-details.js`, `ui-setup.js`). Your goal is to exercise every editor function
and use case below and report every problem you find. Do not fix anything; only test and report.

## Setup

1. Serve the repository root over HTTP (for example `python3 -m http.server 5180`) and open
   `http://localhost:5180/app.html` in a browser you can drive (browser pane or Playwright).
2. Start from a clean library in the page:
   ```js
   autosaveEnabled=false; installDatabase(createEmptyDatabase());
   const n=createItem(db,'Note'); n.title='Editor test'; window.nid=n.id; render(); openSelectedInFullEditor(n.id);
   ```
3. Helpers you may use to check results (they are what the existing tests use):
   - Markdown of the open item: `syncModelFromRich(); itemById(db,nid).content`
   - Re-render from Markdown: `syncRichFromModel(itemById(db,nid))`
   - The editable surface is `#richEditor`.
4. Prefer **real keyboard and mouse input** (typing, key presses, clicks, drags) over setting
   the DOM directly; only use JavaScript to set up content, place the caret and read results.
   On macOS `Mod` is Cmd, elsewhere Ctrl.
5. Watch the console the whole time; any uncaught error is a problem.

## What to test

For each case: do it, then check (a) what the editor shows, (b) the saved Markdown, (c) that it
survives a re-render (`syncRichFromModel`), (d) that **Undo** and **Redo** restore exactly the
previous and next state, with the caret in a sensible place.

### 1. Title row and item identity
- New Note (Mod+N) and new Todo (Mod+T) with the editor open: the caret lands in the title; Esc before typing removes the new item.
- Rename in the editor title; the Outline updates. `>>` in a title picks a parent. Dates typed in a title (e.g. "tomorrow").
- Todo status marker in the editor: click, right-click statuses.
- Enter in the title moves into the body; Up/Backspace at the start of the body returns to the title.

### 2. Block Markdown shortcuts (typed at line start)
- `- `, `* `, `1. `, `5. `, `1) `, `[] `, `[x] `, `> `, `# ` … `###### `, `---`, ```` ``` ```` + Enter, `| A | B |` + Enter (table).
- Each one also through the **slash menu** (`/`, filter by typing, arrows, Enter, Esc keeps text, `/` mid-sentence does nothing).
- Each one through its **shortcut**: Mod+Alt+1…6 and Mod+Alt+0, Mod+Shift+7/8/9, Mod+Shift+Q.
- Converting between block types, and back to plain text (Backspace at start of a list item/heading/quote).

### 3. Inline formatting
- Live Markdown: `**b**`, `*i*`, `_i_`, `` `c` ``, `~~s~~`, `==h==`, `[t](https://x.y)`, bare URL + space, `www.` URL.
- Shortcuts: Mod+B, Mod+I, Mod+U, Mod+Shift+X, Mod+Shift+H, Mod+K (add, edit, remove a link).
- Selection toolbar: appears on selection, each button works, toggles off, hides on collapse/Esc.
- Wrapping a selection by typing `(`, `[`, `"`, `'`, `*`, `` ` ``, `~`, `=`; auto-closing brackets and typing over the closer.
- Literal characters that are not formatting stay as typed (`2*3*4`, `a_b_c`, `#hashtag`, `1. ` mid-line) and are escaped in Markdown.
- Nested/overlapping formatting (bold inside italic inside a link) and formatting across a line break.

### 4. Lists and checklists
- Enter continues the list; Enter on an empty item outdents, then leaves the list.
- Tab / Shift+Tab indent and outdent (several levels, mixed list types).
- Numbered list starting at 5, renumbering after insert/delete, `1)` style kept.
- Checklist: click to tick, Mod+Shift+Enter, ticked style, Markdown `- [x]`.
- Move paragraphs/items up and down (Mac: Mod+Shift+Up/Down; else Alt+Shift+Up/Down) including with children.
- Backspace at start of item merges with the previous; Delete at end merges the next.

### 5. Headings and folding
- Fold with the chevron and Mod+.; Fold All / Unfold All from the command palette.
- Fold state remembered per item after switching away and back; never changes the Markdown.
- Find, the document outline (Mod+Shift+2) and Enter on a folded heading unfold it.
- Editing/deleting a folded heading; typing at the end of a folded heading.

### 6. Code blocks, quotes, dividers, tables
- Code block: Tab/Shift+Tab indent lines, Enter keeps indentation, no live Markdown inside, exit the block (Enter twice / arrow down at end), language label if any.
- Quotes: multi-line, nested content, leaving the quote.
- Divider: insert, delete with Backspace, caret around it.
- Tables: Tab/Shift+Tab between cells, Tab in the last cell adds a row, Enter in a cell, add/remove rows and columns, pipes and formatting inside cells, delete the whole table, Markdown round-trip.

### 7. Links between items and embeds
- `[[` suggestions: ranking, arrows, Enter, Esc, create new Note/Todo from the menu.
- `![[` embeds: content shows, editing the source updates the embed, embed at the end of the document, deleting an embed.
- Plain click places the caret; Mod+click and double-click open the target.
- Renaming and moving the target keeps the link; backlinks appear in the side panel and open with one click.
- Link to a deleted item; restoring it from Recently deleted.

### 8. Inline Todos
- `<call the supplier>` creates a child Todo; `@tomorrow` schedules it; `[` picks a parent.
- Prefixes `d`, `w`, `h`, `c` (statuses) and `t`, `m` (Target, Milestone); `!<` points to an existing Todo.
- Right-click to change status / Show in Outline; Mod+click opens it.
- Editing the inline Todo text renames the Todo and vice versa; deleting the text; Undo.
- Literal `<` that should stay text (e.g. `a < b`, `x<y>z` in code).

### 9. Images and files
- Paste and drop an image; `![alt](https://…/x.png)` imports; image from a web address.
- Resize, align, caption (Enter in a caption, empty caption), delete, Undo; persisted dimensions.
- Files tab (paperclip) in the side panel: lists pictures and linked files with dates; Notes/From columns; add a column with +, rename and remove it via right-click; click shows the file in the note; double-click opens it.

### 10. Clipboard
- Copy/cut/paste within the editor (formatting kept), paste plain text with Markdown characters (stays literal), paste HTML from a web page, paste a URL over a selection (becomes a link), paste multi-line lists and tables, paste into a code block and a table cell, paste position after a scroll.
- Copy from the editor into a plain-text field keeps sensible text.

### 11. Find and replace
- Mod+F opens find; Mod+H (Mac: Mod+Alt+F) opens replace. Enter/Shift+Enter cycle, wraps around, match count, case-insensitive.
- Tab to Replace; Enter replaces and advances; Mod+Enter replaces all; one Undo reverses replace-all.
- Matches inside folded sections, tables, code, links; Esc closes and returns the caret.

### 12. Source view, Focus Mode, side panel, layout
- Toggle Source view: edits in Source are reflected in rich view and back; invalid Markdown; caret/scroll kept.
- Focus Mode on/off (and F11 if mapped); nothing but writing shows; Esc leaves.
- Side panel (Mod+Backslash), Properties (Mod+Shift+1), document outline (Mod+Shift+2): clicking an outline entry jumps there.
- Editor width limit, editor font size (Mod+Plus/Minus/0), themes Paper White and Graphite Dark: every element readable in both.
- Narrow window: toolbars and title row wrap without overlapping.

### 13. Robustness and data safety
- Undo/Redo across mixed operations (type, format, list, paste, table edit) — at least 20 steps back and forward.
- Switch items while mid-edit, while a popover/menu is open, and while composing (IME if possible); nothing lost.
- Very long note (e.g. 5,000 lines) — typing latency, scrolling, find.
- Empty note, note with only whitespace, note with only an image; deleting everything with Mod+A, Backspace.
- Markdown round-trip of every construct above: `content → render → content` is identical.
- Keyboard-only use: every popover, menu and toolbar reachable and dismissible; focus returns to the editor.
- Chromium and WebKit behave the same.

## Report

Write `docs/development/EDITOR-TEST-REPORT.md` with:

1. A summary: what was tested, how (browser, engine, input method), what could not be tested and why.
2. A **problems table**, most severe first, with columns: ID, Severity (Critical = data loss or crash; High = feature broken; Medium = wrong but workable; Low = cosmetic), Area, Steps to reproduce, Expected, Actual, Evidence (Markdown before/after, console error, screenshot path).
3. Only list problems you reproduced at least twice. Put unconfirmed suspicions in a separate "Needs a second look" section.
4. A short list of the areas that passed.
