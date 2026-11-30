/*
 * Syntax colours for iframes of the terminal webview (OMP tabs), from the Monaco
 * already used by the file preview. Monaco is loaded here, in the parent, on first use;
 * a same-origin iframe calls window.parent.aiCliColorize.lines(text, lang).
 *
 * lines() resolves the coloured HTML of each line (Monaco's colorize, with &nbsp; turned
 * back into spaces so long lines can wrap), or null when the language is unknown or
 * Monaco cannot load. Shares its loading promise with the file preview (window.__aiCliFileMonaco).
 */
(function () {
  'use strict';

  var LANG_ALIAS = { bash: 'shell', sh: 'shell', zsh: 'shell', py: 'python', js: 'javascript', ts: 'typescript', md: 'markdown', yml: 'yaml' };
  var EXT_LANG = {
    py: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', jsx: 'javascript',
    json: 'json', md: 'markdown', sh: 'shell', bash: 'shell', zsh: 'shell', yml: 'yaml', yaml: 'yaml', rs: 'rust', go: 'go',
    java: 'java', c: 'c', h: 'c', cpp: 'cpp', cs: 'csharp', rb: 'ruby', php: 'php', css: 'css', html: 'html', vue: 'html',
    sql: 'sql', toml: 'ini', ini: 'ini',
  };

  function langOfPath(p) {
    var ext = String(p || '').split('.').pop().toLowerCase();
    return EXT_LANG[ext] || '';
  }

  var loading = null;
  function loadMonaco() {
    if (window.monaco && window.monaco.editor) return Promise.resolve(window.monaco);
    if (window.__aiCliFileMonaco) return window.__aiCliFileMonaco;
    if (loading) return loading;
    var base = window.__AI_CLI_MONACO_BASE__;
    if (!base) return Promise.reject(new Error('no Monaco'));
    // marked / DOMPurify first: Monaco's AMD loader sets define.amd, and a UMD bundle loading
    // after it would register as a module instead of setting its global
    var libs = window.aiCliPreviewLibs;
    var before = libs ? Promise.all([libs.marked(), libs.purify()]).catch(function () {}) : Promise.resolve();
    loading = window.__aiCliFileMonaco = before.then(function () {
      return new Promise(function (resolve, reject) {
        var go = function () {
          window.require.config({ paths: { vs: base } });
          window.require(['vs/editor/editor.main'], function () { resolve(window.monaco); }, reject);
        };
        if (window.require && window.require.config) { go(); return; }
        var script = document.createElement('script');
        script.src = base + '/loader.js';
        script.onload = go;
        script.onerror = function () { reject(new Error('Could not load Monaco')); };
        document.head.appendChild(script);
      });
    });
    return loading;
  }

  var theme = '';
  /** colorize() paints with Monaco's current theme: follow the VS Code theme kind, unless a real editor owns it. */
  function themeMonaco(monaco) {
    if (document.querySelector('.monaco-editor')) return;
    var b = document.body.classList;
    var t = b.contains('vscode-high-contrast') ? 'hc-black' : b.contains('vscode-light') ? 'vs' : 'vs-dark';
    if (t !== theme) { monaco.editor.setTheme(t); theme = t; }
  }

  function lines(text, lang) {
    var key = String(lang || '').toLowerCase();
    var id = LANG_ALIAS[key] || key;
    text = String(text || '');
    if (!id || id === 'text' || id === 'plaintext' || text.length > 200000) return Promise.resolve(null);
    return loadMonaco().then(function (monaco) {
      themeMonaco(monaco);
      return monaco.editor.colorize(text, id, { tabSize: 4 });
    }).then(function (html) {
      if (!html) return null;
      var parts = String(html).replace(/&nbsp;|&#160;|\xa0/g, ' ').split(/<br\/?>/);
      // colorize ends with a <br>: drop the empty piece after it
      if (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
      return parts;
    }).catch(function () { return null; });
  }

  window.aiCliColorize = { lines: lines, langOfPath: langOfPath };
})();
