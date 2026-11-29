'use strict';
// DOM helpers shared by the Board UI: element builders, dialogs, menus, icons, images. No board state.
const BoardDOM = (() => {
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs = {}, ...kids) => { const el = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v); el.append(...kids); return el; };
  const $ = id => document.getElementById(id);
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
    return el;
  }
  const px = n => n + 'px';
  const place = (el, r) => Object.assign(el.style, { left: px(r.x), top: px(r.y), width: px(r.w), height: px(r.h) });
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  // Dark card colours (e.g. imported from Hyper Plan) get light text.
  function isDark(hex) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
    if (!m) return false;
    const [r, g, b] = m.slice(1).map(x => parseInt(x, 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.22;
  }
  // ---------- dialogs ----------
  const dialog = $('dialog');
  function openDialog(content, onClose) {
    if (dialog.open) { dialog.onclose = null; dialog.close(); }
    dialog.replaceChildren(...content);
    // #107: closing one dialog to open another fires its 'close' event later, while the new one is open;
    // that event must not count as the new dialog being cancelled.
    dialog.onclose = () => { if (!dialog.open) onClose?.(dialog.returnValue); };
    dialog.returnValue = '';
    dialog.showModal();
  }
  function ask(titleText, value = '') {
    return new Promise(resolve => {
      const input = h('input', { value, style: { width: '100%' } });
      const form = h('form', { method: 'dialog', onsubmit: () => { dialog.returnValue = 'ok'; } },
        h('h2', {}, titleText), input,
        h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { value: 'cancel', type: 'button', onclick: () => dialog.close('cancel') }, 'Cancel'), h('button', { class: 'primary', value: 'ok' }, 'OK'))));
      openDialog([form], rv => resolve(rv === 'ok' ? input.value.trim() : null));
      input.select();
    });
  }
  function choose(titleText, message, options) {
    return new Promise(resolve => {
      openDialog([h('h2', {}, titleText), h('p', { class: 'muted' }, message),
        h('div', { class: 'buttons' }, h('div', { class: 'right' },
          h('button', { onclick: () => dialog.close('') }, 'Cancel'),
          options.map((o, i) => h('button', { class: i === options.length - 1 ? 'primary' : '', onclick: () => dialog.close(o) }, o))))],
      rv => resolve(rv || null));
    });
  }
  function alertBox(titleText, message) {
    openDialog([h('h2', {}, titleText), h('p', {}, message), h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { class: 'primary', onclick: () => dialog.close() }, 'OK')))]);
  }

  const svgIcon = d => { const t = document.createElement('template'); t.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; return t.content.firstChild; };
  const ICON = {
    get plus() { return svgIcon('<path d="M12 5v14M5 12h14"/>'); },
    get more() { return svgIcon('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'); },
    get swap() { return svgIcon('<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>'); }
  };
  function toHex(color) {
    if (/^#[0-9a-f]{6}$/i.test(color)) return color;
    const c = document.createElement('canvas').getContext('2d');
    c.fillStyle = color;
    return c.fillStyle;
  }
  // ---------- menus ----------
  const menu = $('menu');
  function showMenu(x, y, items) {
    menu.replaceChildren(...items.map(it => it === '-' ? h('hr') : it.status !== undefined ? h('span', { class: 'menu-status' }, it.status) : h('button', {
      disabled: it.disabled, onclick: () => { closeMenu(); it.action(); }
    }, it.label, it.sc ? h('span', { class: 'sc' }, it.sc) : null)));
    menu.hidden = false;
    const r = menu.getBoundingClientRect();
    menu.style.left = px(Math.min(x, innerWidth - r.width - 8));
    menu.style.top = px(Math.min(y, innerHeight - r.height - 8));
  }
  function closeMenu() { menu.hidden = true; }
  document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); }, true);

  // An image shown large over the board; a click anywhere or Esc closes it.
  function showImage(src, label) {
    const box = h('div', { class: 'lightbox', role: 'dialog', 'aria-label': label || 'Image', tabIndex: -1 },
      h('img', { src, alt: label || '' }), label ? h('div', { class: 'lightbox-label' }, label) : null);
    const close = () => { box.remove(); document.removeEventListener('keydown', esc, true); };
    const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    box.addEventListener('click', close);
    document.addEventListener('keydown', esc, true);
    document.body.append(box);
    box.focus();
  }

  // Images are scaled down to at most 480 px on their longest side and stored in the board.
  function imageToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob), img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 480 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        const webp = c.toDataURL('image/webp', 0.85);
        resolve(webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png'));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(Error('This file is not an image the browser can read.')); };
      img.src = url;
    });
  }
  function pickImage() {
    return new Promise(resolve => {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
      input.onchange = async () => {
        try { resolve(input.files[0] ? await imageToDataUrl(input.files[0]) : null); }
        catch (e) { alertBox('Could not add the image', e.message); resolve(null); }
      };
      input.click();
    });
  }

  return { SVG, svg, $, h, px, place, isMac, isDark, dialog, openDialog, ask, choose, alertBox, svgIcon, ICON, toHex, menu, showMenu, closeMenu, showImage, imageToDataUrl, pickImage };
})();
