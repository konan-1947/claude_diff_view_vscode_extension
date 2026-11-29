(function () {
  'use strict';

  // OMP tabs: draws omp's TUI from the Tern Surface Protocol document the
  // host keeps (src/omp2/tspEngine.ts). The program owns all state: keys go to its PTY
  // as bytes, pointer actions go back as TSP events, and every change arrives as ops.
  // Regions: main (the transcript, scrolls), dock (composer and HUD, pinned at the
  // bottom) and layer (overlays, pickers, the settings sheet).

  const GAP = { none: '0', xs: '2px', sm: '4px', md: '8px', lg: '14px', xl: '20px' };
  const ICONS = {
    check: '✓', success: '✓', done: '✓', error: '✕', close: '✕', x: '✕', warning: '⚠', info: 'ℹ',
    chev: '⌄', 'chev-down': '⌄', 'chev-right': '›', copy: '⧉', rewind: '↶', model: '◆', cpu: '◆', skill: '✦',
    history: '⟲', settings: '⚙', gear: '⚙', keyboard: '⌨', download: '↓', lightbulb: '✧', eraser: '⌫',
    plan: '☰', tokens: '#', context: '◔', 'git-branch': '⑂', folder: '▸', 'scratch-folder': '▸', file: '▤',
    search: '⌕', trash: '🗑', tools: '⚒', signIn: '→', signOut: '←', compress: '⇲', list: '≡', sparkles: '✦',
    plugins: '⧉', appearance: '◐', interaction: '⌘', memory: '◎', files: '▤', shell: '❯', tasks: '☰', providers: '☁',
  };
  /**
   * Props omp sends that the view leaves alone on purpose (scripts/omp-tsp-probe.py --report
   * lists any other unread prop): p.targetKind (read by the engine for edit/write snapshots),
   * p.replayEpoch / p.liveOrigin / p.steps (omp's shell replay timeline), p.comment /
   * p.comments / p.edit (plan-review document editing, driven by omp's own keys).
   */
  /** omp spinner styles → frames (advanced every 100ms) */
  const SPINNER_FRAMES = {
    dots: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
    starburst: ['✶', '✸', '✹', '✺', '✹', '✷'],
    line: ['-', '\\', '|', '/'],
    arc: ['◜', '◠', '◝', '◞', '◡', '◟'],
    circle: ['◐', '◓', '◑', '◒'],
    pulse: ['·', '•', '●', '•'],
    braille: ['⣾', '⣽', '⣻', '⢿', '⡿', '⣟', '⣯', '⣷'],
  };
  /** Source language for a file path (Monaco ids), for code nodes without lang. */
  function langOfPath(p) {
    const ext = String(p || '').split('.').pop().toLowerCase();
    return ({ py: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', jsx: 'javascript',
      json: 'json', md: 'markdown', sh: 'shell', bash: 'shell', zsh: 'shell', yml: 'yaml', yaml: 'yaml', rs: 'rust', go: 'go',
      java: 'java', c: 'c', h: 'c', cpp: 'cpp', cs: 'csharp', rb: 'ruby', php: 'php', css: 'css', html: 'html', vue: 'html', sql: 'sql', toml: 'ini', ini: 'ini' })[ext] || '';
  }
  const LANG_ALIAS = { bash: 'shell', sh: 'shell', zsh: 'shell', py: 'python', js: 'javascript', ts: 'typescript', md: 'markdown', yml: 'yaml' };

  // Syntax colours come from Monaco (already used by the file preview), loaded on first use.
  let monacoLoading = null;
  function loadMonaco() {
    if (window.monaco && window.monaco.editor) return Promise.resolve(window.monaco);
    if (window.__aiCliFileMonaco) return window.__aiCliFileMonaco;
    if (monacoLoading) return monacoLoading;
    const base = window.__AI_CLI_MONACO_BASE__;
    if (!base) return Promise.reject(new Error('no Monaco'));
    // marked / DOMPurify first: Monaco's AMD loader sets define.amd, and a UMD bundle loading
    // after it would register as a module instead of setting its global
    const libs = window.aiCliPreviewLibs;
    const before = libs ? Promise.all([libs.marked(), libs.purify()]).catch(() => {}) : Promise.resolve();
    monacoLoading = window.__aiCliFileMonaco = before.then(() => new Promise((resolve, reject) => {
      const go = () => {
        window.require.config({ paths: { vs: base } });
        window.require(['vs/editor/editor.main'], () => resolve(window.monaco), reject);
      };
      if (window.require && window.require.config) { go(); return; }
      const script = document.createElement('script');
      script.src = base + '/loader.js';
      script.onload = go;
      script.onerror = () => reject(new Error('Could not load Monaco'));
      document.head.appendChild(script);
    }));
    return monacoLoading;
  }
  let monacoTheme = '';
  /** colorize() paints with Monaco's current theme: follow the VS Code theme kind (diffs and code alike),
   *  unless a real editor in this webview owns the theme. */
  function themeMonaco(monaco) {
    if (document.querySelector('.monaco-editor')) return;
    const b = document.body.classList;
    const t = b.contains('vscode-high-contrast') ? 'hc-black' : b.contains('vscode-light') ? 'vs' : 'vs-dark';
    if (t !== monacoTheme) { monaco.editor.setTheme(t); monacoTheme = t; }
  }
  /** Replaces a <pre>'s text with Monaco-coloured lines (numbered when asked). */
  function colorize(pre, text, lang, numbers) {
    const id = LANG_ALIAS[String(lang || '').toLowerCase()] || String(lang || '').toLowerCase();
    if (numbers) {
      // the gutter is drawn even without colours
      pre.textContent = '';
      text.split('\n').forEach((line, i) => { const l = document.createElement('span'); l.className = 'ln'; l.dataset.n = String(i + 1); l.textContent = line + '\n'; pre.appendChild(l); });
    }
    if (!id || id === 'text' || id === 'plaintext' || text.length > 200000) return;
    loadMonaco().then((monaco) => {
      themeMonaco(monaco);
      return monaco.editor.colorize(text, id, { tabSize: 4 });
    }).then((html) => {
      if (!html || !pre.isConnected) return;
      // colorize writes spaces as &nbsp;, which leaves no wrap point: lines would break mid-word
      const lines = nbspToSpace(html).split(/<br\/?>/);
      pre.textContent = '';
      lines.forEach((lineHtml, i) => {
        if (i === lines.length - 1 && !lineHtml) return;
        const l = document.createElement('span');
        l.className = numbers ? 'ln' : 'cl';
        if (numbers) l.dataset.n = String(i + 1);
        l.innerHTML = lineHtml;
        l.appendChild(document.createTextNode('\n'));
        pre.appendChild(l);
      });
    }).catch(() => {});
  }

  function nbspToSpace(html) { return String(html || '').replace(/&nbsp;|&#160;|\u00a0/g, ' '); }

  /** Diff rows coloured by the file's language: the code after each +/-/space prefix, @@ lines left as they are. */
  function colorizeDiff(rowEls, lines, lang) {
    const id = LANG_ALIAS[lang] || lang;
    if (!id || lines.length > 4000) return;
    const code = lines.map((l) => (l.startsWith('@@') ? '' : l.slice(1))).join('\n');
    loadMonaco().then((monaco) => { themeMonaco(monaco); return monaco.editor.colorize(code, id, { tabSize: 4 }); }).then((html) => {
      const parts = nbspToSpace(String(html || '')).split(/<br\/?>/);
      rowEls.forEach((row, i) => {
        if (!row.isConnected || lines[i].startsWith('@@') || parts[i] == null) return;
        row.textContent = lines[i].charAt(0) || ' ';
        const span = document.createElement('span');
        span.innerHTML = parts[i];
        row.appendChild(span);
      });
    }).catch(() => {});
  }

  const STATUS_GLYPH = { pending: '○', active: '◐', in_progress: '◐', running: '◐', done: '✓', completed: '✓', success: '✓', error: '✕', failed: '✕', abandoned: '⊘', blocked: '⚠', aborted: '⊘' };

  function h(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  // Spans: a string, or [{ t, s?, href? }]; s holds space-separated style tokens.
  function spans(value, cls) {
    const out = h('span', cls || '');
    if (value == null) return out;
    if (typeof value === 'string' || typeof value === 'number') { out.textContent = String(value); return out; }
    if (!Array.isArray(value)) return out;
    for (const sp of value) {
      if (sp == null) continue;
      if (typeof sp === 'string') { out.appendChild(document.createTextNode(sp)); continue; }
      const tokens = String(sp.s || '').split(/\s+/).filter(Boolean);
      // Nerd-font glyphs (s: icon) need a font this webview does not have.
      if (tokens.includes('icon')) continue;
      const el = h(sp.href ? 'a' : 'span', tokens.map((t) => 'ts-' + t).join(' '), String(sp.t ?? ''));
      if (tokens.includes('key')) el.className += ' tsp-kbd';
      if (sp.href) { el.title = sp.href; el.dataset.href = sp.href; el.classList.add('tsp-link'); }
      out.appendChild(el);
    }
    return out;
  }

  function plainText(value) {
    if (value == null) return '';
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (Array.isArray(value)) return value.map((sp) => (typeof sp === 'string' ? sp : sp && sp.t != null ? String(sp.t) : '')).join('');
    return '';
  }

  /** omp icon names → codicons (codicon.css is loaded by the terminal webview); ICONS is the fallback. */
  const CODICONS = {
    check: 'check', success: 'pass', done: 'check', error: 'error', close: 'close', x: 'close',
    'x-circle': 'error', warning: 'warning', info: 'info', chev: 'chevron-down', 'chev-down': 'chevron-down',
    'chev-right': 'chevron-right', 'chev-up': 'chevron-up', copy: 'copy', rewind: 'discard', model: 'sparkle',
    cpu: 'chip', skill: 'mortar-board', history: 'history', settings: 'settings-gear', gear: 'gear',
    keyboard: 'keyboard', download: 'cloud-download', lightbulb: 'lightbulb', eraser: 'clear-all',
    plan: 'checklist', tokens: 'symbol-numeric', context: 'pie-chart', 'context.compaction': 'fold',
    'git-branch': 'git-branch', branch: 'git-branch', folder: 'folder', 'scratch-folder': 'folder', file: 'file',
    search: 'search', trash: 'trash', tools: 'tools', signIn: 'sign-in', signOut: 'sign-out', compress: 'fold',
    list: 'list-unordered', sparkles: 'sparkle', plugins: 'extensions', extension: 'extensions',
    appearance: 'color-mode', interaction: 'symbol-event', memory: 'database', files: 'files', shell: 'terminal',
    bash: 'terminal', tasks: 'tasklist', providers: 'cloud', restart: 'debug-restart', loop: 'sync', fast: 'zap',
    wave: 'pulse', gauge: 'dashboard', prompt: 'comment', agents: 'organization', compass: 'compass',
    globe: 'globe', edit: 'edit', pencil: 'edit', swap: 'arrow-swap', task: 'hubot', cart: 'package',
    goal: 'target', stethoscope: 'debug-alt', shield: 'shield', handoff: 'arrow-right', pin: 'pin', rule: 'law',
    action: 'play', clipboard: 'clippy', todo: 'checklist', advisor: 'comment-discussion', refresh: 'refresh',
    read: 'eye', folderMove: 'file-symlink-directory', pause: 'debug-pause', mcp: 'plug', stats: 'graph',
    export: 'export', tree: 'list-tree', inbox: 'inbox', computer: 'device-desktop', share: 'live-share',
    vibrate: 'bell', users: 'organization', prewalk: 'debug-step-over', plus: 'add', session: 'symbol-namespace',
    jobs: 'server-process', question: 'question', host: 'server', news: 'megaphone', package: 'package',
    expand: 'expand-all', write: 'new-file', eval: 'debug-console', stop: 'debug-stop', bug: 'bug',
    folderPlus: 'new-folder', folderMinus: 'remove', voice: 'mic', user: 'account', box: 'package',
    ask: 'question', broadcast: 'broadcast', rocket: 'rocket', redo: 'redo', hammer: 'tools',
    power: 'debug-disconnect', 'corner-down-right': 'reply', message: 'comment', wrench: 'tools',
    brain: 'lightbulb-sparkle', type: 'text-size', commit: 'git-commit', wand: 'wand', provider: 'cloud',
    lock: 'lock', key: 'key', link: 'link', mail: 'mail', star: 'star-empty', bell: 'bell', home: 'home',
    calendar: 'calendar', clock: 'clock', timer: 'watch', image: 'file-media', code: 'code', terminal: 'terminal',
    diff: 'diff', github: 'github', cloud: 'cloud', run: 'run', play: 'play', filter: 'filter',
    sort: 'list-ordered', more: 'ellipsis', menu: 'menu',
  };

  function icon(name) {
    const s = String(name || '');
    const base = s.split(/[.:]/)[0];
    const codicon = CODICONS[s] || CODICONS[base];
    if (codicon && document.querySelector('link[data-codicons]')) {
      const el = h('span', 'tsp-icon codicon codicon-' + codicon);
      el.dataset.name = s;
      return el;
    }
    const el = h('span', 'tsp-icon');
    el.textContent = ICONS[s] || ICONS[base] || '•';
    el.dataset.name = s;
    return el;
  }

  // ANSI SGR (colour, bold, dim, italic, underline) → spans; other escapes dropped.
  const ANSI16 = ['#000000', '#cd3131', '#0dbc79', '#e5e510', '#2472c8', '#bc3fbc', '#11a8cd', '#e5e5e5',
    '#666666', '#f14c4c', '#23d18b', '#f5f543', '#3b8eea', '#d670d6', '#29b8db', '#ffffff'];
  function ansi256(n) {
    if (n < 16) return ANSI16[n];
    if (n >= 232) { const v = 8 + (n - 232) * 10; return 'rgb(' + v + ',' + v + ',' + v + ')'; }
    const i = n - 16;
    const c = (x) => (x ? 55 + x * 40 : 0);
    return 'rgb(' + c(Math.floor(i / 36)) + ',' + c(Math.floor(i / 6) % 6) + ',' + c(i % 6) + ')';
  }
  function ansiFragment(text) {
    const frag = document.createDocumentFragment();
    const src = String(text || '').replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '');
    const re = /\x1b\[([0-9;:]*)([@-~])/g;
    let st = {};
    let last = 0;
    const flush = (chunk) => {
      if (!chunk) return;
      const clean = chunk.replace(/\x1b[@-_]/g, '');
      if (!st.fg && !st.bg && !st.b && !st.d && !st.i && !st.u) { frag.appendChild(document.createTextNode(clean)); return; }
      const s = document.createElement('span');
      s.textContent = clean;
      if (st.fg) s.style.color = st.fg;
      if (st.bg) s.style.background = st.bg;
      if (st.b) s.style.fontWeight = '600';
      if (st.d) s.style.opacity = '0.65';
      if (st.i) s.style.fontStyle = 'italic';
      if (st.u) s.style.textDecoration = 'underline';
      frag.appendChild(s);
    };
    let m;
    while ((m = re.exec(src))) {
      flush(src.slice(last, m.index));
      last = re.lastIndex;
      if (m[2] !== 'm') continue;
      const codes = (m[1] || '0').split(/[;:]/).map((x) => Number(x) || 0);
      for (let i = 0; i < codes.length; i++) {
        const c = codes[i];
        if (c === 0) st = {};
        else if (c === 1) st.b = true;
        else if (c === 2) st.d = true;
        else if (c === 3) st.i = true;
        else if (c === 4) st.u = true;
        else if (c === 22) { st.b = false; st.d = false; }
        else if (c === 23) st.i = false;
        else if (c === 24) st.u = false;
        else if (c >= 30 && c <= 37) st.fg = ANSI16[c - 30];
        else if (c >= 90 && c <= 97) st.fg = ANSI16[c - 82];
        else if (c >= 40 && c <= 47) st.bg = ANSI16[c - 40];
        else if (c >= 100 && c <= 107) st.bg = ANSI16[c - 92];
        else if (c === 39) st.fg = null;
        else if (c === 49) st.bg = null;
        else if (c === 38 || c === 48) {
          const key = c === 38 ? 'fg' : 'bg';
          if (codes[i + 1] === 5) { st[key] = ansi256(codes[i + 2] || 0); i += 2; }
          else if (codes[i + 1] === 2) { st[key] = 'rgb(' + (codes[i + 2] || 0) + ',' + (codes[i + 3] || 0) + ',' + (codes[i + 4] || 0) + ')'; i += 4; }
        }
      }
    }
    flush(src.slice(last));
    return frag;
  }

  // Markdown through the preview module's lazily loaded marked + DOMPurify (preview/libs.js).
  let mdLib = null;
  let mdLoading = null;
  function renderMarkdown(el, text, onReady) {
    if (mdLib) {
      el.innerHTML = mdLib.purify.sanitize(mdLib.marked.parse(String(text || ''), { gfm: true, breaks: false }));
      return;
    }
    el.textContent = String(text || '');
    el.classList.add('tsp-pre');
    const libs = window.aiCliPreviewLibs;
    if (!libs) return;
    if (!mdLoading) {
      mdLoading = Promise.all([libs.marked(), libs.purify()]).then(([marked, purify]) => { mdLib = { marked, purify }; });
    }
    mdLoading.then(onReady, () => {});
  }

  function create(opts) {
    const id = opts.id;
    const root = h('div', 'tsp-root');
    const mainEl = h('div', 'tsp-main');
    const dockEl = h('div', 'tsp-dock');
    const layerEl = h('div', 'tsp-layer');
    const notice = h('div', 'tsp-notice');
    notice.hidden = true;
    // The keys reach omp through this field; it also takes IME composition and paste.
    const keys = document.createElement('textarea');
    keys.className = 'tsp-keys';
    keys.setAttribute('aria-label', 'omp input');
    keys.spellcheck = false;
    root.append(mainEl, dockEl, layerEl, notice, keys);

    let sf = null;
    let nodes = new Map(); // id -> { id, k, p, c: [], parent, el, box }
    let focusId = null;
    const blobs = new Map();
    let exited = false;
    let stick = true;
    // Toasts stay in omp's document after their ttl: the terminal hides them. id -> first seen (ms).
    const toastSeen = new Map();

    const send = (data) => { if (!exited) opts.onInput(data); };
    const event = (ev) => { if (!exited) opts.onEvent(ev); };

    // ---- document -------------------------------------------------------------

    function regionEl(name) {
      return name === 'main' ? mainEl : name === 'dock' ? dockEl : name === 'layer' ? layerEl : null;
    }

    function addTree(raw, parent) {
      const n = { id: raw.id, k: raw.k, p: Object.assign({}, raw.p || {}), c: (raw.c || []).map((c) => c.id), parent, el: null, box: null };
      nodes.set(n.id, n);
      (raw.c || []).forEach((c) => addTree(c, n.id));
      return n;
    }

    function containerOf(parentId) {
      const region = regionEl(parentId);
      if (region) return region;
      const p = nodes.get(parentId);
      return p ? p.box : null;
    }

    function ensureEl(n) {
      if (!n.el) build(n);
      return n.el;
    }

    // Builds n.el; children keep their elements and move into the new box.
    function build(n) {
      const old = n.el;
      const r = render(n);
      n.el = r.el;
      n.box = r.box || null;
      n.headBox = r.headBox || null;
      n.headChild = r.headChild || null;
      n.el.dataset.id = n.id;
      if (n.p.role) n.el.dataset.role = n.p.role;
      if (n.p.hidden) n.el.style.display = 'none';
      if (n.p.title && !n.el.title && typeof n.p.title === 'string') n.el.title = n.p.title;
      if (n.p.grow) n.el.style.flexGrow = String(n.p.grow);
      if (n.p.shrink != null) n.el.style.flexShrink = String(n.p.shrink);
      // a row omp lets shrink clips what no longer fits instead of drawing it over its neighbours
      if (n.p.shrink && n.k === 'row') n.el.style.overflow = 'hidden';
      if (n.p.min && typeof n.p.min === 'object') {
        const u = (v) => (typeof v === 'number' ? v + 'px' : String(v));
        if (n.p.min.w != null) n.el.style.minWidth = u(n.p.min.w);
        if (n.p.min.h != null) n.el.style.minHeight = u(n.p.min.h);
      }
      if (n.p.aria) n.el.setAttribute('aria-label', String(n.p.aria));
      if (n.enter) { n.enter = false; n.el.classList.add('tsp-enter'); }
      // folded: omp shrinks this (the composer while a question is open)
      if (n.p.folded) n.el.classList.add('tsp-folded');
      if (n.k === 'editor' || n.k === 'input') {
        if (n.p.sendable === false) n.el.dataset.sendable = 'false';
        if (n.p.maxLines > 0) n.el.style.maxHeight = 'calc(' + n.p.maxLines + ' * var(--cs-line-height, 1.45em))';
      }
      if (n.p.tone) n.el.classList.add('tone-' + n.p.tone);
      if (n.id === focusId) n.el.classList.add('tsp-focus');
      bindActions(n);
      if (n.box) {
        for (const cid of n.c) {
          const child = nodes.get(cid);
          if (!child) continue;
          // Items draw their selection from the list's props: redraw them with it.
          if (n.k === 'list') build(child);
          (n.headBox && cid === n.headChild ? n.headBox : n.box).appendChild(ensureEl(child));
        }
      }
      if (old && old.parentNode) old.parentNode.replaceChild(n.el, old);
    }

    function rebuild(id) {
      const n = nodes.get(id);
      if (n && n.el) build(n);
    }

    function place(n) {
      const parent = nodes.get(n.parent);
      if (parent && parent.headBox && parent.headChild === n.id) { parent.headBox.appendChild(ensureEl(n)); return; }
      const box = containerOf(n.parent);
      if (!box) return;
      const el = ensureEl(n);
      const siblings = n.parent && nodes.get(n.parent) ? nodes.get(n.parent).c : (regionChildren[n.parent] || []);
      const idx = siblings.indexOf(n.id);
      let before = null;
      for (let i = idx + 1; i < siblings.length; i++) {
        const s = nodes.get(siblings[i]);
        if (s && s.el && s.el.parentNode === box) { before = s.el; break; }
      }
      box.insertBefore(el, before);
    }

    // main / dock / layer are children of the surface; their own nodes are plain cols.
    const regionChildren = {};

    function removeTree(id) {
      const n = nodes.get(id);
      if (!n) return;
      n.c.forEach(removeTree);
      nodes.delete(id);
    }

    function applyOp(op) {
      const verb = op[0];
      const id = op[1];
      switch (verb) {
        case 'add': {
          const parent = op[2];
          const before = op[3];
          const raw = op[4];
          if (!raw) return;
          if (nodes.has(raw.id)) del(raw.id);
          if (raw.id === 'main' || raw.id === 'dock' || raw.id === 'layer') {
            // A region root: its children draw straight into the region element.
            const n = addTree(raw, parent);
            n.el = regionEl(raw.id);
            n.box = n.el;
            n.c.forEach((cid) => { const child = nodes.get(cid); if (child) n.box.appendChild(ensureEl(child)); });
            return;
          }
          const n = addTree(raw, parent);
          // motionKey / transition: animate a node that appears (not on reset or rebuild)
          if (raw.p && (raw.p.motionKey != null || raw.p.transition)) n.enter = true;
          const p = nodes.get(parent);
          if (p) {
            const at = before == null ? -1 : p.c.indexOf(before);
            if (at < 0) p.c.push(n.id); else p.c.splice(at, 0, n.id);
            if (p.box) place(n);
            else if (p.el) rebuild(p.id);
          }
          return;
        }
        case 'set': {
          const n = nodes.get(id);
          if (!n) return;
          const props = op[2] || {};
          for (const key of Object.keys(props)) {
            if (props[key] === null) delete n.p[key];
            else n.p[key] = props[key];
          }
          if (n.el && regionEl(id) !== n.el) rebuild(id);
          return;
        }
        case 'del':
          del(id);
          return;
        case 'text': {
          const n = nodes.get(id);
          if (!n) return;
          n.p.text = op[2] === 'append' ? String(n.p.text ?? '') + String(op[3] ?? '') : String(op[3] ?? '');
          rebuild(id);
          return;
        }
        case 'splice': {
          const n = nodes.get(id);
          if (!n) return;
          const s = String(n.p.text ?? '');
          n.p.text = s.slice(0, op[2]) + String(op[4] ?? '') + s.slice(op[2] + op[3]);
          rebuild(id);
          return;
        }
        case 'move': {
          const n = nodes.get(id);
          const p = nodes.get(op[2]);
          if (!n || !p) return;
          const old = nodes.get(n.parent);
          if (old) old.c = old.c.filter((c) => c !== id);
          n.parent = op[2];
          const at = op[3] == null ? -1 : p.c.indexOf(op[3]);
          if (at < 0) p.c.push(id); else p.c.splice(at, 0, id);
          if (p.box) place(n);
          return;
        }
        case 'focus': {
          const prev = focusId && nodes.get(focusId);
          focusId = id || null;
          if (prev && prev.el) rebuild(prev.id);
          if (focusId) rebuild(focusId);
          return;
        }
        case 'reveal': {
          const n = nodes.get(id);
          if (n && n.el && !mainEl.contains(n.el)) {
            try { n.el.scrollIntoView({ block: 'nearest' }); } catch (_) {}
          }
          return;
        }
        default:
          // settle: omp is done changing a subtree for now (a stream ends with set stream:false
          // anyway, so it needs nothing here); scroll: the view keeps its own scroll position
          return;
      }
    }

    function del(id) {
      const n = nodes.get(id);
      if (!n) return;
      const p = nodes.get(n.parent);
      if (p) p.c = p.c.filter((c) => c !== id);
      if (n.el && !regionEl(id)) n.el.remove();
      removeTree(id);
    }

    // ---- rendering -------------------------------------------------------------

    function bindActions(n) {
      const actions = n.p.actions;
      if (!actions || typeof actions !== 'object' || n.k === 'item' || n.k === 'picker' || n.k === 'prefs') return;
      if (actions.click) {
        n.el.classList.add('tsp-act');
        n.el.addEventListener('click', (e) => { e.stopPropagation(); runAction(n, actions.click, e); });
      }
      if (actions.dblclick) {
        n.el.addEventListener('dblclick', (e) => { e.stopPropagation(); runAction(n, actions.dblclick, e); });
      }
      // hold: the actions omp offers on a long press ([{id, label, icon}]), here on right-click
      if (Array.isArray(actions.hold) && actions.hold.length) {
        n.el.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          showHoldMenu(n, actions.hold, e.clientX, e.clientY);
        });
      }
    }

    let holdMenu = null;
    function closeHoldMenu() { if (holdMenu) { holdMenu.remove(); holdMenu = null; } }
    function showHoldMenu(n, items, x, y) {
      closeHoldMenu();
      const list = h('div', 'tsp-menu-list tsp-hold-menu');
      for (const it of items) {
        if (!it || !it.id) continue;
        const row = h('div', 'tsp-menu-item' + (it.disabled ? ' off' : ''));
        const line = h('span', 'lbl');
        if (it.icon) line.appendChild(icon(it.icon));
        line.appendChild(spans(it.label || it.id));
        row.appendChild(line);
        if (!it.disabled) row.addEventListener('click', (e) => { e.stopPropagation(); closeHoldMenu(); runAction(n, it.id, e); });
        list.appendChild(row);
      }
      const r = root.getBoundingClientRect();
      list.style.left = Math.max(4, x - r.left) + 'px';
      list.style.top = Math.max(4, y - r.top) + 'px';
      list.style.bottom = 'auto';
      root.appendChild(list);
      holdMenu = list;
      // keep it inside the view
      requestAnimationFrame(() => {
        const b = list.getBoundingClientRect();
        if (b.right > r.right) list.style.left = Math.max(4, r.width - b.width - 4) + 'px';
        if (b.bottom > r.bottom) list.style.top = Math.max(4, r.height - b.height - 4) + 'px';
      });
    }
    document.addEventListener('mousedown', (e) => { if (holdMenu && !holdMenu.contains(e.target)) closeHoldMenu(); });
    document.addEventListener('keydown', (e) => { if (holdMenu && e.key === 'Escape') { e.stopPropagation(); closeHoldMenu(); } }, true);

    /** omp key names ("escape", "enter", "alt") as shown on keys */
    function keyLabel(k) {
      const map = { escape: 'esc', enter: '⏎', return: '⏎', up: '↑', down: '↓', left: '←', right: '→', tab: '⇥', shift: '⇧', backspace: '⌫', space: '␣' };
      const s = String(k);
      return map[s.toLowerCase()] || (s.length === 1 ? s : s.charAt(0).toUpperCase() + s.slice(1));
    }

    // Links (spans with href, tool targets): the host opens files in the editor and URLs outside.
    root.addEventListener('click', (e) => {
      const a = e.target && e.target.closest ? e.target.closest('[data-href]') : null;
      if (!a || !opts.onOpen) return;
      e.preventDefault();
      e.stopPropagation();
      opts.onOpen(a.dataset.href);
    }, true);

    function mods(e) {
      const m = [];
      if (e && e.shiftKey) m.push('shift');
      if (e && e.ctrlKey) m.push('ctrl');
      if (e && e.altKey) m.push('alt');
      if (e && e.metaKey) m.push('meta');
      return m.length ? m : undefined;
    }

    function runAction(n, act, e) {
      if (act === 'toggle') { toggle(n); return; }
      if (act === 'copy') { navigator.clipboard.writeText(n.el.innerText || '').catch(() => {}); return; }
      if (act === 'open') { if (n.p.href && opts.onOpen) opts.onOpen(String(n.p.href)); return; }
      if (act === 'zoom') return;
      if (act === 'select' || act === 'activate') { event({ ev: act, id: n.id, item: n.id }); return; }
      const eq = String(act).indexOf('=');
      const ev = { ev: 'action', id: n.id, act: eq >= 0 ? act.slice(0, eq) : act };
      if (eq >= 0) ev.value = act.slice(eq + 1);
      const m = mods(e);
      if (m) ev.mods = m;
      event(ev);
    }

    function toggle(n) {
      n.p.collapsed = !n.p.collapsed;
      rebuild(n.id);
      const ev = { ev: 'toggle', id: n.id, collapsed: !!n.p.collapsed };
      if (n.p.key) ev.key = n.p.key;
      event(ev);
    }

    function flex(el, p, dir) {
      el.style.display = 'flex';
      el.style.flexDirection = dir;
      el.style.gap = GAP[p.gap] ?? (dir === 'row' ? '6px' : '4px');
      if (p.align) el.style.alignItems = p.align === 'start' ? 'flex-start' : p.align === 'end' ? 'flex-end' : p.align;
      if (p.justify) el.style.justifyContent = p.justify === 'start' ? 'flex-start' : p.justify === 'end' ? 'flex-end' : p.justify === 'between' ? 'space-between' : p.justify;
      // TSP rows stay on one line unless omp asks for wrap: true (chips, toolbars)
      if (dir === 'row') el.style.flexWrap = p.wrap === true ? 'wrap' : 'nowrap';
    }

    function textBlock(cls, text, p, ansi) {
      const el = h('pre', cls);
      if (ansi) el.appendChild(ansiFragment(text));
      else el.textContent = text;
      clip(el, p);
      return el;
    }

    /** preview.lines: show that many lines, the rest on click. */
    function clip(el, p) {
      if (!(p && p.preview && p.preview.lines)) return;
      el.style.maxHeight = (p.preview.lines * 1.45 + 0.6) + 'em';
      el.classList.add('tsp-clip');
      el.title = 'Click to show all';
      el.addEventListener('click', () => el.classList.toggle('tsp-clip-open'));
    }

    function statusGlyph(status) {
      const s = String(status || '');
      if (s === 'running' || s === 'pending') return h('span', 'tsp-spin');
      return h('span', 'tsp-st st-' + s, STATUS_GLYPH[s] || '');
    }

    function render(n) {
      const p = n.p;
      switch (n.k) {
        case 'col': case 'block': case 'scroll': {
          const el = h('div', 'tsp-col');
          flex(el, p, 'column');
          return { el, box: el };
        }
        case 'row': {
          const el = h('div', 'tsp-row');
          flex(el, p, 'row');
          return { el, box: el };
        }
        case 'spacer': {
          const el = h('div', 'tsp-spacer');
          if (!p.grow) el.style.height = p.size === 'lg' ? '14px' : p.size === 'md' ? '8px' : '4px';
          return { el };
        }
        case 'rule': {
          const el = h('div', 'tsp-rule');
          if (p.text || p.label) el.appendChild(spans(p.text || p.label));
          return { el };
        }
        case 'card': case 'section': case 'message': {
          const el = h('div', 'tsp-' + (n.k === 'section' ? 'section' : 'card'));
          // head: spans, or the id of a child node drawn as the header (thinking sections).
          const headChild = typeof p.head === 'string' && n.c.includes(p.head) ? p.head : null;
          let headBox = null;
          if (p.head) {
            const head = h('div', 'tsp-card-head');
            if (p.icon) head.appendChild(icon(p.icon));
            if (headChild) headBox = head;
            else head.appendChild(spans(p.head));
            if (p.status) head.appendChild(statusGlyph(p.status));
            if (p.collapsible || n.k === 'section') {
              head.classList.add('tsp-act');
              head.addEventListener('click', () => toggle(n));
            }
            el.appendChild(head);
          }
          const box = h('div', 'tsp-card-body');
          flex(box, p, 'column');
          if (p.collapsed) box.style.display = 'none';
          el.appendChild(box);
          return { el, box, headBox, headChild };
        }
        case 'overlay': {
          const el = h('div', 'tsp-overlay');
          const anchor = p.anchor;
          el.classList.add(anchor && typeof anchor === 'object' ? 'anchored' : 'centered');
          if (p.modal) el.classList.add('modal');
          if (p.size) el.classList.add('sz-' + p.size);
          const panel = h('div', 'tsp-overlay-panel');
          if (p.head) panel.appendChild(spans(p.head, 'tsp-overlay-head'));
          const box = h('div', 'tsp-overlay-body');
          flex(box, p, 'column');
          panel.appendChild(box);
          el.appendChild(panel);
          return { el, box };
        }
        case 'text': case 'shimmer': {
          const el = h('span', 'tsp-text' + (n.k === 'shimmer' ? ' tsp-shimmer' : ''));
          if (p.spans) el.appendChild(spans(p.spans));
          else el.textContent = String(p.text ?? '');
          if (p.wrap === 'none' || p.truncate) el.classList.add('tsp-nowrap');
          // Text laid out in columns with runs of spaces (omp's /mcp help) only lines up in a monospace font
          if (/\n/.test(el.textContent) && /\S {3,}\S/.test(el.textContent)) el.classList.add('tsp-aligned');
          // lines: clamp to that many lines
          if (p.lines > 0 && p.wrap !== 'none') { el.classList.add('tsp-clamp'); el.style.webkitLineClamp = String(p.lines); }
          // shimmer palette: low / mid / high style tokens of the moving highlight
          if (n.k === 'shimmer' && p.palette) {
            const tok = (t) => 'var(--tsp-tok-' + String(t || 'muted') + ', currentColor)';
            el.style.setProperty('--shim-low', tok(p.palette.low));
            el.style.setProperty('--shim-mid', tok(p.palette.mid));
            el.style.setProperty('--shim-high', tok(p.palette.high));
            el.classList.add('tsp-shimmer-pal');
          }
          return { el };
        }
        case 'md': {
          const el = h('div', 'tsp-md' + (p.stream ? ' streaming' : ''));
          renderMarkdown(el, p.text, () => rebuild(n.id));
          return { el };
        }
        case 'code': {
          const el = h('div', 'tsp-code' + (p.numbers ? ' numbered' : ''));
          if (p.path) el.appendChild(h('div', 'tsp-code-path', p.path));
          const text = String(p.text ?? '');
          const pre = textBlock('tsp-pre', text, p);
          if (p.numbers) pre.style.setProperty('--gutter', String(String(text.split('\n').length).length + 1) + 'ch');
          el.appendChild(pre);
          colorize(pre, text, p.lang || langOfPath(p.path), !!p.numbers);
          return { el };
        }
        case 'ansi': {
          const el = textBlock('tsp-pre tsp-ansi', String(p.text ?? ''), p, true);
          // follow: a growing output shows its end (also inside the clipped preview)
          if (p.follow) requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
          return { el };
        }
        case 'rows': {
          // Lines omp painted itself (a kind this view does not announce): plain terminal rows.
          const lines = Array.isArray(p.lines) ? p.lines : Array.isArray(p.rows) ? p.rows : [String(p.text ?? '')];
          return { el: textBlock('tsp-rows', lines.join('\n'), null, true) };
        }
        case 'shell': {
          // A shell command as omp parsed it: rows of styled segments (cmd, arg, str, op…).
          const pres = p.presentation || {};
          const rows = Array.isArray(pres.rows) ? pres.rows : [];
          const el = h('pre', 'tsp-pre tsp-shell');
          if (!rows.length) el.textContent = String(p.text ?? '');
          rows.forEach((row, i) => {
            if (i) el.appendChild(document.createTextNode('\n'));
            if (row.depth) el.appendChild(document.createTextNode('  '.repeat(row.depth)));
            for (const seg of row.segments || []) el.appendChild(h('span', 'sh-' + String(seg.style || 'text'), String(seg.text ?? '')));
          });
          clip(el, p);
          return { el };
        }
        case 'diff': {
          const el = h('div', 'tsp-diff');
          if (p.path) el.appendChild(h('div', 'tsp-code-path', p.path));
          const pre = h('pre', 'tsp-pre');
          const lines = [];
          if (Array.isArray(p.hunks)) {
            for (const hunk of p.hunks) {
              lines.push('@@ -' + (hunk.oldStart ?? '') + ' +' + (hunk.newStart ?? '') + ' @@');
              (hunk.lines || []).forEach((l) => lines.push(l));
            }
          } else if (p.text) lines.push(...String(p.text).split('\n'));
          const rowEls = [];
          const cls = (l) => (l.startsWith('+') ? 'd-add' : l.startsWith('-') ? 'd-del' : l.startsWith('@@') ? 'd-hunk' : 'd-ctx');
          if (p.wrap === false) el.classList.add('d-nowrap');
          if (p.mode === 'split') {
            // split: old on the left, new on the right; a run of - lines pairs with the + run after it
            el.classList.add('d-split');
            const cells = [];
            const cell = (l, side) => {
              const c = h('div', (l == null ? 'd-empty' : cls(l)) + ' d-' + side, l == null ? ' ' : (l || ' '));
              pre.appendChild(c);
              if (l != null) cells.push([c, l]);
            };
            for (let i = 0; i < lines.length;) {
              const l = lines[i];
              if (l.startsWith('@@')) { const r = h('div', 'd-hunk d-full', l); pre.appendChild(r); i++; continue; }
              if (l.startsWith('-') || l.startsWith('+')) {
                const dels = [], adds = [];
                while (i < lines.length && lines[i].startsWith('-')) dels.push(lines[i++]);
                while (i < lines.length && lines[i].startsWith('+')) adds.push(lines[i++]);
                for (let k = 0; k < Math.max(dels.length, adds.length); k++) { cell(dels[k], 'old'); cell(adds[k], 'new'); }
                continue;
              }
              cell(l, 'old'); cell(l, 'new'); i++;
            }
            el.appendChild(pre);
            colorizeDiff(cells.map((c) => c[0]), cells.map((c) => c[1]), langOfPath(p.path));
            return { el };
          }
          for (const l of lines) {
            const row = h('div', cls(l), l || ' ');
            pre.appendChild(row);
            rowEls.push(row);
          }
          el.appendChild(pre);
          colorizeDiff(rowEls, lines, langOfPath(p.path));
          return { el };
        }
        case 'icon':
          return { el: icon(p.name) };
        case 'image': {
          if (p.blob && blobs.has(p.blob)) {
            const b = blobs.get(p.blob);
            const img = document.createElement('img');
            img.className = 'tsp-img';
            img.src = 'data:' + (b.mime || 'image/png') + ';base64,' + b.data;
            if (p.w) img.style.maxWidth = p.w + 'px';
            if (p.h) img.style.maxHeight = p.h + 'px';
            // max: {w, h} in px or "12ch" / "4lines"
            const unit = (v) => (typeof v === 'number' ? v + 'px' : /^\d+(\.\d+)?lines$/.test(String(v)) ? 'calc(' + parseFloat(v) + ' * var(--cs-line-height, 1.45em))' : String(v));
            if (p.max && p.max.w) img.style.maxWidth = unit(p.max.w);
            if (p.max && p.max.h) img.style.maxHeight = unit(p.max.h);
            if (p.alt) img.alt = plainText(p.alt);
            return { el: img };
          }
          const el = h('span', 'tsp-logo' + (p.builtin ? ' builtin' : ''), p.builtin === 'omp' ? 'π' : (p.alt || 'image'));
          if (p.w && p.w > 40) el.classList.add('big');
          return { el };
        }
        case 'kbd': {
          const el = h('span', 'tsp-kbds');
          (p.keys || []).forEach((k) => el.appendChild(h('kbd', 'tsp-kbd', keyLabel(k))));
          if (p.label) el.appendChild(spans(p.label));
          return { el };
        }
        case 'badge':
          return { el: h('span', 'tsp-badge', plainText(p.text || p.label)) };
        case 'kv': {
          const el = h('div', 'tsp-kv' + (p.layout ? ' l-' + p.layout : ''));
          for (const it of p.items || []) {
            el.appendChild(spans(it.k, 'k'));
            el.appendChild(spans(it.v, 'v'));
          }
          return { el };
        }
        case 'stats': {
          const el = h('div', 'tsp-row');
          flex(el, { gap: 'lg' }, 'row');
          for (const tile of p.items || p.tiles || []) {
            const t = h('div', 'tsp-stat');
            t.appendChild(spans(tile.label, 'l'));
            t.appendChild(spans(tile.value, 'v'));
            if (tile.sub) t.appendChild(spans(tile.sub, 's'));
            el.appendChild(t);
          }
          return { el };
        }
        case 'table': {
          const el = h('table', 'tsp-table');
          const cols = p.cols || [];
          if (cols.some((c) => c.head)) {
            const tr = h('tr');
            cols.forEach((c) => tr.appendChild(h('th', c.grow ? 'grow' : '', plainText(c.head))));
            el.appendChild(tr);
          }
          for (const row of p.rows || []) {
            const tr = h('tr');
            cols.forEach((c) => { const td = h('td', c.grow ? 'grow' : ''); td.appendChild(spans(row.cells ? row.cells[c.id] : '')); tr.appendChild(td); });
            if (p.selectable) {
              tr.classList.add('tsp-act');
              if (p.selected === row.id) tr.classList.add('sel');
              tr.addEventListener('click', () => event({ ev: 'select', id: n.id, item: row.id }));
              tr.addEventListener('dblclick', () => event({ ev: 'activate', id: n.id, item: row.id }));
            }
            el.appendChild(tr);
          }
          return { el };
        }
        case 'tabs': {
          const el = h('div', 'tsp-tabs' + (p.variant ? ' v-' + p.variant : ''));
          for (const it of p.items || []) {
            const b = h('button', 'tsp-tab' + (it.id === p.active ? ' on' : ''), plainText(it.label));
            b.type = 'button';
            b.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'select', id: n.id, item: it.id }); });
            el.appendChild(b);
          }
          return { el };
        }
        case 'list': {
          const el = h('div', 'tsp-list');
          if (p.max && p.max.lines) el.style.maxHeight = (p.max.lines * 26) + 'px';
          if (!n.c.length && p.empty) el.appendChild(spans(p.empty, 'tsp-empty'));
          return { el, box: el };
        }
        case 'item': {
          const list = nodes.get(n.parent);
          const el = h('div', 'tsp-item');
          if (list && list.p.selected === n.id) {
            el.classList.add('sel');
            // arrow keys move the selection past the visible rows: keep it in view (block nearest scrolls only the list)
            requestAnimationFrame(() => { if (el.isConnected) try { el.scrollIntoView({ block: 'nearest' }); } catch (_) {} });
          }
          if (p.icon) el.appendChild(icon(p.icon));
          el.appendChild(spans(p.label, 'lbl'));
          if (p.detail) el.appendChild(spans(p.detail, 'det'));
          if (p.value) el.appendChild(spans(p.value, 'val'));
          // hint: a short tag after the label (git status letter: M, A, ?)
          if (p.hint) el.appendChild(spans(p.hint, 'hint'));
          if (p.disabled) el.classList.add('off');
          const listId = list ? list.id : n.id;
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            if (p.actions && p.actions.click) { runAction(n, p.actions.click, e); return; }
            event({ ev: 'select', id: listId, item: n.id });
          });
          el.addEventListener('dblclick', (e) => { e.stopPropagation(); event({ ev: 'activate', id: listId, item: n.id }); });
          return { el };
        }
        case 'editor': case 'input': {
          const el = h('div', 'tsp-editor');
          const text = String(p.text ?? '');
          const focused = focusId === n.id;
          const cur = Math.max(0, Math.min(text.length, p.cursor ?? text.length));
          // decor: styled ranges ({from, to, s}), e.g. an attached image's " #1 " token.
          const decor = (Array.isArray(p.decor) ? p.decor : []).filter((d) => d && d.to > d.from).sort((a, b) => a.from - b.from);
          const cuts = new Set([0, text.length, focused ? cur : 0]);
          decor.forEach((d) => { cuts.add(Math.max(0, Math.min(text.length, d.from))); cuts.add(Math.max(0, Math.min(text.length, d.to))); });
          const points = Array.from(cuts).sort((a, b) => a - b);
          for (let i = 0; i < points.length; i++) {
            if (focused && points[i] === cur) el.appendChild(h('span', 'tsp-caret'));
            if (i === points.length - 1) break;
            const a = points[i], b = points[i + 1];
            const d = decor.find((x) => x.from <= a && x.to >= b);
            // Nerd-font glyphs (private use area) need a font this webview does not have.
            const chunk = d ? text.slice(a, b).replace(/[\u{E000}-\u{F8FF}\u{F0000}-\u{10FFFD}]/gu, '') : text.slice(a, b);
            if (!d) el.appendChild(document.createTextNode(chunk));
            else el.appendChild(h('span', 'tsp-decor ' + String(d.s || '').split(/\s+/).filter(Boolean).map((t) => 'ts-' + t).join(' '), chunk));
          }
          // placeholder after the caret: an empty input has its caret at the start, as in a real text box
          if (!text && p.placeholder && !p.ghost) el.appendChild(spans(p.placeholder, 'ph'));
          // ghost: omp's suggestion for what to type next, after the text
          if (p.ghost && cur === text.length) el.appendChild(h('span', 'tsp-ghost', plainText(p.ghost)));
          el.addEventListener('click', () => event({ ev: 'focus', id: n.id }));
          return { el };
        }
        case 'button': {
          const el = h('button', 'tsp-btn' + (p.variant ? ' v-' + p.variant : ''));
          el.type = 'button';
          if (p.icon) el.appendChild(icon(p.icon));
          el.appendChild(spans(p.text ?? p.label ?? ''));
          // keys: the shortcut omp binds to this button
          if (Array.isArray(p.keys) && p.keys.length) el.appendChild(h('kbd', 'tsp-kbd tsp-btn-key', p.keys.map(keyLabel).join('+')));
          if (p.disabled) el.disabled = true;
          if (p.href) {
            el.title = el.title || String(p.href);
            el.addEventListener('click', (e) => { e.stopPropagation(); if (opts.onOpen) opts.onOpen(String(p.href)); });
          } else if (!(p.actions && p.actions.click)) {
            el.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'action', id: n.id, act: 'click' }); });
          }
          return { el };
        }
        case 'status': {
          const el = h('div', 'tsp-status' + (p.transparent ? ' transparent' : ''));
          fitStatus(el);
          return { el, box: el };
        }
        case 'seg': {
          const el = h('span', 'tsp-seg' + (p.side === 'right' ? ' right' : ''));
          if (p.priority != null) el.dataset.priority = String(p.priority);
          if (p.min && p.min.w) el.style.minWidth = typeof p.min.w === 'number' ? p.min.w + 'px' : String(p.min.w);
          if (p.icon) el.appendChild(icon(p.icon));
          el.appendChild(spans(p.spans || p.text));
          return { el };
        }
        case 'meter': case 'progress': {
          const el = h('span', 'tsp-meter' + (p.size ? ' sz-' + p.size : ''));
          const bar = h('span', 'bar');
          const v = Math.max(0, Math.min(1, Number(p.value) || 0));
          if (Array.isArray(p.parts) && p.parts.length) {
            // parts: one segment per category ({value, token, label, hatch}), in order
            for (const part of p.parts) {
              const seg = h('span', 'part tk-' + String(part.token || 'accent') + (part.hatch ? ' hatch' : ''));
              seg.style.width = (Math.max(0, Number(part.value) || 0) * 100) + '%';
              if (part.label) seg.title = plainText(part.label);
              bar.appendChild(seg);
            }
          } else {
            const fill = h('span', 'fill');
            fill.style.width = (v * 100) + '%';
            const th = p.thresholds || {};
            if (th.bad != null && v >= th.bad) fill.classList.add('bad');
            else if (th.warn != null && v >= th.warn) fill.classList.add('warn');
            bar.appendChild(fill);
          }
          // marks: ticks such as the auto-compaction threshold
          for (const mk of Array.isArray(p.marks) ? p.marks : []) {
            const tick = h('span', 'mark' + (mk.tone ? ' tone-' + mk.tone : ''));
            tick.style.left = (Math.max(0, Math.min(1, Number(mk.at) || 0)) * 100) + '%';
            if (mk.title) tick.title = plainText(mk.title);
            bar.appendChild(tick);
          }
          el.appendChild(bar);
          if (p.label) el.appendChild(spans(p.label, 'lbl'));
          if (p.total) el.appendChild(h('span', 'lbl tot', '/ ' + plainText(p.total)));
          if (p.aria) el.setAttribute('aria-label', String(p.aria));
          return { el };
        }
        case 'effort': {
          // A glyph only: omp prints the level's name next to it.
          const levels = { off: 0, minimal: 1, low: 1, medium: 2, high: 3, xhigh: 4, max: 4, auto: -1 };
          const lv = levels[p.level] ?? -1;
          const el = h('span', 'tsp-effort', lv < 0 ? '◌' : '▮'.repeat(lv) + '▯'.repeat(4 - lv));
          el.title = 'Effort: ' + String(p.level || '');
          return { el };
        }
        case 'spinner': {
          const el = h('span', 'tsp-spinner' + (p.tone ? ' tone-' + p.tone : ''));
          // style: omp's frame set; frames advance on the shared spinner clock
          const frames = SPINNER_FRAMES[p.style] || null;
          if (frames) { const c = h('span', 'tsp-spinchar', frames[0]); c.dataset.frames = frames.join(''); el.appendChild(c); }
          else el.appendChild(h('span', 'tsp-spin'));
          if (p.label) el.appendChild(spans(p.label));
          return { el };
        }
        case 'elapsed': {
          // stopped: the run is over, its time no longer moves
          if (p.stopped != null) return { el: h('span', 'tsp-elapsed-done', fmtElapsed(Number(p.stopped) || 0)) };
          const el = h('span', 'tsp-elapsed');
          el.dataset.start = String(Date.now() - (Number(p.age) || 0));
          el.textContent = fmtElapsed(Number(p.age) || 0);
          return { el };
        }
        case 'rate':
          return { el: h('span', 'tsp-rate', (p.value != null ? p.value : '') + ' ' + (p.unit || '')) };
        case 'chart':
          return { el: renderChart(p) };
        case 'checklist':
          return { el: renderChecklist(p) };
        case 'tool':
          return renderTool(n);
        case 'agent': {
          const el = h('div', 'tsp-agent');
          const head = h('div', 'tsp-agent-head');
          head.appendChild(statusGlyph(p.status));
          head.appendChild(h('span', 'name', String(p.name || '')));
          if (p.agent) head.appendChild(h('span', 'tsp-badge', String(p.agent)));
          for (const b of Array.isArray(p.badges) ? p.badges : []) head.appendChild(h('span', 'tsp-badge sub', plainText(b.text || b.label || b)));
          if (p.model) head.appendChild(spans(p.model, 'ts-dim'));
          // thinking: a theme token such as "thinkingLow"
          if (typeof p.thinking === 'string' && p.thinking) head.appendChild(h('span', 'ts-dim tsp-agent-thinking', p.thinking.replace(/^thinking/, '').toLowerCase()));
          const st = p.stats && typeof p.stats === 'object' ? p.stats : null;
          if (st) {
            const facts = [];
            if (st.tools) facts.push(st.tools + (st.tools === 1 ? ' tool' : ' tools'));
            if (st.requests) facts.push(st.requests + (st.requests === 1 ? ' request' : ' requests'));
            if (st.tokens) facts.push(compactNumber(st.tokens) + ' tok');
            if (st.contextLabel) facts.push(String(st.contextLabel));
            if (st.cost) facts.push('$' + (st.cost < 0.01 ? st.cost.toFixed(4) : st.cost.toFixed(2)));
            if (st.took) facts.push(fmtElapsed(st.took));
            if (facts.length) head.appendChild(h('span', 'tsp-agent-stats', facts.join('   ')));
          }
          if (p.retry) head.appendChild(h('span', 'ts-warning', plainText(p.retry.text || p.retry.label || 'retrying')));
          // hovercard: a node ({k, p}) omp shows on hover; here its text as the tooltip
          if (p.hovercard && p.hovercard.p) el.title = plainText(p.hovercard.p.text || p.hovercard.p.spans || '');
          el.appendChild(head);
          if (p.task) el.appendChild(h('div', 'tsp-agent-task', String(p.task)));
          // tool: what the subagent is running right now ({name, intent, age})
          if (p.tool && p.tool.name) {
            const now = h('div', 'tsp-agent-now');
            now.appendChild(h('span', 'tsp-spin'));
            now.appendChild(h('span', 'name', String(p.tool.name)));
            if (p.tool.intent) now.appendChild(h('span', 'ts-dim', plainText(p.tool.intent)));
            el.appendChild(now);
          }
          const box = h('div', 'tsp-col');
          if (p.collapsible) {
            head.classList.add('tsp-act');
            head.appendChild(h('span', 'chev', p.collapsed ? '›' : '⌄'));
            head.addEventListener('click', (e) => { e.stopPropagation(); toggle(n); });
            if (p.collapsed) box.style.display = 'none';
          }
          el.appendChild(box);
          return { el, box };
        }
        case 'toast': {
          const el = h('div', 'tsp-toast');
          if (p.icon) el.appendChild(icon(p.icon));
          el.appendChild(spans(p.spans || p.text || p.label));
          if (!toastSeen.has(n.id)) toastSeen.set(n.id, Date.now());
          const left = (Number(p.ttl) || 4000) - (Date.now() - toastSeen.get(n.id));
          if (left <= 0) el.style.display = 'none';
          else setTimeout(() => { el.style.display = 'none'; }, left);
          return { el };
        }
        case 'doc': {
          // A markdown document (plan review): edit / comment happen through omp's keys
          const el = h('div', 'tsp-md tsp-doc');
          renderMarkdown(el, p.text, () => rebuild(n.id));
          return { el };
        }
        case 'buttons': {
          // A button group (variant split: a main button and its menu)
          const el = h('div', 'tsp-buttons' + (p.variant ? ' v-' + p.variant : ''));
          return { el, box: el };
        }
        case 'menu': {
          // A dropdown: the trigger toggles it open; an item is chosen with action <item id>
          const el = h('span', 'tsp-menu' + (p.open ? ' open' : '') + (p.trigger ? ' t-' + p.trigger : ''));
          const trig = h('button', 'tsp-menu-trigger');
          trig.type = 'button';
          if (p.label || p.text) trig.appendChild(spans(p.label || p.text));
          trig.appendChild(icon(p.icon || 'chev'));
          if (p.title) trig.title = plainText(p.title);
          trig.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'toggle', id: n.id, collapsed: p.open === true }); });
          el.appendChild(trig);
          if (p.open) {
            const list = h('div', 'tsp-menu-list' + (p.align === 'end' ? ' end' : ''));
            const flat = [];
            (Array.isArray(p.items) ? p.items : []).forEach((it) => { if (it && Array.isArray(it.items)) { flat.push({ group: it.label }); it.items.forEach((x) => flat.push(x)); } else flat.push(it); });
            for (const it of flat) {
              if (!it) continue;
              if (it.group != null) { list.appendChild(h('div', 'tsp-menu-group', plainText(it.group))); continue; }
              const row = h('div', 'tsp-menu-item' + (it.id === p.active ? ' sel' : '') + (it.disabled ? ' off' : ''));
              if (it.checked != null || it.radio != null) row.appendChild(h('span', 'chk', it.checked || it.radio ? '✓' : ''));
              row.appendChild(spans(it.label, 'lbl'));
              if (it.detail) row.appendChild(spans(it.detail, 'det'));
              if (!it.disabled) row.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'action', id: n.id, act: it.id }); });
              list.appendChild(row);
            }
            el.appendChild(list);
          }
          return { el };
        }
        case 'picker':
          return renderPicker(n);
        case 'prefs':
          return renderPrefs(n);
        case 'questions': case 'suggestions': case 'trace': case 'stacktrace':
        default: {
          // Unknown kind: its text, then its children.
          const el = h('div', 'tsp-unknown');
          el.dataset.kind = n.k;
          const txt = plainText(p.text || p.label || p.head || p.spans);
          if (txt) el.appendChild(h('span', '', txt));
          const box = h('div', 'tsp-col');
          el.appendChild(box);
          return { el, box };
        }
      }
    }

    /**
     * chart kinds: spark (series of {value, title}) and heatmap (cells[row][col] in 0..1,
     * cols [{at, label}] above, rows labels on the left, tips[row][col] tooltips, summary below).
     */
    function renderChart(p) {
      const tk = 'tk-' + String(p.token || 'accent');
      if (p.kind === 'heatmap' && Array.isArray(p.cells)) {
        const el = h('div', 'tsp-heat ' + tk + (p.size ? ' sz-' + p.size : ''));
        const width = Math.max(0, ...p.cells.map((r) => (Array.isArray(r) ? r.length : 0)));
        const grid = h('div', 'grid');
        grid.style.gridTemplateColumns = (Array.isArray(p.rows) ? 'auto ' : '') + 'repeat(' + width + ', var(--heat-cell, 10px))';
        if (Array.isArray(p.cols) && p.cols.length) {
          if (Array.isArray(p.rows)) grid.appendChild(h('span', 'rl'));
          const labels = new Array(width).fill('');
          p.cols.forEach((c) => { if (c && c.at >= 0 && c.at < width) labels[c.at] = plainText(c.label); });
          labels.forEach((l) => grid.appendChild(h('span', 'cl', l)));
        }
        p.cells.forEach((row, r) => {
          if (Array.isArray(p.rows)) grid.appendChild(h('span', 'rl', plainText(p.rows[r] || '')));
          for (let c = 0; c < width; c++) {
            const v = Math.max(0, Math.min(1, Number(Array.isArray(row) ? row[c] : 0) || 0));
            const cell = h('i', 'cell' + (v ? '' : ' zero'));
            if (v) cell.style.opacity = String(0.25 + v * 0.75);
            const tip = p.tips && p.tips[r] && p.tips[r][c];
            if (tip) cell.title = plainText(tip);
            grid.appendChild(cell);
          }
        });
        el.appendChild(grid);
        if (p.summary) el.appendChild(spans(p.summary, 'sum'));
        return el;
      }
      const el = h('span', 'tsp-chart ' + tk);
      const series = (p.series || []).map((s) => ({ v: Number(s && typeof s === 'object' ? s.value : s) || 0, title: s && s.title }));
      const max = Math.max(1e-9, ...series.map((s) => s.v));
      series.slice(-60).forEach((s) => {
        const b = h('i');
        b.style.height = Math.max(1, (s.v / max) * 18) + 'px';
        if (s.title) b.title = plainText(s.title);
        el.appendChild(b);
      });
      if (p.summary) el.appendChild(spans(p.summary, 'sum'));
      return el;
    }

    function renderChecklist(p) {
      const el = h('div', 'tsp-checklist mode-' + (p.mode || 'full'));
      const phases = p.phases || [];
      if (p.mode === 'hud') {
        const items = phases.flatMap((ph) => ph.items || []);
        const done = items.filter((it) => it.status === 'completed' || it.status === 'done').length;
        const active = items.find((it) => it.status === 'active' || it.status === 'in_progress');
        el.appendChild(h('span', 'tsp-badge', 'Todos ' + done + '/' + items.length));
        if (active) el.appendChild(h('span', 'ts-muted', active.text));
        return el;
      }
      if (p.note) el.appendChild(h('div', 'ts-dim', String(p.note)));
      for (const ph of phases) {
        if (ph.title) el.appendChild(h('div', 'ph', ph.title));
        for (const it of ph.items || []) {
          const row = h('div', 'it st-' + (it.status || 'pending'));
          row.appendChild(h('span', 'g', STATUS_GLYPH[it.status] || '○'));
          row.appendChild(h('span', '', String(it.text || '')));
          el.appendChild(row);
        }
      }
      return el;
    }

    function renderTool(n) {
      const p = n.p;
      const el = h('div', 'tsp-tool frame-' + (p.frame || 'card') + ' st-' + (p.status || ''));
      const head = h('div', 'tsp-tool-head');
      const glyph = statusGlyph(p.status);
      // exit: the command's exit code (the run's foot shows it too); here as the glyph's tooltip
      if (p.exit != null) glyph.title = 'exit ' + p.exit;
      head.appendChild(glyph);
      head.appendChild(spans(p.title || p.name || 'Tool', 'title'));
      for (const b of Array.isArray(p.badges) ? p.badges : []) head.appendChild(h('span', 'tsp-badge', plainText(b.text || b.label || b)));
      const target = p.command && p.command !== '…' ? p.command : p.target;
      if (target && target !== '…') {
        const t = h('span', 'target', plainText(target));
        // href (file:// of the edited file): the target opens it, at the line of a `path:N` target
        if (typeof p.href === 'string' && p.href) {
          const line = /:(\d+)(?:-\d+)?$/.exec(String(p.target || ''));
          t.classList.add('tsp-link');
          t.dataset.href = p.href + (line ? '#L' + line[1] : '');
          t.title = p.href.replace(/^file:\/\//, '');
        }
        head.appendChild(t);
      }
      if (p.intent && p.intent !== target) head.appendChild(h('span', 'intent', String(p.intent)));
      for (const m of Array.isArray(p.meta) ? p.meta : []) head.appendChild(h('span', 'meta', plainText(m)));      // took is in ms
      if (p.took) head.appendChild(h('span', 'ts-dim', Number(p.took) < 1000 ? Math.round(Number(p.took)) + 'ms' : fmtElapsed(Number(p.took))));
      el.appendChild(head);
      const box = h('div', 'tsp-tool-body');
      flex(box, { gap: 'sm' }, 'column');
      if (p.collapsible) {
        head.classList.add('tsp-act');
        head.appendChild(h('span', 'chev', p.collapsed ? '›' : '⌄'));
        head.addEventListener('click', (e) => { e.stopPropagation(); toggle(n); });
        if (p.collapsed) box.style.display = 'none';
      }
      el.appendChild(box);
      return { el, box };
    }

    function renderPicker(n) {
      const p = n.p;
      const el = h('div', 'tsp-picker sz-' + (p.size || 'lg'));
      const sheet = h('div', 'pk-sheet');
      el.appendChild(sheet);
      const head = h('div', 'pk-head');
      if (p.icon) head.appendChild(icon(p.icon));
      if (p.title) {
        const t = h('div', 'pk-titles');
        t.appendChild(spans(p.title, 'pk-title'));
        if (p.subtitle) t.appendChild(spans(p.subtitle, 'pk-subtitle'));
        head.appendChild(t);
      }
      if (p.query != null) {
        const q = h('div', 'pk-search');
        const query = String(p.query);
        const cur = Math.max(0, Math.min(query.length, p.cursor ?? query.length));
        q.appendChild(document.createTextNode(query.slice(0, cur)));
        if (!p.focus || p.focus === 'list') q.appendChild(h('span', 'tsp-caret'));
        q.appendChild(document.createTextNode(query.slice(cur)));
        // placeholder after the caret, so an empty search box shows its caret at the start
        if (!query) q.appendChild(h('span', 'ph', p.placeholder || ('Search ' + (p.noun || 'items') + '…')));
        head.appendChild(q);
      }
      // total: how many items exist (the list may show fewer, filtered or paged)
      if (typeof p.total === 'number' && p.total > 0) head.appendChild(h('span', 'pk-total', String(p.total)));
      const esc = h('button', 'pk-esc', 'esc');
      esc.type = 'button';
      esc.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'action', id: n.id, act: 'close' }); });
      head.appendChild(esc);
      sheet.appendChild(head);
      const body = h('div', 'pk-body');
      if (Array.isArray(p.scopes) && p.scopes.length) {
        const scopes = h('div', 'pk-scopes');
        let group = null;
        for (const s of p.scopes) {
          if (s.group && s.group !== group) { group = s.group; scopes.appendChild(h('div', 'pk-sgh', group)); }
          const b = h('div', 'pk-scope' + (s.id === p.scope ? ' on' : '') + (s.disabled ? ' off' : ''), plainText(s.label));
          if (s.count != null) b.appendChild(h('span', 'n', String(s.count)));
          if (s.disabled) b.title = s.disabled;
          b.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'action', id: n.id, act: 'scope', value: s.id }); });
          scopes.appendChild(b);
        }
        body.appendChild(scopes);
      }
      const center = h('div', 'pk-center');
      if (Array.isArray(p.tabs) && p.tabs.length) {
        const tabs = h('div', 'tsp-tabs');
        for (const t of p.tabs) {
          const b = h('button', 'tsp-tab' + (t.id === p.tab ? ' on' : ''), plainText(t.label));
          b.type = 'button';
          b.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'action', id: n.id, act: 'tab', value: t.id }); });
          tabs.appendChild(b);
        }
        center.appendChild(tabs);
      }
      const rows = h('div', 'pk-rows layout-' + String(p.layout || 'rows'));
      const columns = Array.isArray(p.columns) ? p.columns : [];
      if (columns.some((c) => c.head) && p.layout !== 'cards') {
        const hr = h('div', 'pk-row pk-colhead');
        hr.appendChild(h('span', 'pk-label'));
        columns.forEach((col) => { const c = h('span', 'pk-fact', plainText(col.head || '')); c.dataset.priority = String(col.priority || 1); hr.appendChild(c); });
        center.appendChild(hr);
      }
      const items = new Map();
      const list = Array.isArray(p.items) ? p.items : p.items && typeof p.items === 'object' ? Object.values(p.items) : [];
      list.forEach((it) => { if (it && it.id) items.set(it.id, it); });
      const order = Array.isArray(p.order) && p.order.length ? p.order : Array.from(items.keys());
      const current = new Set(p.current || []);
      let selEl = null;
      for (const entry of order) {
        if (entry && typeof entry === 'object') {
          const g = h('div', 'pk-grp', plainText(entry.label));
          if (entry.count != null) g.appendChild(h('span', 'n', String(entry.count)));
          rows.appendChild(g);
          continue;
        }
        const it = items.get(entry);
        if (!it) continue;
        const row = h('div', 'pk-row' + (it.id === p.selected ? ' sel' : '') + (it.disabled ? ' off' : '') + (it.tone ? ' tone-' + it.tone : '') + (it.node ? ' node-' + it.node : ''));
        if (it.depth) row.style.paddingLeft = (8 + it.depth * 14) + 'px';
        if (it.mark) row.appendChild(h('span', 'pk-mark', String(it.mark.text || '').slice(0, 2)));
        else if (it.icon) row.appendChild(icon(it.icon));
        else if (it.dot) row.appendChild(h('span', 'pk-dot tone-' + it.dot));
        const hit = p.hits && p.hits[it.id];
        row.appendChild(hit && typeof it.label === 'string' ? highlight(it.label, hit, 'pk-label' + (it.mono ? ' ts-mono' : '')) : spans(it.label, 'pk-label' + (it.mono ? ' ts-mono' : '')));
        for (const chip of Array.isArray(it.chips) ? it.chips : []) {
          row.appendChild(h('span', 'pk-chip' + (chip.on ? ' on' : '') + (chip.auto ? ' auto' : ''), plainText(chip.text || chip.label || chip)));
        }
        for (const b of Array.isArray(it.badges) ? it.badges : []) row.appendChild(h('span', 'tsp-badge sub', plainText(b.text || b.label || b)));
        if (it.detail) row.appendChild(spans(it.detail, 'pk-detail'));
        if (columns.length) {
          for (const col of columns) {
            const v = it.facts ? it.facts[col.id] : undefined;
            // format bar: a 0..1 level drawn as a small bar (thinking level depth), not the raw number
            const cell = col.format === 'bar' && typeof v === 'number'
              ? h('span', 'pk-fact pk-lvl')
              : spans(v == null ? '' : formatFact(v, col.format), 'pk-fact' + (col.format === 'dim' ? ' ts-dim' : ''));
            if (cell.classList.contains('pk-lvl')) {
              const fill = h('span', 'fill');
              fill.style.width = Math.round(Math.max(0, Math.min(1, v)) * 100) + '%';
              cell.appendChild(fill);
            }
            cell.dataset.priority = String(col.priority || 1);
            row.appendChild(cell);
          }
        } else if (it.facts && typeof it.facts === 'object') {
          for (const v of Object.values(it.facts)) row.appendChild(spans(formatFact(v), 'pk-fact'));
        }
        if (current.has(it.id)) row.appendChild(h('span', 'pk-cur', '✓'));
        if (it.disabled && typeof it.disabled === 'string') row.title = it.disabled;
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          event({ ev: it.id === p.selected ? 'activate' : 'select', id: n.id, item: it.id });
        });
        row.addEventListener('dblclick', (e) => { e.stopPropagation(); event({ ev: 'activate', id: n.id, item: it.id }); });
        if (it.id === p.selected) selEl = row;
        rows.appendChild(row);
      }
      if (!rows.childNodes.length) {
        rows.appendChild(spans(p.state === 'loading' ? 'Loading…' : p.state === 'error' ? p.message : (p.empty || ('No ' + (p.noun || 'items'))), 'tsp-empty'));
      }
      center.appendChild(rows);
      body.appendChild(center);
      const preview = h('div', 'pk-pv');
      if (p.preview === 'none') preview.hidden = true;
      body.appendChild(preview);
      sheet.appendChild(body);
      if (Array.isArray(p.actions) && p.actions.length) {
        const bar = h('div', 'pk-bar');
        for (const a of p.actions) {
          if (a.end) bar.appendChild(h('span', 'fill'));
          const b = h('button', 'tsp-btn' + (a.primary ? ' v-primary' : ''), String(a.label || a.id));
          b.type = 'button';
          if (a.keys) b.title = a.keys.join('+');
          b.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'action', id: n.id, act: a.id }); });
          bar.appendChild(b);
        }
        sheet.appendChild(bar);
      }
      if (selEl) requestAnimationFrame(() => { try { selEl.scrollIntoView({ block: 'nearest' }); } catch (_) {} });
      return { el, box: preview };
    }

    function renderPrefs(n) {
      const p = n.p;
      const el = h('div', 'tsp-prefs');
      const nav = h('div', 'pf-nav');
      const brand = h('div', 'pf-brand');
      brand.appendChild(h('span', '', String(p.title || 'Settings')));
      const close = h('button', 'pk-esc', 'Close');
      close.type = 'button';
      close.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'action', id: n.id, act: 'close' }); });
      brand.appendChild(close);
      el.appendChild(brand);
      let group = null;
      for (const pg of p.pages || []) {
        if (pg.group && pg.group !== group) { group = pg.group; nav.appendChild(h('div', 'pf-group', group)); }
        const b = h('div', 'pf-page' + (pg.id === p.page ? ' on' : '') + (pg.disabled ? ' off' : ''));
        b.appendChild(icon(pg.icon || 'settings'));
        b.appendChild(h('span', '', String(pg.label || pg.id)));
        if (pg.changed) b.appendChild(h('span', 'n', String(pg.changed)));
        b.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'action', id: n.id, act: 'page', value: pg.id }); });
        nav.appendChild(b);
      }
      const doc = h('div', 'pf-doc');
      if (p.lead) doc.appendChild(h('div', 'pf-lead', String(p.lead)));
      for (const sec of p.sections || []) {
        if (!sec.rows || !sec.rows.length) continue;
        if (sec.title) doc.appendChild(h('div', 'pf-sec', String(sec.title)));
        for (const row of sec.rows) doc.appendChild(prefsRow(n, row, p));
      }
      const box = h('div', 'tsp-col');
      doc.appendChild(box);
      const main = h('div', 'pf-main');
      main.append(nav, doc);
      el.appendChild(main);
      return { el, box };
    }

    function prefsRow(n, row, p) {
      const el = h('div', 'pf-row' + (p.focus === row.id ? ' tsp-focus' : '') + (row.disabled ? ' off' : ''));
      const lab = h('div', 'pf-lab');
      lab.appendChild(h('div', 'l', (row.changed ? '● ' : '') + String(row.label || row.id)));
      if (row.hint) lab.appendChild(h('div', 'hint', String(row.hint)));
      if (row.changed && row.defaultLabel) lab.appendChild(h('div', 'hint pf-default', 'Default: ' + plainText(row.defaultLabel)));
      if (row.warning) lab.appendChild(h('div', 'warn', '⚠ ' + row.warning));
      if (row.disabled) lab.appendChild(h('div', 'hint', String(row.disabled)));
      el.appendChild(lab);
      const c = row.control || {};
      const ctl = h('div', 'pf-ctl' + (c.mono ? ' ts-mono' : ''));
      const change = (value) => event({ ev: 'change', id: n.id, item: row.id, value });
      const editing = p.editing && p.editing.row === row.id;
      if (c.k === 'switch') {
        const b = h('button', 'pf-sw' + (c.on ? ' on' : ''), c.on ? 'On' : 'Off');
        b.type = 'button';
        b.addEventListener('click', (e) => { e.stopPropagation(); change(!c.on); });
        ctl.appendChild(b);
      } else if (c.k === 'choice') {
        const opts = c.options || [];
        const segmented = c.style === 'segmented' || (c.style !== 'menu' && opts.length >= 2 && opts.length <= 4 && opts.reduce((a, o) => a + String(o.label ?? o.value).length, 0) <= 28);
        if (segmented) {
          const seg = h('div', 'tsp-tabs');
          for (const o of opts) {
            const b = h('button', 'tsp-tab' + (o.value === c.value ? ' on' : ''), String(o.label ?? o.value));
            b.type = 'button';
            b.addEventListener('click', (e) => { e.stopPropagation(); change(o.value); });
            seg.appendChild(b);
          }
          ctl.appendChild(seg);
        } else {
          const cur = opts.find((o) => o.value === c.value);
          const b = h('button', 'pf-pick', String(cur ? (cur.label ?? cur.value) : (c.value ?? '')) + ' ⌄');
          b.type = 'button';
          b.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'activate', id: n.id, item: row.id }); });
          ctl.appendChild(b);
          if (editing) {
            const menu = h('div', 'pf-menu');
            for (const o of opts) {
              const it = h('div', 'pf-opt' + (o.value === (p.editing.option ?? c.value) ? ' sel' : ''), String(o.label ?? o.value));
              it.addEventListener('click', (e) => { e.stopPropagation(); change(o.value); });
              menu.appendChild(it);
            }
            ctl.appendChild(menu);
          }
        }
      } else if (c.k === 'number') {
        const minus = h('button', 'tsp-btn', '−');
        const plus = h('button', 'tsp-btn', '+');
        const step = c.step || 1;
        const val = Number(c.value) || 0;
        minus.addEventListener('click', (e) => { e.stopPropagation(); change(c.min != null ? Math.max(c.min, val - step) : val - step); });
        plus.addEventListener('click', (e) => { e.stopPropagation(); change(c.max != null ? Math.min(c.max, val + step) : val + step); });
        const label = c.labels && c.labels[String(val)] ? c.labels[String(val)] : val + (c.unit ? ' ' + c.unit : '');
        ctl.append(minus, h('span', 'pf-num', String(label)), plus);
      } else if (c.k === 'text') {
        const shown = editing ? String(p.editing.draft ?? '') : c.secret && c.value ? '••••••' : String(c.value || c.placeholder || 'Not set');
        const b = h('button', 'pf-in' + (c.value || editing ? '' : ' ph'), shown);
        b.type = 'button';
        b.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'activate', id: n.id, item: row.id }); });
        ctl.appendChild(b);
      } else if (c.k === 'keys') {
        for (const chord of c.keys || []) {
          const k = h('span', 'tsp-kbds');
          (chord || []).forEach((key) => k.appendChild(h('kbd', 'tsp-kbd', String(key))));
          ctl.appendChild(k);
        }
      } else if (c.k === 'multi') {
        const on = new Set(c.values || []);
        for (const o of c.options || []) {
          const v = o.value ?? o;
          const b = h('button', 'pf-chip' + (on.has(v) ? ' on' : ''), String(o.label ?? v));
          b.type = 'button';
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            const next = on.has(v) ? (c.values || []).filter((x) => x !== v) : [...(c.values || []), v];
            change(next);
          });
          ctl.appendChild(b);
        }
      } else if (c.k === 'action') {
        const b = h('button', 'tsp-btn', String(c.label || 'Edit…'));
        b.type = 'button';
        b.addEventListener('click', (e) => { e.stopPropagation(); event({ ev: 'action', id: n.id, act: c.act || 'edit', value: row.id }); });
        ctl.appendChild(b);
      }
      el.appendChild(ctl);
      el.addEventListener('click', () => event({ ev: 'select', id: n.id, item: row.id }));
      return el;
    }

    /** Label text with the ranges in `hits` ([[from, to], …] or [from, …]) marked as matches. */
    function highlight(text, hits, cls) {
      const out = h('span', cls);
      const ranges = (Array.isArray(hits) ? hits : []).map((x) => (Array.isArray(x) ? x : [x, x + 1])).sort((a, b) => a[0] - b[0]);
      let at = 0;
      for (const [from, to] of ranges) {
        if (from < at) continue;
        out.appendChild(document.createTextNode(text.slice(at, from)));
        out.appendChild(h('mark', 'pk-hit', text.slice(from, to)));
        at = to;
      }
      out.appendChild(document.createTextNode(text.slice(at)));
      return out;
    }

    /** A picker fact by its column format (num, price, time, dim). */
    function formatFact(v, format) {
      if (Array.isArray(v)) return v;
      if (format === 'time' && typeof v === 'number') {
        const ms = v > 1e12 ? v : v * 1000;
        const ago = Date.now() - ms;
        if (ago >= 0 && ago < 86400000) return fmtElapsed(ago) + ' ago';
        return new Date(ms).toLocaleDateString();
      }
      return typeof v === 'number' ? compactNumber(v) : String(v);
    }

    function compactNumber(v) {
      const a = Math.abs(v);
      if (a >= 1e6) return +(v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
      if (a >= 1e3) return +(v / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k';
      return String(v);
    }

    function fmtElapsed(ms) {
      const s = Math.max(0, Math.floor(ms / 1000));
      if (s < 60) return s + 's';
      const m = Math.floor(s / 60);
      if (m < 60) return m + 'm' + String(s % 60).padStart(2, '0') + 's';
      return Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0') + 'm';
    }

    // Spinner frames (styles in SPINNER_FRAMES), one clock for every spinner in the view.
    let spinTick = 0;
    const spinClock = setInterval(() => {
      const els = root.querySelectorAll('.tsp-spinchar');
      if (!els.length) return;
      spinTick++;
      els.forEach((el) => { const f = Array.from(el.dataset.frames || ''); if (f.length) el.textContent = f[spinTick % f.length]; });
    }, 100);

    /**
     * A status row (composer facts) that does not fit hides its lowest-priority
     * segments first, as omp does in a narrow terminal (seg.priority, higher stays).
     */
    function fitStatus(el) {
      const fit = () => {
        const segs = Array.from(el.children).filter((c) => c.dataset && c.dataset.priority != null);
        segs.forEach((s) => { s.style.display = ''; });
        const byLow = segs.slice().sort((a, b) => Number(a.dataset.priority) - Number(b.dataset.priority));
        for (const s of byLow) {
          if (el.scrollWidth <= el.clientWidth + 1) break;
          s.style.display = 'none';
        }
      };
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(el);
      requestAnimationFrame(fit);
    }

    const ticker = setInterval(() => {
      root.querySelectorAll('.tsp-elapsed').forEach((el) => {
        el.textContent = fmtElapsed(Date.now() - Number(el.dataset.start || Date.now()));
      });
    }, 1000);

    // ---- incoming ---------------------------------------------------------------

    function clearAll() {
      nodes = new Map();
      focusId = null;
      mainEl.textContent = '';
      dockEl.textContent = '';
      layerEl.textContent = '';
    }

    function reset(snap) {
      clearAll();
      sf = snap ? snap.sf : null;
      if (!snap) return;
      for (const [bid, b] of Object.entries(snap.blobs || {})) blobs.set(bid, b);
      for (const [nid, raw] of Object.entries(snap.nodes || {})) {
        nodes.set(nid, { id: nid, k: raw.k, p: Object.assign({}, raw.p), c: raw.c.slice(), parent: raw.parent, el: null, box: null });
        // A restored toast was already shown before the webview was rebuilt.
        if (raw.k === 'toast' && !toastSeen.has(nid)) toastSeen.set(nid, 0);
      }
      focusId = snap.focus || null;
      for (const region of ['main', 'dock', 'layer']) {
        const n = nodes.get(region);
        if (!n) continue;
        n.el = regionEl(region);
        n.box = n.el;
        n.c.forEach((cid) => { const child = nodes.get(cid); if (child) n.box.appendChild(ensureEl(child)); });
      }
      stick = true;
      requestAnimationFrame(() => { mainEl.scrollTop = mainEl.scrollHeight; });
    }

    function apply(msg) {
      if (!msg) return;
      if (msg.t === 'reset') { reset(msg.snap); return; }
      if (msg.t === 'blob') { blobs.set(msg.id, { mime: msg.mime, data: msg.data }); return; }
      if (msg.t !== 'ops') return;
      const atBottom = mainEl.scrollHeight - mainEl.scrollTop - mainEl.clientHeight < 48;
      for (const op of msg.ops || []) {
        try { applyOp(op); } catch (err) { console.warn('[omp2] op failed', op && op[0], err); }
      }
      if (stick || atBottom) mainEl.scrollTop = mainEl.scrollHeight;
      root.style.setProperty('--tsp-dock-h', dockEl.offsetHeight + 'px');
      // completion popups sit right over the input frame, not over the whole dock (todos, hints above it)
      const editorEl = dockEl.querySelector('[data-role="omp.editor"]');
      if (editorEl) root.style.setProperty('--tsp-editor-top', Math.max(0, root.getBoundingClientRect().bottom - editorEl.getBoundingClientRect().top) + 'px');
      layerEl.classList.toggle('has-content', layerEl.childElementCount > 0 && Array.from(layerEl.children).some((c) => c.style.display !== 'none'));
    }

    mainEl.addEventListener('scroll', () => {
      stick = mainEl.scrollHeight - mainEl.scrollTop - mainEl.clientHeight < 48;
    });

    // ---- keys --------------------------------------------------------------------

    const CSI = '\x1b[';
    function modParam(e) {
      return 1 + (e.shiftKey ? 1 : 0) + (e.altKey ? 2 : 0) + (e.ctrlKey ? 4 : 0);
    }
    function encodeKey(e) {
      const m = modParam(e);
      const withMod = (base, final) => (m > 1 ? CSI + base + ';' + m + final : CSI + (base === '1' ? '' : base) + final);
      switch (e.key) {
        case 'Enter':
          if (e.ctrlKey || e.shiftKey) return CSI + '27;' + m + ';13~'; // modifyOtherKeys (omp enables level 2)
          return e.altKey ? '\x1b\r' : '\r';
        case 'Tab': return e.shiftKey ? CSI + 'Z' : '\t';
        case 'Backspace': return e.ctrlKey ? '\x08' : e.altKey ? '\x1b\x7f' : '\x7f';
        case 'Escape': return '\x1b';
        case 'ArrowUp': return withMod('1', 'A');
        case 'ArrowDown': return withMod('1', 'B');
        case 'ArrowRight': return withMod('1', 'C');
        case 'ArrowLeft': return withMod('1', 'D');
        case 'Home': return withMod('1', 'H');
        case 'End': return withMod('1', 'F');
        case 'Delete': return m > 1 ? CSI + '3;' + m + '~' : CSI + '3~';
        case 'Insert': return CSI + '2~';
        case 'PageUp': return m > 1 ? CSI + '5;' + m + '~' : CSI + '5~';
        case 'PageDown': return m > 1 ? CSI + '6;' + m + '~' : CSI + '6~';
        default: break;
      }
      if (e.key.length === 1) {
        if (e.ctrlKey && !e.altKey && !e.metaKey) {
          const c = e.key.toLowerCase();
          if (c >= 'a' && c <= 'z') return String.fromCharCode(c.charCodeAt(0) - 96);
          if (c === ' ' || c === '@') return '\x00';
          if (c === '[') return '\x1b';
          if (c === '\\') return '\x1c';
          if (c === ']') return '\x1d';
          return null;
        }
        if (e.altKey && !e.ctrlKey && !e.metaKey) return '\x1b' + e.key;
      }
      return null;
    }

    keys.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      // Copy a mouse selection instead of sending ^C.
      if (ctrlOrMeta && (e.key === 'c' || e.key === 'C')) {
        const sel = String(window.getSelection() || '');
        if (sel) { navigator.clipboard.writeText(sel).catch(() => {}); e.preventDefault(); return; }
      }
      if (ctrlOrMeta && !e.altKey && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        pasteFromClipboard();
        return;
      }
      // Leave VS Code's own chords alone (Ctrl+Shift+…, Ctrl+Tab, Ctrl+PageUp/Down, Meta).
      if (e.metaKey) return;
      if (e.ctrlKey && e.shiftKey && e.key !== 'Enter' && !/^Arrow|^Home$|^End$|^Delete$/.test(e.key)) return;
      if (e.ctrlKey && (e.key === 'Tab' || e.key === 'PageUp' || e.key === 'PageDown')) return;
      // PgUp/PgDn page the transcript while no overlay takes them.
      if ((e.key === 'PageUp' || e.key === 'PageDown') && !e.ctrlKey && !e.shiftKey && !layerEl.classList.contains('has-content')) {
        mainEl.scrollBy({ top: (e.key === 'PageUp' ? -1 : 1) * (mainEl.clientHeight - 40) });
        e.preventDefault();
        return;
      }
      const seq = encodeKey(e);
      if (seq == null) return; // printable: arrives through the input event
      e.preventDefault();
      e.stopPropagation();
      send(seq);
    });
    keys.addEventListener('input', (e) => {
      if (e.isComposing) return;
      const text = keys.value;
      keys.value = '';
      if (text) send(text);
    });
    keys.addEventListener('compositionend', () => {
      const text = keys.value;
      keys.value = '';
      if (text) send(text);
    });
    // Paste from a menu (Ctrl+V is handled in keydown): images go through the host, text as a bracketed paste.
    keys.addEventListener('paste', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const dt = e.clipboardData;
      if (!dt) return;
      const images = Array.from(dt.files || []).filter((f) => /^image\//.test(f.type));
      if (images.length) { images.forEach(sendImage); return; }
      const text = dt.getData('text/plain');
      if (text) send('\x1b[200~' + text + '\x1b[201~');
    });
    // Drop: image files (from the OS) through the host; file URIs (VS Code explorer) as paths.
    root.addEventListener('dragover', (e) => { e.preventDefault(); });
    root.addEventListener('drop', (e) => {
      e.preventDefault();
      const dt = e.dataTransfer;
      if (!dt) return;
      const images = Array.from(dt.files || []).filter((f) => /^image\//.test(f.type));
      if (images.length) { images.forEach(sendImage); focus(); return; }
      const uris = (dt.getData('text/uri-list') || '').split(/\r?\n/).filter((u) => u && !u.startsWith('#'));
      const files = uris.filter((u) => u.startsWith('file:')).map((u) => { try { return decodeURIComponent(new URL(u).pathname); } catch { return ''; } }).filter(Boolean);
      // Files become omp @mentions (the host makes them relative to the cwd)
      if (files.length && opts.onDropFiles) { opts.onDropFiles(files); focus(); return; }
      const text = uris.length ? uris.join(' ') : dt.getData('text/plain');
      if (text) send('\x1b[200~' + text + '\x1b[201~');
      focus();
    });

    function sendImage(blob) {
      const reader = new FileReader();
      reader.onload = () => {
        const url = String(reader.result || '');
        const comma = url.indexOf(',');
        if (comma > 0 && opts.onImage) opts.onImage(blob.type || 'image/png', url.slice(comma + 1));
      };
      reader.readAsDataURL(blob);
    }

    // Ctrl+V: an image on the clipboard goes through the host (omp attaches a pasted image path);
    // text is a bracketed paste; when the webview cannot read the clipboard, ^V lets omp read it.
    function pasteFromClipboard() {
      const readText = () => navigator.clipboard.readText().then((text) => {
        if (text) send('\x1b[200~' + text + '\x1b[201~');
        else send('\x16');
      }).catch(() => send('\x16'));
      if (!navigator.clipboard.read) { readText(); return; }
      navigator.clipboard.read().then((items) => {
        for (const item of items) {
          const type = item.types.find((t) => /^image\//.test(t));
          if (type) { item.getType(type).then(sendImage, readText); return; }
        }
        readText();
      }).catch(readText);
    }

    root.addEventListener('mouseup', () => {
      // Keep a text selection (to copy); otherwise give the keys back to omp.
      if (!String(window.getSelection() || '')) focus();
    });

    function focus() {
      try { keys.focus({ preventScroll: true }); } catch (_) {}
    }

    // The host turns this into the ai-cli-diff-view.ompFocused context key, so the
    // extension's own Alt+H / Alt+L give way to omp's (Alt+H hides a question).
    keys.addEventListener('focus', () => { if (opts.onFocus) opts.onFocus(true); });
    keys.addEventListener('blur', () => { if (opts.onFocus) opts.onFocus(false); });

    function setExited(code, onRestart) {
      exited = true;
      notice.hidden = false;
      notice.textContent = '';
      notice.appendChild(h('span', '', 'omp exited (' + code + ').'));
      const b = h('button', 'tsp-btn v-primary', 'Restart');
      b.type = 'button';
      b.addEventListener('click', () => { exited = false; notice.hidden = true; onRestart(); });
      notice.appendChild(b);
    }

    return {
      el: root,
      focus,
      apply,
      reset,
      setExited,
      dispose() { clearInterval(ticker); clearInterval(spinClock); root.remove(); },
      // Same surface as a Claude UI frame, so the terminal webview's tab code treats both alike.
      post() {},
      owns() { return false; },
      receive() {},
    };
  }

  /**
   * Claude UI appearance for every OMP view: `css` sets the --vscode-* / --cs-*
   * variables on .tsp-root (built by ClaudeFrame.appearanceCss); the font size is
   * a zoom, as on the Claude UI iframe.
   */
  function setAppearance(a, css) {
    let style = document.getElementById('tsp-appearance');
    if (!style) {
      style = document.createElement('style');
      style.id = 'tsp-appearance';
      document.head.appendChild(style);
    }
    // Chromium's standard zoom keeps inset: 0 filling the pane (as on the Claude UI iframe):
    // only the content scales, so no size correction here.
    const z = a && a.zoom && a.zoom !== 1 ? Number(a.zoom) : 1;
    const zoom = z !== 1 ? '.tsp-root { zoom: ' + z + '; }\n' : '';
    style.textContent = zoom + (css || '');
  }

  window.TspView = { create, setAppearance };
}());
