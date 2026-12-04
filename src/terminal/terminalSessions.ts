import * as cp from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { Terminal as HeadlessTerminal } from '@xterm/headless';
import { SerializeAddon } from '@xterm/addon-serialize';
import { PtySession } from './ptySession';
import { TspEngine, OmpActivity, TspMessage } from '../omp2/tspEngine';
import { LayoutNode, SessionKind, SessionSnapshot } from './terminalTypes';

const SCROLLBACK_LINES = 3000;
const CLAUDE_TITLE_FALLBACK = 'Claude Code';
const OMP_TITLE = 'OMP';

interface BaseRecord {
  id: string;
  kind: SessionKind;
  title: string;
  rawTitle: string;
  /** Name the user gave the tab (Sessions list → Rename): wins over every automatic title */
  userTitle?: string;
  exited: boolean;
  exitCode: number;
  cols: number;
  rows: number;
}

interface TerminalRecord extends BaseRecord {
  kind: 'terminal';
  pty: PtySession;
  subs: vscode.Disposable[];
  /** Mirror of the screen, so a webview created later can be redrawn exactly. */
  mirror: HeadlessTerminal;
  serializer: SerializeAddon;
  titleSub: vscode.Disposable;
}

/**
 * A Claude UI tab. The conversation itself runs in the uic backend
 * (src/claude/services) and is drawn by the tab's iframe; the store only keeps
 * what a rebuilt tab needs: its title and the Claude session to resume.
 */
interface ClaudeRecord extends BaseRecord {
  kind: 'claude';
  sessionId?: string;
  /**
   * `/fork`: the conversation this tab opened a copy of. Until the copy reports
   * its own id (sessionId), a rebuilt tab forks it again rather than resuming
   * the original, which another tab owns.
   */
  forkOf?: string;
  /** Sub session (session_spawn): the Claude UI tab that started it */
  parentId?: string;
}

/** What a new chat tab starts with */
export interface ChatTabStart {
  /** Open a copy of this conversation (resumed with `forkSession`) */
  forkOf?: string;
  /** Sent as the tab's first message (only when created, never on a rebuild) */
  initialPrompt?: string;
  /** Sub session of this tab: opened after it, in the background (the parent keeps focus) */
  parentId?: string;
}

/**
 * OMP tabs ("OMP (experimental)", kind `ompv`): the omp TUI over the Tern Surface Protocol,
 * drawn by the Vue page of the Claude UI app (webview-ui/claude/src/omp/).
 */
interface Omp2Record extends BaseRecord {
  kind: 'ompv';
  engine: TspEngine;
  subs: vscode.Disposable[];
}

type SessionRecord = TerminalRecord | ClaudeRecord | Omp2Record;

/** An OMP tab: a TspEngine behind it. */
function isTsp(rec: SessionRecord): rec is Omp2Record {
  return rec.kind === 'ompv';
}

/**
 * Sessions shared by every terminal webview (Secondary Side Bar view and the
 * Agent mode panel). Webviews come and go — a view hidden by a `when` clause is
 * disposed — while the shells and Claude processes keep running here.
 *
 * Two kinds of session live side by side:
 * - `terminal`: a PTY mirrored into a headless xterm, as before.
 * - `claude`: a Claude UI tab (uic chat app in an iframe, Agent SDK backend).
 */
export class TerminalSessionStore implements vscode.Disposable {
  private readonly sessions = new Map<string, SessionRecord>();
  private nextSessionNum = 0;
  /** OMP tabs: called with each file an edit/write tool call is about to change (DiffManager before-image). */
  ompBeforeWrite: ((absPath: string, alreadyWritten: boolean, tabId: string) => void) | undefined;
  /** Active tab of the focused pane group (set by the terminal webviews). */
  get activeId(): string | undefined { return this._activeId; }
  set activeId(id: string | undefined) {
    if (id === this._activeId) return;
    this._activeId = id;
    this._onActiveChanged.fire(id);
  }
  private _activeId: string | undefined;
  private readonly _onActiveChanged = new vscode.EventEmitter<string | undefined>();
  readonly onActiveChanged = this._onActiveChanged.event;
  /** Split layout of the tab groups, as last reported by a terminal webview. */
  get layout(): LayoutNode | undefined { return this._layout; }
  set layout(next: LayoutNode | undefined) {
    this._layout = next;
    this.schedulePersist();
  }
  private _layout: LayoutNode | undefined;

  // ---- chat tabs across window reloads -------------------------------------
  // Shells cannot come back, but a chat tab is only a conversation id: Claude UI
  // tabs resume their Agent SDK session, OMP tabs run `omp --resume <id>`.
  private memento: vscode.Memento | undefined;
  private persistTimer: NodeJS.Timeout | undefined;

  private readonly _onCreated = new vscode.EventEmitter<{
    id: string; title: string; kind: SessionKind;
    /** Chat tab: conversation to open, a copy of it when `fork` */
    resume?: string; fork?: boolean; prompt?: string;
    /** Sub session: the tab that started it (placed after it, opened in the background) */
    parent?: string;
  }>();
  readonly onCreated = this._onCreated.event;
  private readonly _onClosed = new vscode.EventEmitter<string>();
  readonly onClosed = this._onClosed.event;
  private readonly _onData = new vscode.EventEmitter<{ id: string; data: string }>();
  readonly onData = this._onData.event;
  private readonly _onExit = new vscode.EventEmitter<{ id: string; code: number }>();
  readonly onExit = this._onExit.event;
  private readonly _onError = new vscode.EventEmitter<{ id: string; message: string }>();
  readonly onError = this._onError.event;
  private readonly _onTitle = new vscode.EventEmitter<{ id: string; title: string; user?: string }>();
  readonly onTitle = this._onTitle.event;
  /** OMP tab: a TSP message for its webview view (src/omp2/tspEngine.ts) */
  private readonly _onTsp = new vscode.EventEmitter<{ id: string; msg: TspMessage }>();
  readonly onTsp = this._onTsp.event;
  /** A tab should come to the front (a Claude UI tab asked for another one) */
  private readonly _onActivate = new vscode.EventEmitter<string>();
  readonly onActivate = this._onActivate.event;
  /** OMP tab activity (tool running, question shown, user message, turn end) and OSC 7501 state. */
  private readonly _onOmpActivity = new vscode.EventEmitter<{ id: string; activity: OmpActivity }>();
  readonly onOmpActivity = this._onOmpActivity.event;
  private readonly _onOmpState = new vscode.EventEmitter<{ id: string; state: string }>();
  readonly onOmpState = this._onOmpState.event;

  get size(): number {
    return this.sessions.size;
  }

  create(cols: number, rows: number): string {
    const id = this.nextId();
    const title = resolveShellName();
    const safeCols = Math.max(1, cols | 0);
    const safeRows = Math.max(1, rows | 0);
    const mirror = new HeadlessTerminal({
      cols: safeCols,
      rows: safeRows,
      scrollback: SCROLLBACK_LINES,
      allowProposedApi: true,
    });
    const serializer = new SerializeAddon();
    // The addon is typed against @xterm/xterm; the headless Terminal exposes the same buffer API.
    mirror.loadAddon(serializer as unknown as Parameters<HeadlessTerminal['loadAddon']>[0]);
    const rec: TerminalRecord = {
      id,
      kind: 'terminal',
      pty: new PtySession(),
      subs: [],
      title,
      cols: safeCols,
      rows: safeRows,
      mirror,
      serializer,
      titleSub: { dispose: () => undefined },
      rawTitle: '',
      exited: false,
      exitCode: 0,
    };
    rec.titleSub = mirror.onTitleChange((next) => { rec.rawTitle = next; });
    this.sessions.set(id, rec);
    this.startPty(rec);
    this.activeId = id;
    this._onCreated.fire({ id, title, kind: rec.kind });
    return id;
  }

  /** Opens a Claude UI tab; `sessionId` reopens that conversation. */
  createClaude(cols: number, rows: number, sessionId?: string, start: ChatTabStart = {}): string {
    const id = this.nextId();
    const rec: ClaudeRecord = {
      id,
      kind: 'claude',
      title: CLAUDE_TITLE_FALLBACK,
      rawTitle: '',
      exited: false,
      exitCode: 0,
      cols: Math.max(1, cols | 0),
      rows: Math.max(1, rows | 0),
      sessionId,
      forkOf: sessionId ? undefined : start.forkOf,
      parentId: start.parentId && this.sessions.has(start.parentId) ? start.parentId : undefined,
    };
    this.sessions.set(id, rec);
    if (!rec.parentId) this.activeId = id;
    this._onCreated.fire({
      id, title: rec.title, kind: rec.kind,
      resume: rec.sessionId ?? rec.forkOf,
      fork: !rec.sessionId && !!rec.forkOf,
      prompt: start.initialPrompt || undefined,
      parent: rec.parentId,
    });
    this.schedulePersist();
    return id;
  }

  /** Pasted images older than a day (attachOmpImage) are removed when an OMP tab opens. */
  private cleanOmpImages(): void {
    const dir = path.join(os.tmpdir(), 'ai-cli-diff-view-omp');
    fs.promises.readdir(dir).then((names) => Promise.all(names.map(async (name) => {
      const file = path.join(dir, name);
      const st = await fs.promises.stat(file);
      if (Date.now() - st.mtimeMs > 24 * 3600 * 1000) await fs.promises.unlink(file);
    }))).catch(() => { /* no folder yet, or a file in use */ });
  }

  /** Opens an OMP tab: omp's TUI in a PTY that speaks TSP. */
  createOmp2(cols: number, rows: number, start: { resume?: string; title?: string } = {}): string {
    const id = this.nextId();
    const kind = 'ompv';
    const baseTitle = OMP_TITLE;
    this.cleanOmpImages();
    const engine = new TspEngine(sessionCwd(), cols, rows, (absPath, written) => this.ompBeforeWrite?.(absPath, written, id), start.resume);
    const rec: Omp2Record = {
      id,
      kind,
      engine,
      subs: [],
      title: start.title || baseTitle,
      rawTitle: '',
      exited: false,
      exitCode: 0,
      cols: Math.max(1, cols | 0),
      rows: Math.max(1, rows | 0),
    };
    rec.subs.push(
      engine.onMessage((msg) => this._onTsp.fire({ id, msg })),
      engine.onSessionId(() => this.schedulePersist()),
      engine.onTitle((title) => {
        rec.rawTitle = title;
        if (rec.userTitle) return;
        // Kept on the record so a rebuilt webview shows it again (snapshot()).
        rec.title = title.trim() ? `${baseTitle}: ${title.trim()}` : baseTitle;
        this._onTitle.fire({ id, title: rec.title });
        this.schedulePersist();
      }),
      engine.onExit((code) => {
        rec.exited = true;
        rec.exitCode = code;
        this._onExit.fire({ id, code });
      }),
      engine.onError((message) => this._onError.fire({ id, message })),
      engine.onActivity((activity) => this._onOmpActivity.fire({ id, activity })),
      engine.onState((state) => this._onOmpState.fire({ id, state })),
    );
    this.sessions.set(id, rec);
    this.activeId = id;
    this._onCreated.fire({ id, title: rec.title, kind: rec.kind });
    engine.start();
    this.schedulePersist();
    return id;
  }

  /**
   * OMP tab: an image pasted in its webview. omp's TUI attaches an image when a
   * bracketed paste holds only an image file's path, so the bytes go to a temp
   * file (named by their hash, so pasting the same image twice reuses it).
   */
  attachOmpImage(id: string, mime: string, base64: string): void {
    const rec = this.tspRecord(id);
    if (!rec) return;
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp' } as Record<string, string>)[mime] ?? 'png';
    const bytes = Buffer.from(base64, 'base64');
    if (!bytes.length) return;
    const dir = path.join(os.tmpdir(), 'ai-cli-diff-view-omp');
    const file = path.join(dir, crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32) + '.' + ext);
    try {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(file)) fs.writeFileSync(file, bytes);
    } catch (err) {
      this._onError.fire({ id, message: 'Could not save the pasted image: ' + (err instanceof Error ? err.message : String(err)) });
      return;
    }
    rec.engine.write('\x1b[200~' + file + '\x1b[201~');
  }

  /**
   * OMP tab: a non-image file that came without a path (dropped from outside VS Code,
   * pasted from a file manager) is saved next to the pasted images, keeping its name
   * after a content hash, then @mentioned like a file dropped from the explorer.
   */
  attachOmpFile(id: string, name: string, base64: string): void {
    if (!this.tspRecord(id)) return;
    const bytes = Buffer.from(base64, 'base64');
    const base = path.basename(name || 'file').replace(/[\\/:*?"<>|\s]/g, '_') || 'file';
    const dir = path.join(os.tmpdir(), 'ai-cli-diff-view-omp');
    const file = path.join(dir, crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12) + '-' + base);
    try {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(file)) fs.writeFileSync(file, bytes);
    } catch (err) {
      this._onError.fire({ id, message: 'Could not save the file: ' + (err instanceof Error ? err.message : String(err)) });
      return;
    }
    this.mentionOmpFiles(id, [file]);
  }

  /**
   * OMP tab, Ctrl+V with no text in the webview's clipboard: a file copied in the OS
   * file manager is only on the native clipboard, so read its file list here and paste
   * it as for a drop; nothing there → ^V, so omp reads the clipboard itself (images).
   */
  async pasteOmpClipboard(id: string): Promise<void> {
    const rec = this.tspRecord(id);
    if (!rec) return;
    const paths = await readClipboardFiles();
    if (paths.length) this.mentionOmpFiles(id, paths);
    else rec.engine.write('\x16');
  }

  /**
   * OMP tab: files dropped from the explorer become `@path` mentions (relative to the
   * cwd when inside it), typed as one bracketed paste. A dropped image goes through
   * attachOmpImage instead.
   */
  mentionOmpFiles(id: string, paths: string[]): void {
    const rec = this.tspRecord(id);
    if (!rec || !paths.length) return;
    // omp attaches an image when a paste holds only that image's path: one paste each
    const images = paths.filter((p) => /\.(png|jpe?g|gif|webp)$/i.test(p));
    for (const img of images) rec.engine.write('\x1b[200~' + img + '\x1b[201~');
    paths = paths.filter((p) => !images.includes(p));
    if (!paths.length) return;
    const cwd = sessionCwd();
    const text = paths.map((p) => {
      const rel = path.relative(cwd, p);
      const shown = rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : p;
      return '@' + (/\s/.test(shown) ? '"' + shown + '"' : shown);
    }).join(' ') + ' ';
    rec.engine.write('\x1b[200~' + text + '\x1b[201~');
  }

  /** OMP tab: a pointer action (TSP event) from its webview */
  sendTspEvent(id: string, event: Record<string, unknown>): void {
    this.tspRecord(id)?.engine.sendEvent(event);
  }

  /** Closes a session; the last one closed is replaced so a terminal always exists. */
  close(id: string): void {
    const rec = this.sessions.get(id);
    if (!rec) {
      return;
    }
    this.disposeRecord(rec);
    this.sessions.delete(id);
    if (this.activeId === id) {
      this.activeId = undefined;
    }
    // Sub sessions of a closed tab become tabs of their own
    for (const other of this.sessions.values()) {
      if (other.kind === 'claude' && other.parentId === id) other.parentId = undefined;
    }
    this._onClosed.fire(id);
    if (rec.kind !== 'terminal') this.schedulePersist();
    if (this.sessions.size === 0) {
      this.create(80, 24);
    }
  }

  write(id: string, data: string): void {
    const rec = this.sessions.get(id);
    if (rec?.kind === 'terminal') {
      rec.pty.write(data);
    } else if (rec && isTsp(rec)) {
      rec.engine.write(data);
    }
  }

  resize(id: string, cols: number, rows: number): void {
    const rec = this.sessions.get(id);
    if (!rec) {
      return;
    }
    rec.cols = Math.max(1, cols | 0);
    rec.rows = Math.max(1, rows | 0);
    if (isTsp(rec)) {
      rec.engine.resize(rec.cols, rec.rows);
      return;
    }
    if (rec.kind !== 'terminal') {
      return;
    }
    rec.pty.resize(rec.cols, rec.rows);
    try { rec.mirror.resize(rec.cols, rec.rows); } catch { /* ignore */ }
  }

  /** Starts a fresh shell under the same id after the previous one exited. */
  restart(id: string): void {
    const rec = this.sessions.get(id);
    if (rec && isTsp(rec)) {
      rec.exited = false;
      rec.engine.start();
      return;
    }
    if (rec?.kind !== 'terminal') {
      return;
    }
    for (const d of rec.subs.splice(0)) {
      try { d.dispose(); } catch { /* ignore */ }
    }
    try { rec.pty.dispose(); } catch { /* ignore */ }
    rec.pty = new PtySession();
    rec.exited = false;
    rec.mirror.reset();
    this.startPty(rec);
  }

  // ---- Claude UI tabs --------------------------------------------------

  /** Claude UI tab ids. */
  claudeIds(): string[] {
    return [...this.sessions.values()]
      .filter((rec) => rec.kind === 'claude')
      .map((rec) => rec.id);
  }

  /**
   * Renames a tab (Sessions list → Rename). The name sticks: automatic titles (a shell's, the
   * Claude UI's from the conversation, omp's) no longer replace it. An empty name goes back to them.
   */
  rename(id: string, title: string): void {
    const rec = this.sessions.get(id);
    if (!rec) return;
    const next = title.trim();
    rec.userTitle = next || undefined;
    if (next) {
      rec.title = next;
    } else if (rec.kind === 'terminal') {
      rec.title = resolveShellName();
    } else if (isTsp(rec)) {
      rec.title = rec.rawTitle.trim() ? `${OMP_TITLE}: ${rec.rawTitle.trim()}` : OMP_TITLE;
    }
    this._onTitle.fire({ id, title: rec.title, user: rec.userTitle });
    if (rec.kind !== 'terminal') this.schedulePersist();
  }

  /** The name the user gave this tab, if any (automatic renames leave such a tab alone). */
  userTitleOf(id: string): string | undefined {
    return this.sessions.get(id)?.userTitle;
  }

  isClaude(id: string): boolean {
    return this.sessions.get(id)?.kind === 'claude';
  }

  /** The tab that started this sub session (session_spawn), while it is open. */
  parentOf(id: string): string | undefined {
    return this.claudeRecord(id)?.parentId;
  }

  setClaudeTitle(id: string, title: string): void {
    const rec = this.claudeRecord(id);
    const next = title.trim() || CLAUDE_TITLE_FALLBACK;
    if (!rec || rec.title === next) {
      return;
    }
    rec.title = next;
    this._onTitle.fire({ id, title: next });
    this.schedulePersist();
  }

  /** Every tab, in creation order, for the Sessions menu (src/sessions/). */
  tabs(): { id: string; kind: SessionKind; title: string; exited: boolean; pid?: number; claudeSessionId?: string; parentId?: string }[] {
    return [...this.sessions.values()].map((rec) => ({
      parentId: rec.kind === 'claude' ? rec.parentId : undefined,
      id: rec.id,
      kind: rec.kind,
      title: rec.title,
      exited: rec.exited,
      pid: rec.kind === 'terminal' ? rec.pty.pid : undefined,
      claudeSessionId: rec.kind === 'claude' ? rec.sessionId : undefined,
    }));
  }

  /** Another Claude UI tab (not `exceptId`) on this conversation, with its title */
  claudeTabForSession(sessionId: string, exceptId?: string): { tabId: string; title: string } | undefined {
    for (const rec of this.sessions.values()) {
      if (rec.kind === 'claude' && rec.id !== exceptId && rec.sessionId === sessionId) {
        return { tabId: rec.id, title: rec.title };
      }
    }
    return undefined;
  }

  activate(id: string): void {
    if (!this.sessions.has(id)) {
      return;
    }
    this.activeId = id;
    this._onActivate.fire(id);
  }

  setClaudeSession(id: string, sessionId: string): void {
    const rec = this.claudeRecord(id);
    if (rec) {
      rec.sessionId = sessionId;
      this.schedulePersist();
    }
  }

  /**
   * Restores the chat tabs saved in `memento` (workspaceState) by an earlier
   * window, then keeps saving them. Call once, before any webview asks for the
   * sessions. Terminal tabs are not saved (a shell cannot come back).
   */
  restoreChats(memento: vscode.Memento): void {
    this.memento = memento;
    const saved = memento.get<PersistedChats>(PERSIST_KEY);
    if (!saved || saved.v !== 1 || !Array.isArray(saved.tabs) || !saved.tabs.length) return;
    // The window opens with a terminal, as it does without saved tabs
    if (this.sessions.size === 0) this.create(80, 24);
    const ids = new Map<string, string>();
    const parents: [string, string][] = [];
    for (const tab of saved.tabs) {
      if (!tab || typeof tab.id !== 'string') continue;
      let id: string;
      if (tab.kind === 'claude') {
        id = this.createClaude(80, 24, tab.sessionId, { forkOf: tab.forkOf });
        if (tab.title) this.setClaudeTitle(id, tab.title);
        if (tab.userTitle && tab.title) this.rename(id, tab.title);
        if (tab.parentId) parents.push([id, tab.parentId]);
      } else if (tab.kind === 'omp2' || tab.kind === 'ompv') {
        // 'omp2': a tab of the removed tspView.js renderer, reopened as the current OMP tab
        id = this.createOmp2(100, 30, { resume: tab.ompSessionId, title: tab.title?.replace(/^OMP2?(?=:|$)/, OMP_TITLE) });
        if (tab.userTitle && tab.title) this.rename(id, tab.title);
      } else {
        continue;
      }
      ids.set(tab.id, id);
    }
    // Sub session links, once every tab has its new id
    for (const [id, oldParent] of parents) {
      const rec = this.claudeRecord(id);
      const parent = ids.get(oldParent);
      if (rec && parent) rec.parentId = parent;
    }
    if (saved.layout) this._layout = remapLayout(saved.layout, ids);
    if (saved.activeId && ids.has(saved.activeId)) this.activeId = ids.get(saved.activeId);
    this.schedulePersist();
  }

  private schedulePersist(): void {
    if (!this.memento) return;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = undefined;
      this.persistNow();
    }, 300);
  }

  /** Writes the chat tabs now (also on dispose, so the last change is kept). */
  persistNow(): void {
    if (!this.memento) return;
    const tabs: PersistedTab[] = [];
    for (const rec of this.sessions.values()) {
      const userTitle = rec.userTitle ? true : undefined;
      if (rec.kind === 'claude') tabs.push({ id: rec.id, kind: 'claude', title: rec.title, sessionId: rec.sessionId, forkOf: rec.forkOf, parentId: rec.parentId, userTitle });
      else if (isTsp(rec)) tabs.push({ id: rec.id, kind: rec.kind, title: rec.title, ompSessionId: rec.engine.sessionId, userTitle });
    }
    const state: PersistedChats = { v: 1, tabs, layout: this._layout, activeId: this.activeId };
    void this.memento.update(PERSIST_KEY, tabs.length ? state : undefined);
  }

  /**
   * Serialized screen of every session. Waits for the mirrors to finish parsing
   * what was already written; output arriving later is delivered as live `data`.
   */
  async snapshot(): Promise<SessionSnapshot[]> {
    const records = Array.from(this.sessions.entries());
    await Promise.all(records.map(([, rec]) => (
      rec.kind === 'terminal'
        ? new Promise<void>((resolve) => rec.mirror.write('', resolve))
        : Promise.resolve()
    )));
    return records
      .filter(([id]) => this.sessions.has(id))
      .map(([id, rec]) => ({
        id,
        title: rec.title,
        rawTitle: rec.rawTitle,
        userTitle: rec.userTitle,
        kind: rec.kind,
        serialized: rec.kind === 'terminal' ? rec.serializer.serialize() : '',
        cols: rec.cols,
        rows: rec.rows,
        exited: rec.exited,
        exitCode: rec.exitCode,
        resume: rec.kind === 'claude' ? rec.sessionId ?? rec.forkOf : undefined,
        fork: rec.kind === 'claude' && !rec.sessionId && !!rec.forkOf,
        tsp: isTsp(rec) ? rec.engine.snapshot() : undefined,
      }));
  }

  dispose(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistNow();
    this.memento = undefined;
    for (const rec of this.sessions.values()) {
      this.disposeRecord(rec);
    }
    this.sessions.clear();
    this._onCreated.dispose();
    this._onClosed.dispose();
    this._onData.dispose();
    this._onExit.dispose();
    this._onError.dispose();
    this._onTitle.dispose();
    this._onActivate.dispose();
    this._onTsp.dispose();
  }

  // ---- internals -------------------------------------------------------

  private nextId(): string {
    this.nextSessionNum += 1;
    return `s${this.nextSessionNum}`;
  }

  private tspRecord(id: string): Omp2Record | undefined {
    const rec = this.sessions.get(id);
    return rec && isTsp(rec) ? rec : undefined;
  }

  private claudeRecord(id: string): ClaudeRecord | undefined {
    const rec = this.sessions.get(id);
    return rec?.kind === 'claude' ? rec : undefined;
  }

  private startPty(rec: TerminalRecord): void {
    const pty = rec.pty;
    rec.subs.push(
      pty.onData((data) => {
        rec.mirror.write(data);
        this._onData.fire({ id: rec.id, data });
      }),
      pty.onExit((code) => {
        rec.exited = true;
        rec.exitCode = code;
        this._onExit.fire({ id: rec.id, code });
      }),
      pty.onError((message) => {
        this._onError.fire({ id: rec.id, message });
      }),
    );
    pty.start(sessionCwd(), rec.cols, rec.rows);
  }

  private disposeRecord(rec: SessionRecord): void {
    if (rec.kind === 'claude') {
      return;
    }
    if (isTsp(rec)) {
      for (const d of rec.subs) {
        try { d.dispose(); } catch { /* ignore */ }
      }
      try { rec.engine.dispose(); } catch { /* ignore */ }
      return;
    }
    for (const d of rec.subs) {
      try { d.dispose(); } catch { /* ignore */ }
    }
    try { rec.pty.dispose(); } catch { /* ignore */ }
    try { rec.titleSub.dispose(); } catch { /* ignore */ }
    try { rec.mirror.dispose(); } catch { /* ignore */ }
  }
}

/** workspaceState key of the chat tabs kept across window reloads */
const PERSIST_KEY = 'ai-cli-diff-view.chatTabs';

type PersistedTab =
  | { id: string; kind: 'claude'; title: string; sessionId?: string; forkOf?: string; parentId?: string; userTitle?: boolean }
  | { id: string; kind: 'ompv'; title: string; ompSessionId?: string; userTitle?: boolean }
  /** saved before the tspView.js renderer was removed: read only */
  | { id: string; kind: 'omp2'; title: string; ompSessionId?: string; userTitle?: boolean };

interface PersistedChats {
  v: 1;
  tabs: PersistedTab[];
  layout?: LayoutNode;
  activeId?: string;
}

/** A saved layout with the old tab ids replaced by the restored ones (unknown ids dropped). */
function remapLayout(node: LayoutNode, ids: Map<string, string>): LayoutNode | undefined {
  if (node.type === 'group') {
    const tabs = node.tabs.map((t) => ids.get(t)).filter((t): t is string => !!t);
    if (!tabs.length) return undefined;
    const active = node.active && ids.get(node.active) ? ids.get(node.active)! : tabs[0];
    return { type: 'group', tabs, active, focused: node.focused };
  }
  const kids: LayoutNode[] = [];
  const sizes: number[] = [];
  node.children.forEach((child, i) => {
    const next = remapLayout(child, ids);
    if (next) { kids.push(next); sizes.push(node.sizes[i] ?? 1); }
  });
  if (!kids.length) return undefined;
  if (kids.length === 1) return kids[0];
  return { type: 'split', dir: node.dir, sizes, children: kids };
}

export function sessionCwd(): string {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? os.homedir();
}

function resolveShellName(): string {
  const shell =
    vscode.env.shell ||
    process.env['ComSpec'] ||
    (process.platform === 'win32' ? 'powershell.exe' : '/bin/bash');
  const base = path.basename(shell);
  return base.replace(/\.exe$/i, '');
}

/**
 * Files copied in the OS file manager (absolute paths), read from the native
 * clipboard: Windows FileDropList, macOS file URLs, Linux text/uri-list (Wayland
 * wl-paste, else X11 xclip). Empty when there are none or the tool is missing.
 */
function readClipboardFiles(): Promise<string[]> {
  const run = (cmd: string, args: string[]) => new Promise<string>((resolve) => {
    cp.execFile(cmd, args, { timeout: 2000, windowsHide: true }, (err, out) => resolve(err ? '' : String(out)));
  });
  const fromUris = (text: string) => text.split(/\r?\n/).map((l) => l.trim())
    .filter((l) => l.startsWith('file://'))
    .map((l) => { try { return vscode.Uri.parse(l).fsPath; } catch { return ''; } })
    .filter(Boolean);
  if (process.platform === 'win32') {
    return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Format FileDropList | ForEach-Object { $_.FullName }'])
      .then((out) => out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
  }
  if (process.platform === 'darwin') {
    return run('osascript', ['-l', 'JavaScript', '-e',
      'ObjC.import("AppKit");var u=$.NSPasteboard.generalPasteboard.readObjectsForClassesOptions($([$.NSURL]),$());var r=[];for(var i=0;i<(u.js||[]).length;i++)r.push(u.js[i].path.js);r.join("\\n")'])
      .then((out) => out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
  }
  const wayland = !!process.env.WAYLAND_DISPLAY;
  return (wayland
    ? run('wl-paste', ['--no-newline', '--type', 'text/uri-list'])
    : Promise.resolve(''))
    .then((out) => out || run('xclip', ['-selection', 'clipboard', '-t', 'text/uri-list', '-o']))
    .then(fromUris);
}
