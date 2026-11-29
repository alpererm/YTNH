# Visual planner — plan (draft 1)

Working name: **Board** (placeholder; not Hyper Plan's name or branding).
Builds on [teardown.md](teardown.md). Status: plan agreed (draft 2), nothing implemented.

## 1. Product summary
A local-first HTML app in which cards with typed properties are laid out in a grid of any two properties, as in the teardown. **Scope is Hyper Plan's Cards view only.** Its Charts, Table and Notes tabs are out of scope. It keeps the Cards view's core mechanics: dragging between cells changes values; colour, totals and filters by property; stored views; typed connections. The settings pane is simpler than Hyper Plan's and sits on the **right** (section 2.4). It adds three things Hyper Plan can't do:

1. **Spanning cards**: a card can stretch across several adjacent boxes (cells).
2. **Manual placement**: a card can be moved to any position inside its box, and that position is kept.
3. **Readable arrows**: connections are routed around boxes and cards. Where an arrow cannot avoid crossing one, the crossing is clearly marked.

It can import Hyper Plan `.hp` files and CSV, and it is built so it can later be added to YTNH as one more view.

## 2. The three extra features

### 2.1 Cards that span several boxes
**Meaning.** A box is the cell for one (X value, Y value) pair. A card that spans boxes holds **more than one value** on that axis:
- **Range on an ordered axis**: dates/weeks/months, numeric bins, or text values with a defined order (todo → doing → done). The value is stored as `{from, to}`. Example: "Build API" covers W48–W50, which makes the grid a simple Gantt chart. This is the main case.
- **Several values on an unordered axis** (e.g. Assigned to = Alice + Bob): stored as an array. If the values are next to each other in the current order, the card draws as one spanning card. If they aren't, it draws once per box, with a "linked copy" marker and a shared selection.

**Interaction.**
- Drag the left/right (or top/bottom) edge handle of a card to grow or shrink its span. It snaps to box boundaries.
- Dragging the body moves the whole span and keeps its width.
- The card editor gets a "to" field for range-capable properties.
- Spans work on X, on Y, or on both (a rectangle of boxes).

**Layout.** Each row band is laid out in two passes:
1. Spanning cards are placed into horizontal *tracks* at the top of the band, one interval per card. Greedy interval scheduling puts cards that don't overlap on the same track.
2. Single-box cards fill each box below the tracks, either automatically or at their manual positions (see 2.2).

Vertical spans use the same method with axes swapped. A 2-D span reserves a rectangle in both passes.

**Totals.** **A spanning card counts fully in every box it covers, and once in grand totals.** A per-property option can instead split its value evenly across the boxes, for things like budget spread over months. (Decided.)

**Text axes.** When a card's values are next to each other on a text axis (e.g. Alice and Bob are adjacent rows), it draws as one spanning card. Otherwise it draws as linked copies. (Decided.)

### 2.2 Moving a card freely inside its box
- "Arrange in cell by" gets a new choice, **Manual**, which is the default. It sits alongside the property-based orders (priority, due date, …).
- In Manual mode, dragging a card inside its box places it at the drop point. The point is stored as a pixel offset from the box's top-left corner, in unzoomed layout units, so zooming doesn't move it and boxes only grow to the right and downward. It snaps to an 8 px grid. Overlaps are allowed but nudged apart on drop. "Tidy box" packs the cards again.
- Dropping into a different box changes the card's values (as in Hyper Plan) **and** keeps the drop point as its new position.
- Positions are stored **per axis pair** (`x property | y property`), so switching to another layout and back restores them. Cards without a stored position are packed automatically after the placed ones.
- Boxes grow to fit placed cards. They never clip a card.
- Choosing a property order (e.g. Arrange in cell by Priority) temporarily ignores manual positions without deleting them.

### 2.3 Arrows that avoid boxes and cards
"Boxes" here means both cards and box interiors. Arrows travel in the **gutters**: the space between cards inside a box and the padding between boxes.
- **Routing:** orthogonal (right-angle) routes over a sparse visibility graph built from card rectangles and box gutters, found with A*. The cost function penalises length, bends, and especially crossing a card or box interior. This is the method libavoid uses. **Evaluate libavoid-js (WASM) first**, and write our own router only if it doesn't fit.
- **Readability:** parallel arrows in the same gutter get separate lanes. Corners are rounded. Arrow–arrow crossings get a small hop. Arrows start and end at the card edge facing the route.
- **When a crossing can't be avoided** (e.g. a card hemmed in on all sides): the crossing segment is drawn **over** the card with a white halo, dashed, in the connection type's colour, and the card it crosses is dimmed under the line. A small ⚠ in the status bar counts these. Nothing is ever hidden behind a card.
- **Performance:** routes are cached. After a drag, only the affected arrows are re-routed. Plans with more than about 500 arrows are routed in a Web Worker. Arrows draw straight while a card is being dragged and snap to their routed path on drop.
- Hyper Plan's layout-by-connection (tree/PERT layouts) is separate: it computes *positions*. The router only draws the lines.

### 2.4 Settings pane: simpler, on the right
Hyper Plan's left pane has about 10 sections and 20 drop-downs. Ours is a **right-hand pane** that can be collapsed (toolbar button and a shortcut). Its width can be changed and is remembered, and the grid gets the rest of the screen. There are only five sections, and every control applies immediately:

```
┌──────────────────────────────┐
│ View   [Kanban        ▾] [+] │  stored views: pick, save as, rename/delete in the menu
├──────────────────────────────┤
│ Layout                       │
│  Columns  [Status      ▾]    │
│  Rows     [Assigned to ▾] ⇅  │  ⇅ = swap
│  In box   [Manual      ▾]    │  Manual | any property
├──────────────────────────────┤
│ Colour by [Priority    ▾]    │  value swatches listed below, click to change
│   ● high  ● medium  ● low    │
├──────────────────────────────┤
│ Show on cards                │
│  ☑ Title ☐ Status ☑ Due …    │  property chips toggled on/off
├──────────────────────────────┤
│ Filter  [search…          ]  │  free text across all properties
│  + Status ≠ done  ×          │  chips: property · is/is not/before/after · value
│  ☐ Show total of [Cost ▾]    │
└──────────────────────────────┘
```

Deliberately left out of the pane, or moved elsewhere:
- **Highlight colour, row/column colour, Propagate Property:** Phase 3, under a collapsed "More" section at the bottom.
- **Appearance** (fonts, card shape, spacing): a small dialog under the ⚙ menu.
- **Show Connections:** shows up in the pane only once the plan has connection types, as a row of show/fade/hide toggles per type.
- **Search:** merged into Filter's text box (it filters cards; "highlight instead of hide" is an option).
- **Property settings** (type, predefined values, order, colours): opened by clicking a property name, on a column/row header, or in the card editor. There is no separate Properties tab.

The **card editor** is a panel that also opens on the right, in place of the settings pane while a card is selected. It is not a modal dialog.

## 3. Feature phases
Out of scope throughout: Charts, the Table view, plan-level Notes, and a separate Properties tab.

**Phase 1 (MVP):**
- Properties: Text/Number/Date/Checkbox/Tags, with predefined values, order and colours. These are edited from headers and the card editor.
- Cards and the grid by any two properties; drag to change values; Swap X/Y; inline title editing on the card.
- Header actions: add value left/right, rename, reorder by drag, show if empty.
- Manual placement in a box (2.2).
- Simple right-hand settings pane (2.4) and right-hand card editor; multi-select and bulk edit; undo/redo.
- Colour by property, labels on cards, totals in headers and in boxes.
- Filter (text plus chips); stored views.
- Autosave to local storage, plus open/save of a `.board.json` file; CSV import/export; dark/light theme.

**Phase 2:**
- Spanning cards (2.1), including date ranges and date binning by day/week/month/quarter/year.
  *Done:* ranges on text/number/date, stretching by edge handles, moving a span, tracks and lanes, full/split totals, the "to" field in the editor, CSV `from..to`.
  *Also done:* spanning rows and columns at once (solid header in the first row, tinted area behind the cards it covers).
  *Also done:* date grouping by day/week/month/quarter/year as a continuous timeline; moving keeps exact dates, stretching keeps the unchanged end; the current week/month is highlighted.
  *Also done:* linked copies. Tags properties can be an axis; a card whose tags are neighbours in the axis order is one stretched card, and tags that are apart make linked copies (marked ⧉ n/m, dashed border, highlighted together on hover, selected and edited together). Dragging or stretching a copy changes only that copy's tags; totals count the card under each tag; arrows attach to the first copy; exports draw every copy.
- Relative-date filter chips (overdue, next 7 days) and all/any matching. *Done:* overdue, today, next/last 7 days, this week/month; match all/any.
- `.hp` import; SVG/PNG/PDF export of the board; images, links and notes on cards.
  *Done:* `.hp` import (properties, value lists and colours, cards, notes, links, images, arrow types and arrows, current and stored views including axes by arrows and calculations; filters and number grouping are reported as not imported; tested on all 11 sample plans). SVG/PNG export and print-to-PDF. Links (safe schemes only) and one image per card, by editor, drop or paste.

**Phase 3:**
- Connections with types, drawing and the routed arrows of 2.3; Show/fade/hide connections by type.
  *Done:* arrow types (name, colour, line style), drawing from a card's connector dot (or to an empty spot to create a card), selecting, reversing, retyping and deleting, show/fade/hide per view, arrows listed in the card editor. Routing is our own A* over gutters (libavoid-js not needed so far): it avoids cards, prefers box borders, separates parallel arrows into lanes, hops over crossings, and draws any unavoidable pass over a card dashed with a halo, counted in the status bar.
  *Also done:* live re-routing while dragging (boards up to 60 arrows), separate entry points per arrow on a shared card side, routing in a local region per arrow.
- Layout by connection; Explore Connections. *Done:* "Steps along arrows" as a column/row axis (longest-path layers, cycles broken, crossing-reducing order); tracing a card's connections to a chosen depth (in place of a separate explorer window).
- Propagate Property (sum/max/min, critical path). *Done:* longest path with float and critical path (cards and arrows highlighted, "Select critical path"), roll-up sum split over outgoing arrows, shortest path; along or against the arrows; cycles show ∞.
- Performance work for up to 10k cards (virtualised boxes, worker routing). *Done:* only visible cards/boxes are painted; arrows on large boards route in a worker with provisional lines meanwhile (10k cards with 300 arrows: render ~50 ms, routing ~2.4 s in the background); undo memory capped; autosave in IndexedDB.

**Later / YTNH:** cards linked to YTNH Todos and dates, described in section 6.

## 4. Architecture
Plain JavaScript with no framework or build step. This matches YTNH, where modules are IIFE globals (`const PlannerModel = (() => …)()`) loaded with `<script>` tags.

| Module | Job | DOM? |
|---|---|---|
| `board-model.js` | Schema, validation (throws, like `PlannerModel.validate`), commands (addCard, setValue, moveCard…), undo/redo stack, migrations | no |
| `board-query.js` | Filtering, binning, axis value lists, totals | no |
| `board-layout.js` | Box sizes, span tracks, manual or automatic placement → rectangles | no |
| `board-router.js` | Arrow routing over the rectangles (worker-capable) | no |
| `board-io.js` | JSON, CSV, `.hp` import, SVG export | no |
| `board-ui.js` / `board.css` | Rendering, drag/resize, panels, keyboard | yes |
| `board-storage.js` | Adapter: localStorage/IndexedDB plus file open/save; YTNH replaces it | thin |

- **Rendering:** the grid and cards are absolutely positioned DOM elements inside one transformed container, which makes zoom cheap and text easy to edit. Arrows go in one SVG overlay. Off-screen boxes are virtualised. SVG export walks the same computed layout.
- **State:** one plain object; each change is a command that records its inverse for undo. The view re-renders from `layout(query(model, view))`.
- **Standalone shell:** `board.html` loads the modules above and nothing from YTNH.

### Data model (draft)
```js
{ version: 1,
  properties: [{ id, name, type: 'text'|'number'|'date'|'checkbox'|'tags',
                 default, values: [{ id, label, color }],   // predefined + order
                 range: true|false, multi: true|false, bin, colors: {…}, totalMode: 'full'|'split' }],
  cards: [{ id, values: { [propId]: v | {from,to} | [v…] }, notes, links: [], image }],
  connectionTypes: [{ id, name, color, width, dash }],
  connections: [{ id, type, from: cardId, to: cardId }],
  views: [{ id, name, x, y, inCell: 'manual'|propId, color, highlight, total, labels, filter, appearance,
            positions: { 'xProp|yProp': { [cardId]: { dx, dy } } } }],
  images: { [id]: dataUrl } }
```
Everything uses stable string IDs. Hyper Plan uses array indices, and the `.hp` importer converts those to IDs.

## 5. Testing
- Pure-model checks in Node:
  - commands and undo
  - spans: interval tracks, edge resize, totals
  - manual positions survive an axis swap
  - router: **no routed segment overlaps a card rectangle** unless it is flagged as a crossing
  - `.hp`/CSV round-trips, using the sample plans in `~/Documents/HyperPlan`
- Browser checks with the existing Playwright runner (`tests/core-regressions.cjs`, Chromium + WebKit): drag between boxes, drag inside a box, span resize, arrow re-route after a move.

## 6. YTNH integration path
- The model stays free of the DOM, so YTNH can store boards under `database.boards` with a `validate()`, the same way `database.planner` is stored. They are then saved by YTNH's existing autosave and library file.
- Possible link: a board card can *refer to* a YTNH item (Todo or note). Its title, status and date then come from that item, and other properties stay on the board. This is for later; see decision 5.
- The UI would mount as a new tab or panel. CSS uses YTNH's theme variables (Paper White / Graphite Dark).

## 7. Decisions (agreed 2026-11-28)
1. Spanning on text axes: one spanning card when the values are adjacent; otherwise linked copies.
2. Totals for spanning cards: full value in every box by default; splitting is a per-property option.
3. Manual positions: free placement with snapping.
4. Arrows avoid both cards and box interiors and run in the gutters; any unavoidable crossing is clearly marked.
5. YTNH: boards are stand-alone data first. Cards may later point at existing Todos and notes.
6. `.hp` import is in Phase 2.
7. Scope is Hyper Plan's Cards view only: no Charts, Table view or plan Notes.
8. A simplified settings pane on the right (2.4).

Further feature requests will be added here before implementation starts.
