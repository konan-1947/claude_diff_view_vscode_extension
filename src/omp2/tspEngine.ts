import * as crypto from 'crypto';
import * as path from 'path';
import * as vscode from 'vscode';
import { commandLine, findOmpCli } from '../omp/ompCli';
import { findOmpSessionId } from './ompSessionFile';
import { getFreshEnv } from '../terminal/freshEnv';
import { PtySession } from '../terminal/ptySession';

/**
 * OMP tabs: the real omp TUI, run in a PTY that pretends to be the
 * Tern terminal. omp then describes its whole screen over the Tern Surface
 * Protocol (TSP, docs.stencil.so/tern/protocol) instead of painting cells, and
 * the Claude UI app's omp page (webview-ui/claude/src/omp/) draws that document.
 *
 * Wire (in-band on the PTY): program → terminal `ESC _ tsp;<verb>;<json> ESC \\`
 * (q query, o open surface, f frame of ops, b blob, s stylesheet, x close);
 * terminal → program the same with r (reply) and e (event). ConPTY drops APC
 * on its input side, so on Windows replies and events go as OSC 877.
 *
 * The engine keeps the document so a rebuilt webview gets it back (snapshot()).
 */

const ESC = '\x1b';
const ST = ESC + '\\';
/** Tern version announced in the env and the hello reply (omp only checks the protocol version). */
const TERN_VERSION = '0.9.36';
/**
 * The node kinds the OMP page draws. omp falls back to rows for a kind the hello reply lacks, so
 * announce only these: a kind announced but not drawn would show as a bare text block. Keep this
 * list in step with BY_KIND in webview-ui/claude/src/omp/registry.ts.
 */
const KINDS = ['col', 'row', 'card', 'section', 'rule', 'spacer', 'text', 'md', 'code', 'diff', 'ansi',
  'image', 'kv', 'stats', 'table', 'badge', 'kbd', 'icon', 'spinner', 'shimmer', 'elapsed', 'progress',
  'rate', 'list', 'item', 'tabs', 'editor', 'input', 'button', 'status', 'seg', 'overlay', 'toast', 'rows', 'picker', 'prefs',
  'tool', 'checklist', 'agent', 'chart', 'meter', 'block', 'effort', 'scroll', 'message', 'shell', 'doc', 'buttons', 'menu'];
const FEATURES = ['blobs', 'settle', 'adopt', 'dock', 'reduce-motion', 'aside', 'scroll', 'styles', 'flow', 'font'];
const CELL = { w: 8, h: 17 };
/** Longest APC string kept while waiting for its terminator (Tern's own limit). */
const MAX_APC = 262144;

export interface TspNode { k: string; p: Record<string, unknown>; c: string[]; parent: string | null }

/** Whole document, sent to a newly attached webview. */
export interface TspSnapshot {
  sf: string | null;
  nodes: Record<string, TspNode>;
  focus: string | null;
  blobs: Record<string, { mime: string; data: string }>;
}

/** What the webview of this tab hears. */
export type TspMessage =
  | { t: 'reset'; snap: TspSnapshot }
  | { t: 'ops'; ops: unknown[][] }
  | { t: 'blob'; id: string; mime: string; data: string };

type RawNode = { id: string; k: string; p?: Record<string, unknown>; c?: RawNode[] };

export class TspEngine implements vscode.Disposable {
  private pty: PtySession | undefined;
  private subs: vscode.Disposable[] = [];
  private buf = '';
  private chunk: { c: string; verb: string; params: Record<string, string>; body: string } | undefined;
  private sf: string | null = null;
  private nodes = new Map<string, TspNode>();
  private focus: string | null = null;
  /** Other open surfaces (omp's /git app opens its own beside the chat), by id; the shown one is in nodes/focus. */
  private docs = new Map<string, { nodes: Map<string, TspNode>; focus: string | null }>();
  /** Open surface ids, oldest first: closing the shown one goes back to the one before it. */
  private open: string[] = [];
  private blobs = new Map<string, { mime: string; data: string }>();
  private cols: number;
  private rows: number;

  private readonly _onMessage = new vscode.EventEmitter<TspMessage>();
  readonly onMessage = this._onMessage.event;
  private readonly _onTitle = new vscode.EventEmitter<string>();
  readonly onTitle = this._onTitle.event;
  /** omp reports idle / working / done with OSC 7501 (Tern's tab state). */
  private readonly _onState = new vscode.EventEmitter<string>();
  readonly onState = this._onState.event;
  private readonly _onExit = new vscode.EventEmitter<number>();
  readonly onExit = this._onExit.event;
  /** What the tab is doing, for the Sessions menu (src/sessions/). */
  private readonly _onActivity = new vscode.EventEmitter<OmpActivity>();
  readonly onActivity = this._onActivity.event;
  /** Question / approval nodes on screen (they block omp until answered). */
  private asks = new Set<string>();
  private readonly _onError = new vscode.EventEmitter<string>();
  readonly onError = this._onError.event;

  /** omp session this tab is in (`omp --resume` on the next start), once known. */
  sessionId: string | undefined;
  private sessionTimer: NodeJS.Timeout | undefined;
  private readonly _onSessionId = new vscode.EventEmitter<string>();
  /** Fires when the tab's omp session id is found or changes (/resume, /new). */
  readonly onSessionId = this._onSessionId.event;

  /** Paths already passed to onBeforeWrite, per tool call ("<call>\0<path>"). */
  private written = new Set<string>();

  /**
   * `onBeforeWrite` gets the absolute path of every file an edit/write tool call
   * is about to change, as soon as omp names it (status running, target = path),
   * so DiffManager can take the before-image. omp does not wait for it.
   */
  constructor(
    private readonly cwd: string,
    cols: number,
    rows: number,
    private readonly onBeforeWrite?: (absPath: string, alreadyWritten: boolean) => void,
    resume?: string,
  ) {
    this.sessionId = resume || undefined;
    this.cols = Math.max(20, cols | 0);
    this.rows = Math.max(5, rows | 0);
  }

  start(): void {
    this.stopPty();
    this.buf = '';
    this.chunk = undefined;
    this.sf = null;
    this.nodes.clear();
    this.focus = null;
    this.docs.clear();
    this.open = [];
    this.written.clear();
    this._onMessage.fire({ t: 'reset', snap: this.snapshot() });
    const env = { ...getFreshEnv() };
    for (const key of ['TMUX', 'TMUX_PANE', 'STY', 'ZELLIJ', 'TERN_TSP']) delete env[key];
    Object.assign(env, {
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      TERM_PROGRAM: 'tern',
      TERM_PROGRAM_VERSION: TERN_VERSION,
      // Speak TSP even where omp's own checks would keep the classic renderer.
      PI_TUI_NATIVE: '1',
    });
    // A known session (restored tab, restart after exit) opens again where it was
    const cmd = commandLine(findOmpCli(), this.sessionId ? ['--resume', this.sessionId] : []);
    const pty = new PtySession();
    this.pty = pty;
    this.subs.push(
      pty.onData((data) => this.onOutput(data)),
      pty.onExit((code) => this._onExit.fire(code)),
      pty.onError((message) => this._onError.fire(message)),
    );
    pty.start(this.cwd, this.cols, this.rows, {
      file: cmd.file,
      args: cmd.verbatim ? cmd.args.join(' ') : cmd.args,
      env,
    });
  }

  /** Key bytes typed in the tab. */
  write(data: string): void {
    this.pty?.write(data);
  }

  /** A pointer action from the webview (TSP event body); `sf` is filled in. */
  sendEvent(ev: Record<string, unknown>): void {
    if (!this.sf || typeof ev.ev !== 'string') return;
    this.send('e', { ...ev, sf: this.sf });
  }

  resize(cols: number, rows: number): void {
    this.cols = Math.max(20, cols | 0);
    this.rows = Math.max(5, rows | 0);
    this.pty?.resize(this.cols, this.rows);
    if (this.sf) this.send('e', { ev: 'resize', sf: this.sf, cols: this.cols, cell: CELL, visible: true });
  }

  snapshot(): TspSnapshot {
    return {
      sf: this.sf,
      nodes: Object.fromEntries(this.nodes),
      focus: this.focus,
      blobs: Object.fromEntries(this.blobs),
    };
  }

  dispose(): void {
    this.stopPty();
    if (this.sessionTimer) clearTimeout(this.sessionTimer);
    this._onSessionId.dispose();
    this._onMessage.dispose();
    this._onTitle.dispose();
    this._onState.dispose();
    this._onExit.dispose();
    this._onError.dispose();
  }

  // ---- output --------------------------------------------------------------

  private onOutput(data: string): void {
    this.buf += data;
    for (;;) {
      const start = this.buf.indexOf(ESC + '_');
      if (start < 0) {
        // Keep a trailing ESC: it may start the next APC.
        const keep = this.buf.endsWith(ESC) ? 1 : 0;
        this.onPlain(this.buf.slice(0, this.buf.length - keep));
        this.buf = keep ? ESC : '';
        return;
      }
      if (start > 0) {
        this.onPlain(this.buf.slice(0, start));
        this.buf = this.buf.slice(start);
      }
      const end = this.buf.indexOf(ST);
      if (end < 0) {
        if (this.buf.length > MAX_APC) this.buf = '';
        return;
      }
      const apc = this.buf.slice(2, end);
      this.buf = this.buf.slice(end + 2);
      if (apc.startsWith('tsp;')) {
        try { this.onTsp(apc.slice(4)); } catch (err) { console.warn('[omp2] TSP message failed', err); }
      }
    }
  }

  /** Bytes outside TSP: terminal queries to answer, the title, omp's state. */
  private onPlain(text: string): void {
    if (!text) return;
    if (/\x1b\[0?c/.test(text)) this.pty?.write(ESC + '[?62;52;c');
    if (text.includes(ESC + '[6n')) this.pty?.write(ESC + '[1;1R');
    if (text.includes(ESC + ']11;?')) this.pty?.write(ESC + ']11;' + (isDarkTheme() ? 'rgb:1e1e/1e1e/1e1e' : 'rgb:ffff/ffff/ffff') + ST);
    if (text.includes(ESC + ']10;?')) this.pty?.write(ESC + ']10;' + (isDarkTheme() ? 'rgb:d4d4/d4d4/d4d4' : 'rgb:3333/3333/3333') + ST);
    const title = /\x1b\][02];([^\x07\x1b]*)(?:\x07|\x1b\\)/.exec(text);
    if (title) this._onTitle.fire(title[1]);
    const state = /\x1b\]7501;state=([a-z]+)/.exec(text);
    if (state) {
      this._onState.fire(state[1]);
      if (state[1] !== 'working') this.scheduleSessionCheck();
    }
  }

  /** After a turn (or a user message), look up which session file omp is writing. */
  private scheduleSessionCheck(): void {
    if (this.sessionTimer) clearTimeout(this.sessionTimer);
    this.sessionTimer = setTimeout(() => {
      this.sessionTimer = undefined;
      void this.checkSession();
    }, 1500);
  }

  private async checkSession(): Promise<void> {
    // the newest user message in the transcript (Map keeps insertion order)
    let text = '';
    for (const n of this.nodes.values()) {
      if (n.p.role !== 'omp.user') continue;
      for (const cid of n.c) {
        const child = this.nodes.get(cid);
        if (child && child.k === 'md' && typeof child.p.text === 'string') text = child.p.text;
      }
    }
    if (!text) return;
    const id = await findOmpSessionId(this.cwd, text);
    if (id && id !== this.sessionId) {
      this.sessionId = id;
      this._onSessionId.fire(id);
    }
  }

  private onTsp(message: string): void {
    const m = /^([a-z]);/.exec(message);
    if (!m) return;
    const verb = m[1];
    let rest = message.slice(2);
    const params: Record<string, string> = {};
    for (;;) {
      const pm = /^([A-Za-z0-9_-]+)=([!-:<-~]*);/.exec(rest);
      if (!pm) break;
      params[pm[1]] = pm[2];
      rest = rest.slice(pm[0].length);
    }
    if (params.c) {
      if (!this.chunk || this.chunk.c !== params.c || this.chunk.verb !== verb) {
        this.chunk = { c: params.c, verb, params, body: '' };
      }
      this.chunk.body += rest;
      if (params.m === '1') return;
      rest = this.chunk.body;
      Object.assign(params, this.chunk.params);
      this.chunk = undefined;
    }
    if (verb === 'b') {
      this.onBlob(rest, params.mime);
      return;
    }
    let body: any;
    try { body = JSON.parse(rest); } catch { return; }
    switch (verb) {
      case 'q':
        if (body.q === 'hello') this.send('r', this.hello());
        else if (body.q === 'blobs') {
          const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
          this.send('r', { r: 'blobs', have: ids.filter((id) => this.blobs.has(id)) });
        }
        return;
      case 'o': {
        const id = typeof body.id === 'string' ? body.id : null;
        if (!id) return;
        this.open = this.open.filter((x) => x !== id).concat(id);
        // adopt: omp reopens a surface it stopped with keep, sending only what changed since
        const kept = body.adopt ? (id === this.sf ? { nodes: this.nodes, focus: this.focus } : this.docs.get(id)) : undefined;
        if (this.sf && this.sf !== id) this.docs.set(this.sf, { nodes: this.nodes, focus: this.focus });
        this.docs.delete(id);
        this.sf = id;
        this.nodes = kept ? kept.nodes : new Map();
        this.focus = kept ? kept.focus : null;
        this._onMessage.fire({ t: 'reset', snap: this.snapshot() });
        return;
      }
      case 'f': {
        const ops: unknown[][] = Array.isArray(body.ops) ? body.ops : [];
        const other = typeof body.sf === 'string' && body.sf !== this.sf ? body.sf : undefined;
        if (other) {
          // a frame for a surface not shown (the chat behind /git): keep its document up to date
          const shown = { nodes: this.nodes, focus: this.focus };
          const doc = this.docs.get(other) ?? { nodes: new Map<string, TspNode>(), focus: null };
          this.nodes = doc.nodes; this.focus = doc.focus;
          for (const op of ops) {
            try { this.apply(op); } catch { /* one bad op never drops the frame */ }
          }
          this.docs.set(other, { nodes: this.nodes, focus: this.focus });
          this.nodes = shown.nodes; this.focus = shown.focus;
        } else {
          for (const op of ops) {
            try { this.apply(op); } catch { /* one bad op never drops the frame */ }
          }
        }
        if (body.sf !== undefined) this.send('e', { ev: 'ack', sf: body.sf, s: body.s });
        if (!other) this._onMessage.fire({ t: 'ops', ops });
        return;
      }
      case 'x': {
        if (body.keep !== false) return; // stopped but kept: omp may adopt it again
        this.open = this.open.filter((x) => x !== body.id);
        if (body.id !== this.sf) { this.docs.delete(body.id); return; }
        // the shown surface closed: back to the one opened before it (the chat after /git)
        const prev = [...this.open].reverse().find((x) => this.docs.has(x));
        const doc = prev ? this.docs.get(prev)! : undefined;
        if (prev) this.docs.delete(prev);
        this.sf = prev ?? null;
        this.nodes = doc ? doc.nodes : new Map();
        this.focus = doc ? doc.focus : null;
        this._onMessage.fire({ t: 'reset', snap: this.snapshot() });
        return;
      }
      default:
        return; // s (stylesheets) and t (obsolete) are not drawn
    }
  }

  private onBlob(base64: string, mime = ''): void {
    const id = crypto.createHash('sha256').update(Buffer.from(base64, 'base64')).digest('hex');
    if (this.blobs.has(id)) return;
    this.blobs.set(id, { mime, data: base64 });
    this._onMessage.fire({ t: 'blob', id, mime, data: base64 });
  }

  private hello(): Record<string, unknown> {
    return {
      r: 'hello', v: 1, term: 'tern', ver: TERN_VERSION,
      kinds: KINDS, features: FEATURES, apc: 65536, credits: 2,
      cols: this.cols, cell: CELL, dark: isDarkTheme(), reduceMotion: false, hour12: false,
    };
  }

  private send(verb: 'r' | 'e', body: Record<string, unknown>): void {
    const json = JSON.stringify(body);
    // ConPTY's input parser discards APC strings but passes OSC through.
    const framed = process.platform === 'win32'
      ? ESC + ']877;tsp;' + verb + ';' + json + ST
      : ESC + '_tsp;' + verb + ';' + json + ST;
    this.pty?.write(framed);
  }

  // ---- document ------------------------------------------------------------

  private apply(op: unknown[]): void {
    const [verb, id] = op as [string, string];
    switch (verb) {
      case 'add': {
        const parent = op[2] as string;
        const before = op[3] as string | null;
        const node = op[4] as RawNode;
        if (!this.nodes.has(parent)) this.nodes.set(parent, { k: 'surface', p: {}, c: [], parent: null });
        if (this.nodes.has(node.id)) this.remove(node.id);
        this.addTree(node, parent);
        insertChild(this.nodes.get(parent)!.c, node.id, before);
        this.watchWrites(node);
        // a sent message or a finished turn: the session file has new lines
        if (node.p?.role === 'omp.user' || node.p?.role === 'omp.turn.usage') this.scheduleSessionCheck();
        this.reportActivity(node);
        return;
      }
      case 'set': {
        const n = this.nodes.get(id);
        if (!n) return;
        for (const [key, value] of Object.entries((op[2] ?? {}) as Record<string, unknown>)) {
          if (value === null) delete n.p[key];
          else n.p[key] = value;
        }
        if (n.k === 'tool') {
          this.checkWrite(id);
          this.reportTool(n.p);
        }
        return;
      }
      case 'del':
        this.remove(id);
        if (this.asks.delete(id) && this.asks.size === 0) this._onActivity.fire({ kind: 'ask', text: undefined });
        return;
      case 'text': {
        const n = this.nodes.get(id);
        if (!n) return;
        const text = String(op[3] ?? '');
        n.p.text = op[2] === 'append' ? String(n.p.text ?? '') + text : text;
        return;
      }
      case 'splice': {
        const n = this.nodes.get(id);
        if (!n) return;
        const s = String(n.p.text ?? '');
        const at = Number(op[2]) || 0;
        const del = Number(op[3]) || 0;
        n.p.text = s.slice(0, at) + String(op[4] ?? '') + s.slice(at + del);
        return;
      }
      case 'move': {
        const n = this.nodes.get(id);
        const parent = this.nodes.get(op[2] as string);
        if (!n || !parent) return;
        const old = n.parent ? this.nodes.get(n.parent) : undefined;
        if (old) old.c = old.c.filter((c) => c !== id);
        n.parent = op[2] as string;
        insertChild(parent.c, id, op[3] as string | null);
        return;
      }
      case 'focus':
        this.focus = (id as string | null) ?? null;
        return;
      default:
        return; // settle, reveal, scroll: view-only, handled by the webview
    }
  }

  /** Every tool (or diff under a tool) in a newly added subtree. */
  private watchWrites(node: RawNode): void {
    if (node.k === 'tool') this.checkWrite(node.id);
    else if (node.k === 'diff') {
      const parent = this.nodes.get(node.id)?.parent;
      if (parent && this.nodes.get(parent)?.k === 'tool') this.checkWrite(parent);
    }
    for (const child of node.c ?? []) this.watchWrites(child);
  }

  /**
   * An edit/write card names its file in `target` (targetKind path, relative to
   * the cwd, maybe with `:line`) once it is running, in `href` once done, and
   * in each diff child's `path` (one per file of a multi-file edit).
   */
  private checkWrite(id: string): void {
    const n = this.nodes.get(id);
    if (!n || n.k !== 'tool' || !this.onBeforeWrite) return;
    const p = n.p;
    if (!WRITE_TOOLS.has(String(p.name ?? '')) && !WRITE_ROLES.test(String(p.role ?? ''))) return;
    // Only a running card has not written yet; href and diff paths come with the
    // result, when the file already holds the new content.
    const done = p.status !== 'running';
    const found: string[] = [];
    if (typeof p.href === 'string' && p.href.startsWith('file:')) {
      try { found.push(vscode.Uri.parse(p.href).fsPath); } catch { /* not a file URI */ }
    }
    if (p.targetKind === 'path' && typeof p.target === 'string' && p.target && p.target !== '…'
      && (p.status === 'running' || p.status === 'done')) {
      found.push(p.target.replace(/:\d+(?:-\d+)?$/, ''));
    }
    for (const cid of n.c) {
      const child = this.nodes.get(cid);
      if (child?.k === 'diff' && typeof child.p.path === 'string' && child.p.path) found.push(child.p.path);
    }
    const call = String(p.key ?? id);
    for (const raw of found) {
      const abs = path.resolve(this.cwd, raw);
      const mark = call + '\0' + abs;
      if (this.written.has(mark)) continue;
      this.written.add(mark);
      try { this.onBeforeWrite(abs, done); } catch (err) { console.warn('[omp2] onBeforeWrite failed', err); }
    }
  }

  private reportActivity(node: RawNode): void {
    const role = String(node.p?.role ?? '');
    if (role === 'omp.user') {
      this._onActivity.fire({ kind: 'user' });
    } else if (role === 'omp.turn.usage') {
      this._onActivity.fire({ kind: 'turnEnd', text: this.lastAssistantText() });
    } else if (ASK_ROLES.test(role)) {
      this.asks.add(node.id);
      this._onActivity.fire({ kind: 'ask', text: firstLine(subtreeText(node)) || 'Waiting for your answer' });
    } else if (node.k === 'tool') {
      this.reportTool(node.p ?? {});
    }
  }

  private reportTool(p: Record<string, unknown>): void {
    if (p.status !== 'running') return;
    const name = String(p.name ?? p.role ?? 'tool').replace(/^omp\.tool\./, '');
    const target = typeof p.target === 'string' && p.target !== '…' ? p.target : '';
    this._onActivity.fire({ kind: 'tool', text: target ? `${name}(${target})` : name });
  }

  /** First line of the newest assistant message, for "what it said" when a turn ends. */
  private lastAssistantText(): string {
    let found: string | undefined;
    for (const [id, n] of this.nodes) {
      if (n.p.role === 'omp.assistant') found = id;
    }
    if (!found) return '';
    const collect = (id: string): string => {
      const n = this.nodes.get(id);
      if (!n) return '';
      return [typeof n.p.text === 'string' ? n.p.text : '', ...n.c.map(collect)].join(' ');
    };
    return firstLine(collect(found));
  }

  private addTree(node: RawNode, parent: string): void {
    this.nodes.set(node.id, { k: node.k, p: { ...(node.p ?? {}) }, c: (node.c ?? []).map((c) => c.id), parent });
    for (const child of node.c ?? []) this.addTree(child, node.id);
  }

  private remove(id: string): void {
    const n = this.nodes.get(id);
    if (!n) return;
    for (const c of n.c) this.removeSubtree(c);
    this.nodes.delete(id);
    const parent = n.parent ? this.nodes.get(n.parent) : undefined;
    if (parent) parent.c = parent.c.filter((c) => c !== id);
  }

  private removeSubtree(id: string): void {
    const n = this.nodes.get(id);
    if (!n) return;
    for (const c of n.c) this.removeSubtree(c);
    this.nodes.delete(id);
  }

  private stopPty(): void {
    for (const d of this.subs.splice(0)) {
      try { d.dispose(); } catch { /* ignore */ }
    }
    try { this.pty?.dispose(); } catch { /* ignore */ }
    this.pty = undefined;
  }
}

/** What an OMP tab is doing (TspEngine.onActivity). */
export type OmpActivity =
  | { kind: 'user' }
  | { kind: 'turnEnd'; text: string }
  | { kind: 'tool'; text: string }
  | { kind: 'ask'; text: string | undefined };

/** Questions and approvals that wait for the user (roles/RPrompt.vue). */
const ASK_ROLES = /^omp\.(ask\.card|editor\.ask)/;

function subtreeText(node: RawNode): string {
  return [typeof node.p?.text === 'string' ? node.p.text : '', ...(node.c ?? []).map(subtreeText)].join(' ');
}

function firstLine(text: string): string {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l.length > 0) ?? '';
  return line.replace(/\s+/g, ' ').slice(0, 200);
}

/** omp tools that write files (`edit` covers multi-file hashline patches). */
const WRITE_TOOLS = new Set(['edit', 'write']);
const WRITE_ROLES = /^omp\.tool\.(edit|write)$/;

function insertChild(list: string[], id: string, before: string | null): void {
  const at = before == null ? -1 : list.indexOf(before);
  if (at < 0) list.push(id);
  else list.splice(at, 0, id);
}

function isDarkTheme(): boolean {
  const kind = vscode.window.activeColorTheme.kind;
  return kind !== vscode.ColorThemeKind.Light && kind !== vscode.ColorThemeKind.HighContrastLight;
}
