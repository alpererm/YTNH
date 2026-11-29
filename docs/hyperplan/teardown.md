# Hyper Plan v2.10.7 (Professional) — teardown

Sources: **[observed]** = seen in the running app (2026-11-28) or read from its `.hp` files on disk; **[docs]** = hyperplan.com v2.10 guide; **[unclear]** = not verified.

## 1. Core idea
A plan is a set of **cards**. Every card has a value for every **property**. The Cards view is a 2-D grid: pick one property for columns (X) and one for rows (Y); each distinct value becomes a column/row. Dragging a card to another cell **rewrites its X and Y values**. Colour, labels, totals, filters and charts are all driven by property values. Pro adds **connections** (typed arrows between cards) and graph layouts/calculations over them.

## 2. Main window [observed]
- **Toolbar:** Add Card, Add Property, Delete · Left Pane toggle · zoom slider, Zoom Fit / In / Out / To (selected), Magnify · Swap X/Y · Guide.
- **Tabs:** Cards · Charts · Table · Properties · Notes (plan-level free text).
- **Left pane (Cards tab), collapsible sections:**
  - *Layout/Color:* Arrange columns (X) by · Arrange rows (Y) by · Arrange in cell by (sort inside a cell) · Set card color by · Set highlight color by (a second colour, stored as `top_color_property`) · Show total for [+ "in cells"] · Set row/column color (e.g. "To background"). Each has a ⚙ button for property settings.
  - Show Properties (labels on cards, images) · Show Connections · Propagate Property · Filter · Stored Views · Search · Appearance.
- **Status bar:** "3 cards, 1 selected" (+ optional property total, connection count).
- First-run coach-mark tooltips appear next to each control.

## 3. Menus [observed]
- **File:** New, Open…, Recent Files, Duplicate File… (= Save As), New Window…, Page Setup…, Print…, Export ▸ Cards / Charts / Table.
- **Edit:** Undo, Redo, Add Card…, Edit Card(s)… (multi-edit), Duplicate Card(s)…, Add Property…, Edit Property…, Re-order Properties…, Add Connection, Connection Types…, Explore Connections…, Edit Images…, Replace…, Select All, Delete.
- **View:** Zoom Fit/In/Out/To Selected, Magnify, Swap X/Y, Toolbar, Left Pane, Icon Overlay, Card Tool Tips, Full Screen.
- **Licensing** menu; Preferences (edition, date order/delimiter, mouse-wheel zoom).
- There is no Save: the plan **autosaves** to its file [observed: file updated right after edits]. `~/Documents/HyperPlan/Backups/` exists.

## 4. Card editor (Add/Edit Card) [observed]
- One field per property in property order: combo boxes offering existing/predefined values. Date fields get a calendar button. Each field has ⚙ (edit property).
- Tabs: **Notes** (rich-ish text with timestamp/insert buttons), **Hyperlinks**, **Connections**.
- Image picker (from the plan's image library), "Show 'Quick add' field" (type `status done, who Bob` style text [docs]).
- Buttons: Add Property…, Add Hyperlink…, Add Connection…, Cancel/OK.
- New cards are pre-filled with property defaults (Status=todo, Priority=medium, Cost=0). A new card's value immediately becomes a row/column if it is new.

## 5. Property model
- **Types:** Automatic(0) · Text(1) · Numeric(2) · Date(3) [observed in files + Add Property dialog]. Automatic infers the type from values [docs].
- **Per-property settings** (from file): name, notes, default, *predefined values* (ordered list, even for Text: they keep empty rows/columns visible), `text_order` (display order of values), `alpha_sort`, `show_empty`, numeric prefix/suffix, `total_in_statusbar`, **colours**: per-text-value colours (`text_colors`), numeric min→max colour with interpolation, **date colours by urgency** (6 buckets: overdue → far future → none), **binning**: numeric `bin_size`, date bin size (day/week/month/quarter/year).
- Add Property dialog tabs: Pre-defined Values (+/− and "Add current values"), Colors, Ordering, Notes.
- Smart date entry (today, tomorrow, +7, mon…) and Shift Dates on a selection [docs].

## 6. Views
- **Cards:** grid described above. Header drag reorders values; right-click a header → Add Column Left/Right, Show if empty [docs]. Cmd-drag a whole column/row keeps the other axis value [docs]. Alt-click a cell adds a card there [docs]. Rubber-band and Cmd-click multi-select. Arrow keys move between cards.
- **Charts:** Show (numeric property to sum, or card count) · By (one bar per value) · Per (one small chart per value); hide zero bars / empty charts; own filter [observed].
- **Table:** cards × properties spreadsheet, plus Notes/Hyperlinks/Connections columns and a ⚙ per row; Tab in the last cell adds a card; invalid values can be highlighted; own filter [observed].
- **Properties:** grid of Name / Type / Default / Notes with ↑↓ reorder and ⚙ [observed].
- **Notes:** plan-level notes [observed].
- **Explore Connections** (Pro): radial ego-graph around one card, depth control, back/forward [docs].

## 7. Filter, search, stored views
- Filter terms stored as `{value, match_type, property}` with flags basic/advanced, show-or-hide, any/all, include predefined [observed in file]. Cards, Charts and Table each have **separate filters**.
- Search: highlight matching cards, optional zoom-to-matches [docs].
- **Stored views** save the whole view state (axes, colours, labels, filter, appearance) under a name; Cmd-[ / Cmd-] / Cmd-1..9 switch [docs]. Samples include "Kanban", "Kanban with totals", "PERT chart".

## 8. Connections (Pro)
- Connection types: name, colour, thickness, line style (defaults "Before", "Relates to") [observed].
- Connections are `{type, start card index, end card index}` [observed].
- Show/fade/hide per type. Draw with Shift-click/drag. **Layout by connection type** on X or Y (tree/graph layout, can be combined with a property axis) [docs].
- **Propagate Property:** walk a numeric property along a connection type: max (PERT/critical path + float), sum (WBS roll-up), min. Cycles shown as ∞. "Select critical path(s)" [docs].

## 9. Appearance [observed in file]
Card aspect ratio, spacing, cell padding, fixed row/col size, card shape (2 kinds), gradient, drop shadow, font and size, header style (2 kinds), header text orientation, legend, title and footer text, selection colour, image size/position, notes/hyperlink icons on cards. Charts and table have their own fonts and colours.

## 10. Import / export
- CSV import via Open (new plan or merge into the current one); `Notes`, `Links`, `Images` columns are special [docs]. Sample: `csv import.csv` with `Name,Person,Status,Priority,Duration,Due,Notes,Links`.
- Export Cards/Charts/Table → CSV, SVG, HTML; Print/Page Setup; connections export as index columns [docs/observed menu].
- Images are stored inside the plan as hex PNG; drag-drop of images, links and files onto cards [docs/observed].
- Shared via synced folders; external changes reload; conflicts → "conflict" copy [docs].

## 11. File format (`.hp`) [observed]
XML with URL-encoded values:
```
<root>
  <meta> version=25, last_saved_by, uid
  <doc_notes/>
  <view> … every view/filter/appearance setting (axes as property indices; x/y_property, _2, _3 variants)
  <images> <image value="89504e47…(hex PNG)"/>
  <properties> <property> name, type, default, predefined_values, text_order, colours, bins …
  <cards> <card value="v1,v2,…(CSV in property order)" notes="…" image="-1"> <links><link value= link_name=/></links>
  <connection_types> <connection_type name color thickness style/>
  <connections> <connection connection_type="0" start="0" end="1"/>   (card indices)
  <stored_views> <stored_view value="Kanban"> …same tags as <view>…
```
This is simple enough to **import `.hp` files directly** into the new app.

## 12. Gaps and weak spots (ideas for extra features)
- No hierarchy or sub-cards; no checklists; Text and Numeric are the only real field types (no multi-select/tags, person, URL, checkbox, formula).
- No real calendar/timeline; dates only bin into columns.
- No recurring items, reminders or notifications.
- Single user; file-level sync only; no comments or history beyond undo.
- Desktop only (no web or mobile). Dated Qt UI with modal dialogs for everything; no inline card editing on the grid.
- Filters are text-match based; no saved queries or boolean expressions UI.
- No API or scripting; CSV is the only data exchange format.
