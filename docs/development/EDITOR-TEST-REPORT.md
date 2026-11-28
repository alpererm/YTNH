# Editor test report — 2026-11-28

Prompt: [EDITOR-TEST-PROMPT.md](EDITOR-TEST-PROMPT.md). Branch `feat/board-phase1` with the uncommitted working tree (including `item-files.js` and the image-caption work).

## Summary

- **How:** Playwright 1.57 driving Chromium (Chrome for Testing) on macOS, loading `app.html` from disk, with real key presses for typing and shortcuts. Content was set up and Markdown read back through `syncRichFromModel` / `syncModelFromRich`. Pastes were sent as `ClipboardEvent`s, the same way the existing tests send them.
- **Scope:** 151 exploratory checks across all 13 areas of the prompt, plus the 34 existing editor test scripts as a baseline. Each candidate problem was re-run on a fresh page at least twice; everything in the table below reproduced every time.
- **Baseline:** 33 of the 34 existing editor scripts pass. `inline-todos.cjs` is intermittent (see #7).
- **Not tested:**
  - **WebKit:** the cached WebKit build doesn't match this Playwright version, and fetching one would be a download.
  - **Native app (Tauri):** menus, real clipboard, drag-and-drop of files, and opening linked files in other apps.
  - **Real IME:** a CDP composition was used instead.
  - **Image resize:** done only through the existing tests.

## Fix status (2026-11-28)

| ID | Status | Change |
|---|---|---|
| 1 | Fixed | Pasted text that spans several lines stays inside a code block as one text run (`pasteBodyText`). |
| 2 | Fixed | Backspace at the start of the line below a divider removes the divider (`handleEditorStructuralKey`). |
| 3 | Partly fixed | A divider directly under text is now written as `***` and read back as a divider, so other readers no longer turn the line above it into a heading. **Not fixed:** a paragraph right after a list or quote is still separated by a single newline. Fixing that means separating blocks with blank lines, which changes how every note is stored, so it needs its own decision. |
| 4 | Fixed | An inline Todo needs its wording to start right after `<`, so `a < b and c > d` stays text. |
| 5 | Improved | Each block's Markdown is cached and only re-serialized when that block changes. The Files tab now only checks changed lines, and needless style writes are skipped. Per-key time at 5,000 paragraphs went from about 85 ms to about 48 ms (2,000 paragraphs: 35 ms → 21 ms). About 23 ms of what's left is Chromium editing a 10,000-block contenteditable with no app code involved. |
| 6 | Fixed | Spaces at the edges of bold, italic, strikethrough and highlight are written outside the markers. |
| 7 | Fixed | The `!<` picker takes focus as soon as it opens, so a quick Enter chooses a Todo. Before, it went to the editor and added a blank line. `inline-todos.cjs` now passes 12 of 12 runs. |
| 8 | Fixed | Several lines pasted into an empty paragraph start on that line. |
| 9 | Fixed | ↓ or → at the end of a code block that ends the note continues in a new paragraph below it. |
| 10 | Fixed | Enter in a code block keeps the line's indentation. Enter on an empty or indented last line still leaves the block. |

Regression test: `tests/editor-report-fixes.cjs`.

## Problems

| ID | Severity | Area | Steps to reproduce | Expected | Actual | Evidence |
|---|---|---|---|---|---|---|
| 1 | **Critical** | Code blocks / clipboard | Make a note with a code block followed by more content (`` ```\nx\n``` `` then `after para`, `# Heading`). Put the caret at the end of `x` and paste any text that has a line break (e.g. `y1⏎y2`). | The pasted lines go into the code block, and the closing fence stays. | The closing fence is saved escaped as ``\`\`\` ``, so the code block never ends. When the note is reloaded, **every paragraph and heading after it becomes part of the code block**. Typing the same lines with Enter works. Single-line pastes are fine. | Saved Markdown: `` ```\nx\ny1\ny2\n\`\`\`\n\nafter para\n\n# Heading `` (verify2 "E paste 2 lines…") |
| 2 | **High** | Dividers | Type `alpha`, Enter, `---`, Enter, `beta words`. Move to the start of the line (Cmd+Left) and press Backspace once. | The caret moves up to the divider, or the divider is selected or removed. | `beta words` is still shown, but inside the divider block, and it **is no longer in the saved Markdown** (`alpha\n---`). If you switch items or save at this point, the text is lost. A second Backspace brings it back. Undo also recovers it. | verify3 `m1`; DOM `<div data-mdblock="hr"><hr contenteditable="false">beta text</div>`; `editor-test-evidence/divider-backspace.png` |
| 3 | Medium | Markdown output / interoperability | (a) Type `alpha`, Enter, `---`. (b) Type a list or quote, press Enter twice, then type a paragraph. | Blocks are separated so that standard Markdown reads them the same way YTNH does. | The editor writes these blocks with only a single newline between them: `alpha\n---` and `- b\np` / `> b\np`. YTNH reads them back correctly. Standard (CommonMark) Markdown readers don't: `alpha\n---` becomes a **heading** "alpha", and `p` is merged into the last list item or quote. This affects JSON export, notes copied out as Markdown, and the Markdown import round trip. | verify `C`, `D`; verify3 `m0` |
| 4 | Medium | Inline Todos | Type ordinary prose: `if a < b and c > d ok`. | Comparison signs stay as text. The help says characters that aren't formatting stay as typed. | A Todo named "b and c" is created silently as a child of the note, and the text turns into an inline Todo. Removing it takes two Undos. (`x<y and y>z` without spaces is left alone.) | verify `H`; verify3 `todoCreated:1, undosToRemoveTodo:2` |
| 5 | Medium | Performance | Make a note with N paragraphs and type at the end. | Typing feels instant at any realistic size. | The cost per keystroke grows linearly with the note's length: about 3 ms at 50 paragraphs, 10 ms at 500, 35 ms at 2,000 and 85 ms at 5,000. Enter costs about 87 ms at 5,000. Lag is noticeable from about 1,500 paragraphs. | verify2 `X`, `X2` |
| 6 | Medium | Inline formatting | Put the caret after `a`. Press Cmd+B, type ` bold`, press Cmd+B, then type ` plain`. | `a **bold** plain`, with the space outside the bold. | `a** bold** plain`. YTNH shows it as bold, but the Markdown isn't valid emphasis, so other Markdown tools show the asterisks literally. | verify `A` |
| 7 | Medium | Inline Todos (`!<` reference) / tests | Run `node tests/inline-todos.cjs` repeatedly. | It passes every time. | It failed 2 of 8 runs. The reference that `!<` inserts after the picker closes sometimes doesn't arrive within 5 s (`waitForFunction` at line 9). This is either a race in the deferred insertion or a flaky test. Either way, CI can fail at random. | 6 passes and 2 fails out of 8 runs |
| 8 | Low | Clipboard | In an empty note, paste `- a⏎- b⏎- c`. | The list starts on the first line. | An empty paragraph is added first: `\n- a\n- b\n- c`. | verify `F` |
| 9 | Low | Code blocks | Make a code block the last block of the note. With the caret at the end of its last line, press ↓ or →. | The caret leaves the block, as it does for tables and embeds. | The caret stays inside, so typed text goes into the code. The only way out is pressing Enter three times. | verify `Q` |
| 10 | Low | Code blocks | Put the caret at the end of an indented code line (`    x`) and press Enter. | The new line keeps the indentation, as in most code editors. | The new line starts at column 0. | verify `T` |

## Needs a second look (behaviour that may be intended)

- **`2*3*4` loses its asterisks.** It shows as "2*3*4" with an italic 3 (`234`). This matches CommonMark, but the help says text that isn't formatting stays as typed.
- **`_italic_` isn't converted while typing.** Only `*italic*` is. The help lists only `*`, so this may be intended.
- **Typing after Tab in a table cell.** The text goes in front of the cell's content (`X2`) rather than replacing or following it.
- **Replace All (Cmd+Enter) leaves the find bar open and focused.** That's probably intended, but Esc then needs focus back in the bar.
- **Side-panel tabs overflow below about 600 px wide.** Properties, Outline, Files and Details go off-screen. The desktop window's minimum width is 800, so this only matters for the web build.

## Areas that passed

- **Block shortcuts:**
  - every typed prefix, from `-` to `######`, plus `---`, ```` ``` ```` and the `|` table header
  - Cmd+Alt+0–6, Cmd+Shift+7/8/9 and Cmd+Shift+Q
  - Backspace to return to plain text
- **Slash menu:** filtering, arrow keys, Esc keeps the text, no menu mid-word, closes when nothing matches.
- **Live Markdown:** `**`, `*`, `` ` ``, `~~`, `==`, links, bare and `www.` URLs.
- **Formatting a selection:**
  - Cmd+B, Cmd+I, Cmd+U and highlight on selections, with toggles turning off
  - typing a bracket, quote or mark wraps the selection, and `(` auto-closes with type-over
  - Cmd+K link dialog
- **Literal text** such as `a_b_c` and `#hashtag word` stays as typed.
- **Lists:** continuation, Tab/Shift+Tab, starting at 5, `1)` style, renumbering, checklist ticks, moving items with their children, three-level nesting round trip.
- **Folding:** state remembered across items, Markdown unchanged, Find unfolds.
- **Tables:** cell navigation, a new row from the last cell, escaped `|`, round trip, Cmd+A delete.
- **Links between items:** `[[` links and new items created from the menu, links survive renaming, backlinks, `![[` embeds and typing after an embed at the end.
- **Inline Todos:** created as children, literal text inside inline code.
- **Clipboard:** pasting HTML keeps bold and links and strips scripts and styles; a URL pasted over a selection becomes a link.
- **Find and replace:**
  - match count, wrap-around and case-insensitive matching
  - Esc returns focus to the editor
  - Replace and Replace All, with one Undo reversing Replace All
  - matches in tables and code, and link URLs are left alone
- **Source view:** round trip and undo through the real toggle.
- **Undo/Redo:** 18 states back to empty and forward again, with the caret restored.
- **Switching items:** switching mid-typing by clicking the Outline keeps the text, and the slash menu closes on switch.
- **Title row:** Cmd+N and Esc, Enter moves into the body, Backspace and ↑ return to the title.
- **Layout and input:** side-panel toggle, document outline, contrast in the dark theme, IME composition.
