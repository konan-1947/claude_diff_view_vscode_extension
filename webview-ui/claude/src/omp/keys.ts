/**
 * OMP2 UI: the keyboard goes to omp's PTY as xterm bytes, through a hidden
 * textarea (the key sink) that also takes IME composition and paste. Ported
 * from tspView.js. Every key sent to omp is preventDefault()ed: claudeFrame.js
 * forwards unhandled Ctrl/Alt keys to the workbench.
 */
const CSI = '\x1b[';
const PASTE_START = '\x1b[200~';
const PASTE_END = '\x1b[201~';

export interface KeySinkOptions {
  send(data: string): void;
  image(mime: string, base64: string): void;
  /** any other file (pasted from a file manager): saved by the host and mentioned by path */
  file(name: string, base64: string): void;
  /** files copied in a file manager, as paths */
  paths(paths: string[]): void;
  /** the browser saw no text: the host reads the OS clipboard's file list (else sends ^V) */
  osClipboard(): void;
  focusChanged(focused: boolean): void;
  /** PageUp / PageDown page the transcript while no overlay is open; true = handled */
  page(dir: -1 | 1): boolean;
  /** Sees every key first; true = the page handled it (it is not sent to omp) */
  intercept?(e: KeyboardEvent): boolean;
}

function modParam(e: KeyboardEvent): number {
  return 1 + (e.shiftKey ? 1 : 0) + (e.altKey ? 2 : 0) + (e.ctrlKey ? 4 : 0);
}

export function encodeKey(e: KeyboardEvent): string | null {
  const m = modParam(e);
  const withMod = (base: string, final: string) => (m > 1 ? CSI + base + ';' + m + final : CSI + (base === '1' ? '' : base) + final);
  switch (e.key) {
    case 'Enter':
      // modifyOtherKeys (omp enables level 2): Ctrl/Shift+Enter are distinct keys
      if (e.ctrlKey || e.shiftKey) return CSI + '27;' + m + ';13~';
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

/**
 * Paths of files copied in a file manager when the clipboard's text is only file
 * URIs (text/uri-list, or GNOME's "x-special/nautilus-clipboard / copy / file://…");
 * null for any other text.
 */
export function clipboardPaths(text: string): string[] | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && l !== 'copy' && l !== 'cut' && !l.startsWith('x-special/'));
  if (!lines.length || !lines.every((l) => l.startsWith('file://'))) return null;
  const paths = lines.map((l) => {
    try {
      const p = decodeURIComponent(new URL(l).pathname);
      return /^\/[A-Za-z]:\//.test(p) ? p.slice(1) : p; // file:///C:/x on Windows
    } catch { return ''; }
  }).filter(Boolean);
  return paths.length ? paths : null;
}

export function bracketed(text: string): string {
  return PASTE_START + text + PASTE_END;
}

export function readImage(blob: Blob, done: (mime: string, base64: string) => void): void {
  const reader = new FileReader();
  reader.onload = () => {
    const url = String(reader.result || '');
    const comma = url.indexOf(',');
    if (comma > 0) done(blob.type || 'image/png', url.slice(comma + 1));
  };
  reader.readAsDataURL(blob);
}

/** Wires the key sink; returns the disposer. */
export function attachKeySink(keys: HTMLTextAreaElement, o: KeySinkOptions): () => void {
  // Ctrl+V: an image on the clipboard goes through the host (omp attaches a pasted image path);
  // text is a bracketed paste; when the clipboard cannot be read, ^V lets omp read it itself.
  const pasteFromClipboard = () => {
    // no text (a file copied in Explorer / Finder has none) → the host reads the OS clipboard
    const readText = () => navigator.clipboard.readText().then((text) => {
      const paths = text ? clipboardPaths(text) : null;
      if (paths) o.paths(paths);
      else if (text) o.send(bracketed(text));
      else o.osClipboard();
    }).catch(() => o.osClipboard());
    if (!navigator.clipboard.read) { void readText(); return; }
    navigator.clipboard.read().then((items) => {
      for (const item of items) {
        const type = item.types.find((t) => /^image\//.test(t));
        if (type) { item.getType(type).then((b) => readImage(b, o.image), readText); return; }
      }
      void readText();
    }).catch(readText);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (o.intercept?.(e)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const ctrlOrMeta = e.ctrlKey || e.metaKey;
    // Copy a mouse selection instead of sending ^C
    if (ctrlOrMeta && (e.key === 'c' || e.key === 'C')) {
      const sel = String(window.getSelection() || '');
      if (sel) { void navigator.clipboard.writeText(sel).catch(() => {}); e.preventDefault(); return; }
    }
    if (ctrlOrMeta && !e.altKey && (e.key === 'v' || e.key === 'V')) {
      e.preventDefault();
      pasteFromClipboard();
      return;
    }
    // VS Code's own chords stay VS Code's (Ctrl+Shift+…, Ctrl+Tab, Ctrl+PageUp/Down, Meta)
    if (e.metaKey) return;
    if (e.ctrlKey && e.shiftKey && e.key !== 'Enter' && !/^Arrow|^Home$|^End$|^Delete$/.test(e.key)) return;
    if (e.ctrlKey && (e.key === 'Tab' || e.key === 'PageUp' || e.key === 'PageDown')) return;
    if ((e.key === 'PageUp' || e.key === 'PageDown') && !e.ctrlKey && !e.shiftKey && o.page(e.key === 'PageUp' ? -1 : 1)) {
      e.preventDefault();
      return;
    }
    const seq = encodeKey(e);
    if (seq == null) return; // printable: arrives through the input event
    e.preventDefault();
    e.stopPropagation();
    o.send(seq);
  };
  const flush = () => {
    const text = keys.value;
    keys.value = '';
    if (text) o.send(text);
  };
  const onInput = (e: Event) => {
    if ((e as InputEvent).isComposing) return;
    flush();
  };
  // Paste from a menu (Ctrl+V is handled in keydown)
  const onPaste = (e: ClipboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const dt = e.clipboardData;
    if (!dt) return;
    const files = Array.from(dt.files || []);
    if (files.length) {
      files.forEach((f) => /^image\//.test(f.type)
        ? readImage(f, o.image)
        : readImage(f, (_mime, data) => o.file(f.name, data)));
      return;
    }
    const text = dt.getData('text/plain');
    const paths = text ? clipboardPaths(text) : null;
    if (paths) o.paths(paths);
    else if (text) o.send(bracketed(text));
  };
  const onFocus = () => o.focusChanged(true);
  const onBlur = () => o.focusChanged(false);
  keys.addEventListener('keydown', onKeyDown);
  keys.addEventListener('input', onInput);
  keys.addEventListener('compositionend', flush);
  keys.addEventListener('paste', onPaste);
  keys.addEventListener('focus', onFocus);
  keys.addEventListener('blur', onBlur);
  return () => {
    keys.removeEventListener('keydown', onKeyDown);
    keys.removeEventListener('input', onInput);
    keys.removeEventListener('compositionend', flush);
    keys.removeEventListener('paste', onPaste);
    keys.removeEventListener('focus', onFocus);
    keys.removeEventListener('blur', onBlur);
  };
}
