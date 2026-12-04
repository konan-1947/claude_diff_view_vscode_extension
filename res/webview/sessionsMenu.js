// Sessions menu of the terminal webview (outside Agent mode; in Agent mode the same list is a page
// of the Changes panel). The rows are rendered by the host (src/sessions/sessionRowsHtml.ts,
// { type: 'sessions', rows, html }) and wired by window.aiCliSessionList (SESSION_LIST_CLIENT),
// so the menu and the side bar page look and behave the same.
(function () {
  'use strict';

  /** opts: { vscode, menuEl, activateTab(id), onBadge(needs, unseen) } */
  function create(opts) {
    var menu = opts.menuEl;
    var body = document.createElement('div');
    body.className = 'sessions-menu-body';
    menu.appendChild(body);
    var anchor = null;
    var list = window.aiCliSessionList(body, function (m) {
      if (m.type === 'focusTab') { close(false); opts.activateTab(m.id); return; }
      if (m.type === 'openFile') close(false);
      opts.vscode.postMessage(m);
    });

    function position() {
      var width = menu.offsetWidth;
      var rect = anchor ? anchor.getBoundingClientRect() : null;
      if (rect && anchor.offsetParent !== null) {
        menu.style.left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)) + 'px';
        menu.style.top = (rect.bottom + 4) + 'px';
      } else {
        menu.style.left = Math.max(8, window.innerWidth - width - 8) + 'px';
        menu.style.top = '8px';
      }
    }

    function open(btn) {
      anchor = btn || null;
      menu.hidden = false;
      if (anchor) anchor.setAttribute('aria-expanded', 'true');
      position();
      var first = list.first();
      if (first) first.focus();
    }

    function close(refocus) {
      if (menu.hidden) return;
      menu.hidden = true;
      if (anchor) {
        anchor.setAttribute('aria-expanded', 'false');
        if (refocus) { try { anchor.focus(); } catch (_) {} }
      }
    }

    document.addEventListener('mousedown', function (e) {
      if (menu.hidden) return;
      if (menu.contains(e.target) || (anchor && anchor.contains(e.target))) return;
      // The context menu of a card (sessionRowsHtml.ts) sits outside the dropdown
      if (e.target instanceof Element && e.target.closest('.ss-ctx')) return;
      close(false);
    });
    window.addEventListener('blur', function () { close(false); });
    menu.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(true); }
    });

    return {
      update: function (rows, html) {
        var needs = 0, unseen = 0;
        (rows || []).forEach(function (r) {
          if (r.state === 'needs') needs++;
          else if (r.state === 'doneUnseen') unseen++;
        });
        opts.onBadge(needs, unseen);
        list.set(html || '');
        if (!menu.hidden) position();
      },
      toggle: function (btn) { if (!menu.hidden) close(false); else open(btn); },
      close: close,
    };
  }

  window.aiCliSessionsMenu = { create: create };
})();
