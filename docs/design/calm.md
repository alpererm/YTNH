# Calm: a design guideline for YTNH

YTNH keeps every feature, but shows only what you need for the task in front of you. Use this page when you add a control, a field or an animation.

## Rules

1. **Show what is set; hide what is empty.** Status, Scheduled and Due always show, because they are used on almost every Todo. Any other property with no value (Tags, Repeat, Plan as) stays out of sight; "+ Add property" lists the ones you can add. Backlinks show only when there are some.
2. **Toolbars rest quietly.** Outline and Calendar toolbar icons sit at about 45% strength. They come up to full strength while the pointer is over the toolbar or a control in it has focus. Search, and anything that is switched on (an active filter, the current view, an open menu), always shows at full strength. The editor's icons already fade while you type, so they keep that behaviour.
3. **Chips are for filters only.** A chip with × means "this hides something". View settings such as Show weekends live in their menu and get no chip.
4. **Start where the user is.** The Calendar opens with last week as the first row, not five past weeks (or as close as the rendered weeks allow, when rows are short).
5. **Lines and secondary numbers are light.** Day numbers are small and muted, and grid lines are faint. Today, and the number of the current week, keep their strength.
6. **Motion explains a change, never delays it.**
   - Durations: 120–200 ms for menus, rows and fades; 280 ms only for panels. Use the `--t-*` tokens and `--ease-out` in `styles/review-2026-11.css`.
   - Rows slide to their new place after a move. The drop line eases in while you drag.
   - Nothing animates with Reduce motion on, or with the app's `no-motion` class.

## Measure

Count the full-strength controls in the app's chrome: buttons, menus, selects and fields that are on screen and not faded (opacity above 0.5). Leave out Outline rows and Calendar days, which are content. Count with the pointer resting over the content, before and after a change, in both themes. `tests/calm-pass.cjs` keeps these limits:

| View (1440×900) | Before the calm pass | After | Limit |
|---|---|---|---|
| Outline + Calendar | 32 | 2 | 8 |
| A Todo open in the editor, panel showing | 45 | 21 | 24 |

A new control raises the count. If it pushes a view over its limit, hide something less important or put it behind a menu.

Mockups (before/after screenshots) for this pass are in the "YTNH calm pass mockups" artifact.
