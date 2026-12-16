'use strict';
// Date fields as in YTNH: a day-first text field (DD/MM/YYYY) with a calendar icon and a small month
// calendar. Uses the DOM helpers; no board state.
const BoardDateField = (() => {
  const M = BoardModel;
  const { h, px } = BoardDOM;
  // ---------- date fields: YTNH's day-first text field, calendar icon and small month calendar ----------
  const pad2 = n => String(n).padStart(2, '0');
  const isoOf = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const todayIso = () => isoOf(new Date());
  const displayDay = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('/') : '';
  const isoWeekNo = d => { const u = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), day = u.getUTCDay() || 7; u.setUTCDate(u.getUTCDate() + 4 - day); return Math.ceil(((u - Date.UTC(u.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7); };
  const CAL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M8.5 3.5v4M15.5 3.5v4M4 10.5h16"/></svg>';
  // The month calendar, with week numbers, as in YTNH.
  function monthHTML(value) {
    const sel = new Date(value + 'T12:00:00'), start = new Date(sel.getFullYear(), sel.getMonth(), 1, 12);
    start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    let cells = '<small>Wk</small>' + ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(x => '<small>' + x + '</small>').join('');
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(d.getDate() + i);
      const date = isoOf(d);
      if (i % 7 === 0) cells += '<small class="week">' + isoWeekNo(d) + '</small>';
      cells += `<button type="button" role="option" data-pick="${date}" aria-label="${date}" aria-selected="${date === value}" class="${date === value ? 'active ' : ''}${date === todayIso() ? 'today ' : ''}${d.getMonth() !== sel.getMonth() ? 'outside' : ''}">${d.getDate()}</button>`;
    }
    return '<div class="calhead"><button type="button" data-month="-1" aria-label="Previous month">‹</button><strong>' + sel.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) +
      '</strong><button type="button" data-month="1" aria-label="Next month">›</button></div><div class="calgrid">' + cells + '</div>';
  }
  // Opens the calendar under a date field. Arrows move a day or a week, Page Up/Down a month,
  // Enter or a click picks the day, Esc closes; a click outside closes it too.
  function datePopup(field) {
    document.querySelector('.datepopup')?.dismiss();
    const popup = h('div', { class: 'datepopup', role: 'dialog', 'aria-label': 'Choose date' });
    let value = field.value || todayIso();
    const close = (refocus = false) => { popup.remove(); document.removeEventListener('pointerdown', outside, true); field.classList.remove('open'); if (refocus) field.text.focus({ preventScroll: true }); };
    const outside = e => { if (!popup.contains(e.target) && !field.glyph.contains(e.target)) close(); };
    popup.dismiss = close;
    const paint = () => {
      popup.innerHTML = monthHTML(value);
      const box = field.text.getBoundingClientRect();
      popup.style.left = px(Math.max(4, Math.min(box.left, innerWidth - popup.offsetWidth - 4)));
      popup.style.top = px(box.bottom + popup.offsetHeight + 3 <= innerHeight ? box.bottom + 3 : Math.max(4, box.top - popup.offsetHeight - 3));
      popup.querySelector('[aria-selected=true]')?.focus({ preventScroll: true });
    };
    const move = (n, months = false) => {
      const d = new Date(value + 'T12:00:00');
      if (months) { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
      else d.setDate(d.getDate() + n);
      value = isoOf(d); paint();
    };
    popup.addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); });
    popup.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.month) return move(Number(b.dataset.month), true);
      if (b.dataset.pick) { close(true); field.value = b.dataset.pick; field.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    popup.addEventListener('keydown', e => {
      e.stopPropagation();
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (delta) { e.preventDefault(); move(delta); }
      else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); move(e.key === 'PageUp' ? -1 : 1, true); }
      else if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'Tab') close();
    });
    popup.addEventListener('focusout', () => queueMicrotask(() => { if (popup.isConnected && !popup.contains(document.activeElement)) close(); }));
    (field.closest('dialog[open]') || document.body).append(popup);
    field.classList.add('open');
    document.addEventListener('pointerdown', outside, true);
    paint();
  }
  // A date field: shows DD/MM/YYYY, holds an ISO date as `value` and fires 'change' on itself.
  // Typing accepts D/M/YYYY or YYYY-MM-DD; the icon or Alt+↓ opens the calendar.
  // When a Tab moved the focus last (and in which direction), for #120.
  const lastTab = { at: 0, back: false };
  document.addEventListener('keydown', e => { if (e.key === 'Tab') { lastTab.at = Date.now(); lastTab.back = e.shiftKey; } }, true);
  function dateField(value = '', { placeholder = 'DD/MM/YYYY', label = 'Date' } = {}) {
    const text = h('input', { type: 'text', class: 'datetext', placeholder, maxLength: 10, 'aria-label': label + ' (DD/MM/YYYY)', autocomplete: 'off' });
    const glyph = h('button', { type: 'button', class: 'dateglyph', title: 'Choose date (Alt+↓)', 'aria-label': 'Choose date', tabIndex: -1 });
    glyph.innerHTML = CAL_ICON;
    const field = h('span', { class: 'datefield' }, text, glyph);
    let iso = '';
    Object.defineProperty(field, 'value', { get: () => iso, set: v => { iso = M.parseDate(v) || ''; text.value = displayDay(iso); text.setCustomValidity(''); } });
    field.text = text; field.glyph = glyph;
    field.focus = () => text.focus();
    field.value = value;
    const read = () => {
      const raw = text.value.trim(), parsed = M.parseDate(raw);
      if (raw && !parsed) { text.setCustomValidity('Enter a valid date as DD/MM/YYYY.'); return false; }
      text.setCustomValidity('');
      iso = parsed || '';
      return true;
    };
    // #153: a date that cannot be read is pointed out once while the field has the focus (Enter); when the
    // focus has left, the field quietly goes back to its last good date, so the warning never keeps coming back.
    const revert = () => { text.value = displayDay(iso); text.setCustomValidity(''); text.classList.remove('invalid'); };
    text.addEventListener('change', e => {
      e.stopPropagation();
      if (read()) { text.classList.remove('invalid'); text.value = displayDay(iso); field.dispatchEvent(new Event('change', { bubbles: true })); }
      else if (document.activeElement === text) { text.classList.add('invalid'); text.reportValidity(); }
      else revert();
    });
    text.addEventListener('blur', () => { if (text.classList.contains('invalid') || (text.value.trim() && !M.parseDate(text.value.trim()))) revert(); });
    // #153: typing keeps the slashes: they are added after the day and the month, digits that do not fit move
    // on to the next part, and deleting is left alone. Text with other characters (2026-11-30) is not touched.
    const LIMITS = [2, 2, 4];
    function shape(raw) {
      const parts = [''];
      for (const ch of raw) {
        const i = parts.length - 1;
        if (ch === '/') { if (i < 2 && parts[i]) parts.push(''); continue; }
        if (parts[i].length === LIMITS[i]) { if (i === 2) continue; parts.push(''); }
        parts[parts.length - 1] += ch;
      }
      return parts;
    }
    text.addEventListener('input', e => {
      e.stopPropagation();
      text.setCustomValidity(''); text.classList.remove('invalid');
      const raw = text.value;
      // Only typing at the end is shaped; an edit inside the date (a selected day typed over) is left as it is.
      if (!e.inputType || e.inputType.startsWith('delete') || !/^[\d/]*$/.test(raw) || text.selectionStart !== raw.length) return;
      const parts = shape(raw), last = parts.length - 1;
      let out = parts.join('/');
      // A full day or month gets its slash straight away.
      if (last < 2 && parts[last].length === LIMITS[last]) out += '/';
      if (out !== raw) { text.value = out; text.setSelectionRange(out.length, out.length); }
    });
    // #120: Tab and Shift+Tab move between day, month and year; past the year (or before the day) they
    // leave the field as usual. Coming in with Tab selects the day, with Shift+Tab the year.
    // #153: also while the date is half typed (12/ or 12/11): the missing slashes are added so Tab can move
    // on to the month or the year.
    const segments = () => {
      const m = /^(\d{0,2})(?:\/(\d{0,2})(?:\/(\d{0,4}))?)?$/.exec(text.value);
      if (!m) return null;
      const a = m[1].length;
      if (m[2] === undefined) return [[0, a]];
      const b = a + 1 + m[2].length;
      if (m[3] === undefined) return [[0, a], [a + 1, b]];
      return [[0, a], [a + 1, b], [b + 1, text.value.length]];
    };
    const selectSegment = i => { const seg = segments(); if (seg && seg[i]) text.setSelectionRange(...seg[i]); };
    text.addEventListener('focus', () => { if (Date.now() - lastTab.at < 200) requestAnimationFrame(() => selectSegment(lastTab.back ? 2 : 0)); });
    text.addEventListener('keydown', e => {
      if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        let seg = segments();
        if (seg && text.value) {
          let at = text.selectionStart <= seg[0][1] ? 0 : !seg[1] || text.selectionStart <= seg[1][1] ? 1 : 2;
          // Right after a slash that typing added, the part just typed counts: Tab goes to the empty part.
          if (!e.shiftKey && at > 0 && seg[at] && seg[at][0] === seg[at][1]) at--;
          const next = at + (e.shiftKey ? -1 : 1);
          if (next >= 0 && next <= 2) {
            // Moving on from a half-typed date adds the slash the next part needs.
            if (!e.shiftKey && !seg[next]) { text.value = text.value.replace(/\/?$/, '/'); seg = segments(); }
            if (seg[next]) { e.preventDefault(); e.stopPropagation(); selectSegment(next); return; }
          }
        }
      }
      if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); datePopup(field); }
      else if (e.key === 'Enter' && !read()) { e.preventDefault(); e.stopPropagation(); text.reportValidity(); }
    });
    glyph.addEventListener('pointerdown', e => e.preventDefault());
    glyph.addEventListener('click', () => { if (field.classList.contains('open')) document.querySelector('.datepopup')?.dismiss(true); else datePopup(field); });
    return field;
  }

  return { dateField, datePopup, displayDay, todayIso, monthHTML, isoOf };
})();
