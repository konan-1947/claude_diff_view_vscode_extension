// File tabs of Agent mode kiểu Watch: a file opened while watching shows up as a tab in the
// terminal tab strip (beside the chat tabs) instead of the popup preview. A file with a preview
// (markdown, mermaid, image, csv) shows it first (Preview / Source / Diff); code shows its diff
// while pending, else the code. The host resends the data whenever the file, its pending state
// or the sessions change ({ type: 'fileTabData' }).
//
// Editing (saved ~0.8 s after the last key, as LF text; the host restores the file's EOL):
// - read only while a session that wrote this file is working (`lockedBy`), so the agent and
//   the user never write it at the same time;
// - the first edit counts the AI's changes to the file as seen (host side), so the diff never
//   mixes the user's code with the AI's;
// - if the file changes underneath unsaved edits, nothing is overwritten: a bar offers
//   Compare / Keep mine / Take the AI's.
// See docs/superpowers/specs/2026-12-03-agent-mode-watch-design.md (mục 7).
(function () {
  'use strict';

  function loadMonaco() {
    if (window.monaco && window.monaco.editor) return Promise.resolve(window.monaco);
    if (window.__aiCliFileMonaco) return window.__aiCliFileMonaco;
    window.__aiCliFileMonaco = new Promise(function (resolve, reject) {
      var base = window.__AI_CLI_MONACO_BASE__;
      if (!base) { reject(new Error('Monaco base URI is missing')); return; }
      function finish() {
        try {
          window.require.config({ paths: { vs: base } });
          if (!window.MonacoEnvironment) {
            window.MonacoEnvironment = {
              getWorkerUrl: function () {
                var blob = new Blob(['self.onmessage=function(){};'], { type: 'text/javascript' });
                return URL.createObjectURL(blob);
              },
            };
          }
          window.require(['vs/editor/editor.main'], function () { resolve(window.monaco); }, reject);
        } catch (err) { reject(err); }
      }
      if (window.require && window.require.config) { finish(); return; }
      var script = document.createElement('script');
      script.src = base + '/loader.js';
      script.onload = finish;
      script.onerror = function () { reject(new Error('Could not load Monaco editor')); };
      document.head.appendChild(script);
    });
    return window.__aiCliFileMonaco;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function button(cls, text, title) {
    var b = el('button', cls, text);
    b.type = 'button';
    if (title) b.title = title;
    return b;
  }

  var SAVE_DELAY_MS = 800;

  /** One file tab's view inside `host` (its .term-pane). `post` sends a message to the host. */
  function mount(host, filePath, post) {
    var data = null;
    var mode = null; // 'preview' | 'diff' | 'code'
    var userMode = null;
    var editor = null;
    var model = null;
    var decorations = [];
    var zones = [];
    var renderer = null;
    var token = 0;
    var disposed = false;
    var shownPreview = null;
    // Text the host and the editor last agreed on; the editor differs from it while edits wait.
    var synced = null;
    var saveTimer = 0;
    var applying = false;
    var conflictText = null;

    var root = el('div', 'ft-root');
    var head = el('div', 'ft-head');
    var title = el('span', 'ft-path', filePath);
    title.title = filePath;
    var who = el('span', 'ft-sessions', '');
    var actions = el('div', 'ft-actions');
    var modePreview = button('ft-mode', 'Preview', 'Show the rendered file');
    var modeSource = button('ft-mode', 'Source', 'Edit the file');
    var modeDiff = button('ft-mode', 'Diff', 'Show the pending changes');
    var seen = button('ft-seen', 'Mark seen', 'Count the changes in this file as seen');
    // ↑ n / N ↓ through the change blocks of the diff (the aggregate diff's control).
    var hunkNav = el('span', 'aggregate-hunk-nav ft-hunk-nav');
    hunkNav.hidden = true;
    var hunkPrev = navButton('M5 12l5-5 5 5', 'Previous change', function () { gotoGroup(-1); });
    var hunkCounter = el('span', 'aggregate-hunk-counter', '');
    var hunkNext = navButton('M5 8l5 5 5-5', 'Next change', function () { gotoGroup(1); });
    hunkNav.appendChild(hunkPrev);
    hunkNav.appendChild(hunkCounter);
    hunkNav.appendChild(hunkNext);
    /** Change blocks of the diff shown (see buildGroups), and the one the last ↑/↓ or the cursor is in. */
    var groups = [];
    var groupIdx = -1;
    var more = button('ft-more', '⋯', 'More actions');
    var menu = el('div', 'ft-menu');
    menu.hidden = true;
    var revert = button('ft-menu-item', 'Revert file', 'Put back the file as it was before the AI changed it');
    var openEditor = button('ft-menu-item', 'Open in editor', 'Open the file in a VS Code editor beside this panel');
    menu.appendChild(revert);
    menu.appendChild(openEditor);
    [hunkNav, modePreview, modeSource, modeDiff, seen, more].forEach(function (b) { actions.appendChild(b); });
    head.appendChild(title);
    head.appendChild(who);
    head.appendChild(actions);
    head.appendChild(menu);

    // Bars under the header: a session is writing this file / the file changed under your edits.
    var lockBar = el('div', 'ft-bar ft-lock');
    lockBar.hidden = true;
    var conflictBar = el('div', 'ft-bar ft-conflict');
    conflictBar.hidden = true;
    var conflictText1 = el('span', 'ft-bar-text', 'The file changed while you were editing it.');
    var compare = button('ft-bar-btn', 'Compare', 'Open your version beside the file on disk');
    var keepMine = button('ft-bar-btn', 'Keep mine', 'Save your version over the change');
    var takeTheirs = button('ft-bar-btn primary', 'Take the AI\'s', 'Drop your unsaved edits');
    [conflictText1, compare, keepMine, takeTheirs].forEach(function (b) { conflictBar.appendChild(b); });

    var body = el('div', 'ft-body');
    var renderHost = el('div', 'ft-render');
    var editorHost = el('div', 'ft-editor');
    var message = el('div', 'ft-message', 'Loading…');
    body.appendChild(renderHost);
    body.appendChild(editorHost);
    body.appendChild(message);
    root.appendChild(head);
    root.appendChild(lockBar);
    root.appendChild(conflictBar);
    root.appendChild(body);
    host.appendChild(root);

    modePreview.addEventListener('click', function () { userMode = 'preview'; show(); });
    modeSource.addEventListener('click', function () { userMode = 'code'; show(); });
    modeDiff.addEventListener('click', function () { userMode = 'diff'; show(); });
    seen.addEventListener('click', function () { post({ type: 'fileTabSeen', path: filePath }); });
    more.addEventListener('click', function (e) { e.stopPropagation(); menu.hidden = !menu.hidden; });
    function onDocDown(e) {
      if (!menu.hidden && !menu.contains(e.target) && e.target !== more) menu.hidden = true;
    }
    document.addEventListener('mousedown', onDocDown);
    revert.addEventListener('click', function () { menu.hidden = true; post({ type: 'fileTabRevert', path: filePath }); });
    openEditor.addEventListener('click', function () { menu.hidden = true; post({ type: 'filePreviewOpenBeside', path: filePath }); });
    compare.addEventListener('click', function () { if (model) post({ type: 'fileTabCompare', path: filePath, content: lf(model.getValue()) }); });
    keepMine.addEventListener('click', function () { resolveConflict(true); });
    takeTheirs.addEventListener('click', function () { resolveConflict(false); });

    function lf(text) { return String(text).replace(/\r\n/g, '\n'); }
    function previewable() { return data && data.preview && data.preview.kind !== 'code'; }
    function hasText() { return data && typeof data.content === 'string'; }
    function locked() { return !!(data && data.lockedBy); }
    function dirty() { return !!model && synced !== null && lf(model.getValue()) !== synced; }

    function pickMode() {
      if (!data) return null;
      var canPreview = previewable();
      var canDiff = !!data.diff;
      if (userMode === 'preview' && canPreview) return 'preview';
      if (userMode === 'diff' && canDiff) return 'diff';
      if (userMode === 'code' && hasText()) return 'code';
      if (canPreview) return 'preview';
      if (canDiff) return 'diff';
      return 'code';
    }

    function disposeRenderer() {
      if (renderer) { try { renderer.dispose(); } catch (_) {} }
      renderer = null;
      renderHost.textContent = '';
    }

    function show() {
      if (disposed || !data) return;
      var next = pickMode();
      var canPreview = previewable();
      modePreview.hidden = !canPreview;
      modeSource.hidden = !canPreview || !hasText();
      modeDiff.hidden = !data.diff || !canPreview;
      modePreview.classList.toggle('active', next === 'preview');
      modeSource.classList.toggle('active', next === 'code');
      modeDiff.classList.toggle('active', next === 'diff');
      seen.hidden = !data.pending;
      if (next !== 'diff') { groups = []; groupIdx = -1; updateHunkNav(); }
      revert.disabled = !data.pending;
      lockBar.hidden = !locked();
      lockBar.textContent = locked() ? data.lockedBy + ' is changing this file. Read only until it finishes.' : '';
      mode = next;
      message.hidden = true;
      if (mode === 'preview') {
        editorHost.hidden = true;
        renderHost.hidden = false;
        var key = data.preview.kind + '\0' + (data.preview.content || '') + '\0' + (data.preview.src || '') + '\0' + (data.theme || '');
        if (renderer && shownPreview === key) return;
        shownPreview = key;
        renderPreview();
      } else {
        shownPreview = null;
        disposeRenderer();
        renderHost.hidden = true;
        editorHost.hidden = false;
        renderEditor();
      }
    }

    function renderPreview() {
      disposeRenderer();
      var renderers = window.aiCliPreviewRenderers || {};
      var r = renderers[data.preview.kind];
      if (!r) { renderHost.textContent = 'No preview available for this file'; return; }
      renderer = r;
      var current = ++token;
      Promise.resolve(r.render(renderHost, data.preview, function () { return current !== token || disposed; }))
        .catch(function (error) {
          if (current !== token) return;
          renderHost.textContent = '';
          renderHost.appendChild(el('div', 'preview-error', error && error.message ? error.message : String(error)));
        });
    }

    function renderEditor() {
      var current = ++token;
      loadMonaco().then(function (monaco) {
        if (disposed || current !== token) return;
        if (data.theme) monaco.editor.setTheme(data.theme);
        var text = data.content || '';
        var language = (data.diff && data.diff.language) || (data.preview && data.preview.language) || 'plaintext';
        if (!editor) {
          editor = monaco.editor.create(editorHost, {
            automaticLayout: true,
            minimap: { enabled: false },
            fontSize: 13,
            scrollBeyondLastLine: false,
            scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8, useShadows: false },
          });
          editor.onDidChangeModelContent(function () {
            if (applying || locked()) return;
            clearTimeout(saveTimer);
            saveTimer = setTimeout(save, SAVE_DELAY_MS);
          });
          editor.onDidChangeCursorPosition(function (e) {
            var at = groupAt(e.position.lineNumber);
            if (at >= 0 && at !== groupIdx) { groupIdx = at; updateHunkNav(); }
          });
          editor.addAction({
            id: 'ai-cli-file-tab-save',
            label: 'Save file',
            keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS],
            run: function () { clearTimeout(saveTimer); save(); },
          });
        }
        editor.updateOptions({ readOnly: locked() });
        if (!model || model.getLanguageId() !== language) {
          if (model) model.dispose();
          applying = true;
          model = monaco.editor.createModel(text, language);
          editor.setModel(model);
          applying = false;
          synced = text;
        } else if (!dirty() && !conflictText && lf(model.getValue()) !== text) {
          setText(text);
        }
        renderDiff(monaco);
      }).catch(function (err) {
        message.hidden = false;
        message.textContent = 'Could not load the editor: ' + err.message;
      });
    }

    /** Replace the editor's text from the host, keeping the view where it was. */
    function setText(text) {
      var state = editor.saveViewState();
      applying = true;
      model.pushEditOperations([], [{ range: model.getFullModelRange(), text: text }], function () { return null; });
      applying = false;
      if (state) editor.restoreViewState(state);
      synced = text;
    }

    function save() {
      saveTimer = 0;
      if (!model || locked() || conflictText) return;
      var value = lf(model.getValue());
      if (value === synced) return;
      synced = value;
      post({ type: 'fileTabEdit', path: filePath, content: value });
    }

    /**
     * Same blocks as the diff editor's buttons: a block ends where groupId changes (a context line)
     * and on every added → removed transition.
     */
    function buildGroups(hunks) {
      var out = [];
      var cur = null;
      hunks.forEach(function (hunk) {
        var same = cur && cur.groupId === hunk.groupId && !(hunk.removedLines.length && cur.added > 0);
        if (!same) {
          cur = { groupId: hunk.groupId, modifiedStart: hunk.modifiedStart, added: 0 };
          out.push(cur);
        }
        cur.added += hunk.addedLines.length;
      });
      out.forEach(function (g) {
        g.startLine = Math.max(1, g.modifiedStart + 1);
        g.endLine = g.added > 0 ? g.modifiedStart + g.added : g.startLine;
      });
      return out;
    }

    function groupAt(line) {
      for (var i = 0; i < groups.length; i++) {
        if (line >= groups[i].startLine && line <= groups[i].endLine) return i;
      }
      return -1;
    }

    function updateHunkNav() {
      var total = groups.length;
      hunkNav.hidden = total === 0;
      hunkCounter.textContent = total ? ((groupIdx >= 0 ? groupIdx + 1 : '–') + ' / ' + total) : '';
      hunkPrev.disabled = total === 0;
      hunkNext.disabled = total === 0;
    }

    function gotoGroup(direction) {
      if (!editor || !groups.length) return;
      var total = groups.length;
      var at = groupIdx;
      if (at < 0) {
        // Not in a block yet: the next one below the cursor, or the last one above it.
        var line = (editor.getPosition() || { lineNumber: 1 }).lineNumber;
        var below = groups.findIndex(function (g) { return g.startLine > line; });
        if (direction > 0) at = below >= 0 ? below : 0;
        else at = below > 0 ? below - 1 : total - 1;
      } else {
        at = (at + direction + total) % total;
      }
      groupIdx = at;
      updateHunkNav();
      var target = groups[at].startLine;
      editor.setPosition({ lineNumber: target, column: 1 });
      editor.revealLineInCenter(target);
      editor.focus();
    }

    function navButton(iconPath, label, handler) {
      var b = document.createElement('button');
      b.type = 'button';
      b.title = label;
      b.setAttribute('aria-label', label);
      b.innerHTML = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + iconPath + '"></path></svg>';
      b.addEventListener('click', function (e) { e.stopPropagation(); handler(); });
      return b;
    }

    function resolveConflict(keep) {
      var incoming = conflictText;
      conflictText = null;
      conflictBar.hidden = true;
      if (!model || incoming === null) return;
      if (keep) {
        synced = incoming;
        save();
      } else {
        clearTimeout(saveTimer);
        setText(incoming);
      }
    }

    function renderDiff(monaco) {
      var hunks = mode === 'diff' && data.diff && !dirty() ? data.diff.hunks : [];
      groups = buildGroups(hunks);
      if (groupIdx >= groups.length) groupIdx = -1;
      updateHunkNav();
      var decos = [];
      hunks.forEach(function (hunk) {
        hunk.addedLines.forEach(function (added) {
          var line = added.modifiedLineIndex + 1;
          decos.push({
            range: new monaco.Range(line, 1, line, 1),
            options: { isWholeLine: true, className: 'aggregate-diff-added-line', linesDecorationsClassName: 'aggregate-diff-added-gutter' },
          });
        });
      });
      decorations = editor.deltaDecorations(decorations, decos);
      editor.changeViewZones(function (accessor) {
        zones.forEach(function (id) { accessor.removeZone(id); });
        zones = [];
        var fontInfo = editor.getOption(monaco.editor.EditorOption.fontInfo);
        hunks.forEach(function (hunk) {
          if (!hunk.removedLines.length) return;
          var dom = el('div', 'aggregate-diff-removed-zone');
          dom.style.lineHeight = fontInfo.lineHeight + 'px';
          dom.style.fontSize = fontInfo.fontSize + 'px';
          dom.style.fontFamily = fontInfo.fontFamily;
          hunk.removedLines.forEach(function (removed) {
            dom.appendChild(el('div', 'aggregate-diff-removed-line', removed.text));
          });
          zones.push(accessor.addZone({ afterLineNumber: Math.max(0, hunk.modifiedStart), heightInLines: hunk.removedLines.length, domNode: dom }));
        });
      });
    }

    return {
      path: filePath,
      setData: function (next) {
        if (disposed) return;
        if (next.error) {
          data = null;
          renderHost.hidden = true;
          editorHost.hidden = true;
          message.hidden = false;
          message.textContent = next.error;
          return;
        }
        var incoming = typeof next.content === 'string' ? next.content : null;
        // The file changed under edits that are not saved yet: keep both, let the user choose.
        if (model && dirty() && incoming !== null && incoming !== synced && incoming !== lf(model.getValue())) {
          conflictText = incoming;
          conflictBar.hidden = false;
          clearTimeout(saveTimer);
        }
        data = next;
        title.textContent = next.label || filePath;
        who.textContent = next.sessions && next.sessions.length ? next.sessions.join(', ') : '';
        who.title = who.textContent ? 'Changed by ' + who.textContent : '';
        show();
      },
      dispose: function () {
        disposed = true;
        token++;
        clearTimeout(saveTimer);
        if (dirty() && !locked() && !conflictText) save();
        document.removeEventListener('mousedown', onDocDown);
        disposeRenderer();
        if (editor) { try { editor.dispose(); } catch (_) {} }
        if (model) { try { model.dispose(); } catch (_) {} }
        root.remove();
      },
    };
  }

  window.aiCliFileTabs = { mount: mount };
})();
