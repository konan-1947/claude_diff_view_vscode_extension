/**
 * sessionMonitor.ts
 *
 * What every agent session is doing, for the Sessions menu, and when the user has moved on
 * from a session's changes (Agent mode kiểu Watch, "đã xem" signal 1: a message sent while
 * the session was idle). Sources:
 * - Claude UI tabs: the uic protocol seen by WebViewService.onTabActivity;
 * - OMP tabs: TspEngine.onActivity / onState through TerminalSessionStore;
 * - `claude` in a terminal tab or outside this window: ClaudeProcessSource (~/.claude).
 * See docs/superpowers/specs/2026-12-03-agent-mode-watch-design.md.
 */

import * as os from 'os';
import * as vscode from 'vscode';
import { TerminalSessionStore } from '../terminal/terminalSessions';
import { coalesce } from '../util/coalesce';
import { SessionKey, UNKNOWN_SESSION } from '../diff/attributionLedger';
import { SessionRow, SessionRowKind, SessionRowState } from './sessionTypes';
import type { OmpActivity } from '../omp2/tspEngine';

const HISTORY = 8;

interface Tracked {
  key: SessionKey;
  kind: SessionRowKind;
  tabId?: string;
  label: string;
  busy: boolean;
  /** Text of the question / permission waiting for the user. */
  needs?: string;
  error?: string;
  exited: boolean;
  since: number;
  activity: string;
  lastText: string;
  /** The last answer as written (lastText is cut for the row), for "Send result to…". */
  lastRaw: string;
  /** What the turn is about, in the agent's own words (see `assistantContent`). */
  todo?: string;
  narration?: string;
  toolDescription?: string;
  turn: number;
  subagents: Map<string, string>;
  unseen: boolean;
  history: string[];
  /** OMP: omp said "working" before any user message was seen. */
  pendingWork?: NodeJS.Timeout;
  /** The `claude` conversation behind it (Claude UI, terminal, outside), for `/recap`. */
  claude?: ClaudeConversation;
  /** `/recap` of the last finished turn (sessionRecap.ts): the idle line, in place of the last text. */
  recap?: string;
}

export interface ClaudeConversation {
  sessionId: string;
  cwd: string;
  /** Model of its last answer: a recap with another model would not hit the prompt cache. */
  model?: string;
}

export interface SeenSignal {
  key: SessionKey;
  /** The user's message time: changes written by the session before it count as seen. */
  at: number;
}

export class SessionMonitor implements vscode.Disposable {
  private readonly tracked = new Map<SessionKey, Tracked>();
  private readonly disposables: vscode.Disposable[] = [];
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;
  private readonly changedSoon = coalesce(() => this._onDidChange.fire(), 150, 500);
  private readonly _onTurnEnd = new vscode.EventEmitter<SessionKey>();
  /** A session finished a turn (or ended): what tabs waiting for it are told (tabLinks.ts). */
  readonly onTurnEnd = this._onTurnEnd.event;
  private readonly _onSeen = new vscode.EventEmitter<SeenSignal>();
  /** A user message started a new turn (sent while the session was idle). */
  readonly onSeen = this._onSeen.event;

  constructor(private readonly tabs: TerminalSessionStore) {
    this.disposables.push(
      tabs.onOmpActivity(({ id, activity }) => this.onOmp(id, activity)),
      tabs.onOmpState(({ id, state }) => this.onOmpState(id, state)),
      tabs.onExit(({ id }) => {
        const t = this.tracked.get(id);
        if (t) {
          const wasBusy = t.busy;
          t.exited = true; t.busy = false; t.needs = undefined; this.touch(t);
          if (wasBusy) { this._onTurnEnd.fire(t.key); }
        }
      }),
      tabs.onClosed((id) => {
        const t = this.tracked.get(id);
        if (t?.pendingWork) { clearTimeout(t.pendingWork); }
        if (this.tracked.delete(id)) { this.changedSoon.schedule(); }
      }),
      tabs.onTitle(() => this.changedSoon.schedule()),
      tabs.onCreated(() => this.changedSoon.schedule()),
      tabs.onActiveChanged((id) => {
        const t = id ? this.tracked.get(id) : undefined;
        if (t?.unseen) { t.unseen = false; this.changedSoon.schedule(); }
      }),
    );
  }

  dispose(): void {
    for (const t of this.tracked.values()) { if (t.pendingWork) { clearTimeout(t.pendingWork); } }
    for (const d of this.disposables.splice(0)) { d.dispose(); }
    this.changedSoon.dispose();
    this._onDidChange.dispose();
    this._onSeen.dispose();
    this._onTurnEnd.dispose();
  }

  /** The session's last answer, whole (empty before it said anything). */
  lastAnswer(key: SessionKey): string {
    const t = this.tracked.get(key);
    return t ? (t.lastRaw || t.lastText) : '';
  }

  /** What the row shows for a session: busy or not. */
  isBusy(key: SessionKey): boolean {
    return this.tracked.get(key)?.busy ?? false;
  }

  // ---- queries ----

  /** What `/recap` needs for a session that just finished turn `turn` (undefined: no claude conversation). */
  recapTarget(key: SessionKey): (ClaudeConversation & { turn: number }) | undefined {
    const t = this.tracked.get(key);
    return t?.claude && !t.busy && !t.error ? { ...t.claude, turn: t.turn } : undefined;
  }

  /** The recap of turn `turn`, kept only if the session is still idle on that turn. */
  setRecap(key: SessionKey, turn: number, text: string): void {
    const t = this.tracked.get(key);
    if (!t || t.busy || t.turn !== turn || !text.trim() || t.recap === text) { return; }
    t.recap = text.trim();
    this.touch(t);
  }

  /** The `claude` conversation behind a session (merged: a later call may only add the model). */
  setClaudeConversation(t: Tracked, conv: Partial<ClaudeConversation>): void {
    const sessionId = conv.sessionId ?? t.claude?.sessionId;
    const cwd = conv.cwd ?? t.claude?.cwd;
    if (!sessionId || !cwd) { return; }
    const model = conv.model && conv.model !== '<synthetic>' ? conv.model : (sessionId === t.claude?.sessionId ? t.claude?.model : undefined);
    t.claude = { sessionId, cwd, model };
  }

  /** Every chat tab (even before it did anything), then `claude` in terminal tabs, then the rest; tab order. */
  rows(): SessionRow[] {
    const tabs = this.tabs.tabs();
    const titles = new Map(tabs.map((tab) => [tab.id, tab.title]));
    const parents = new Map(tabs.map((tab) => [tab.id, tab.parentId]));
    const ordered: Tracked[] = [];
    for (const tab of tabs) {
      if (tab.kind === 'claude' || tab.kind === 'ompv') {
        ordered.push(this.track(tab.id, tab.kind === 'claude' ? 'claude' : 'omp', '', tab.id));
      } else {
        const t = this.tracked.get(tab.id);
        if (t) { ordered.push(t); }
      }
    }
    for (const t of this.tracked.values()) {
      if (!t.tabId) { ordered.push(t); }
    }
    const result: SessionRow[] = [];
    for (const t of ordered) {
      result.push({
        key: t.key,
        tabId: t.tabId,
        kind: t.kind,
        label: (t.tabId && titles.get(t.tabId)) || t.label,
        parentKey: t.tabId ? parents.get(t.tabId) : undefined,
        state: this.stateOf(t),
        since: t.since,
        activity: t.needs ?? (t.busy ? this.meaning(t) : t.error ?? (t.recap || t.lastText)) ?? '',
        subagents: [...t.subagents.values()],
        history: [...t.history],
      });
    }
    return result;
  }

  turnOf(key: SessionKey): number {
    return this.tracked.get(key)?.turn ?? 0;
  }

  /** Who wrote a file when the source does not say: the only session running, if exactly one. */
  implicitWriter(): SessionKey {
    let found: SessionKey | undefined;
    for (const t of this.tracked.values()) {
      if (!t.busy) { continue; }
      if (found) { return UNKNOWN_SESSION; }
      found = t.key;
    }
    return found ?? UNKNOWN_SESSION;
  }

  private stateOf(t: Tracked): SessionRowState {
    if (t.needs) { return 'needs'; }
    if (t.busy) { return 'working'; }
    if (t.exited) { return 'ended'; }
    if (t.error) { return 'error'; }
    return t.unseen ? 'doneUnseen' : 'idle';
  }

  // ---- shared transitions ----

  /** Get or create the tracked state of a session. */
  track(key: SessionKey, kind: SessionRowKind, label: string, tabId?: string): Tracked {
    let t = this.tracked.get(key);
    if (!t) {
      t = {
        key, kind, tabId, label, busy: false, exited: false, since: Date.now(),
        activity: '', lastText: '', lastRaw: '', turn: 0, subagents: new Map(), unseen: false, history: [],
      };
      this.tracked.set(key, t);
      this.changedSoon.schedule();
    } else if (label && t.label !== label) {
      t.label = label;
      this.changedSoon.schedule();
    }
    return t;
  }

  forget(key: SessionKey): void {
    if (this.tracked.delete(key)) { this.changedSoon.schedule(); }
  }

  /** The user sent a message at `at`: a new turn when the session was idle, else steering. */
  userMessage(t: Tracked, at = Date.now()): void {
    if (t.pendingWork) { clearTimeout(t.pendingWork); t.pendingWork = undefined; }
    const wasIdle = !t.busy;
    t.busy = true;
    t.error = undefined;
    t.exited = false;
    t.unseen = false;
    if (wasIdle) {
      t.turn++;
      t.since = at;
      t.recap = undefined;
      t.activity = '';
      t.narration = undefined;
      t.toolDescription = undefined;
      this._onSeen.fire({ key: t.key, at });
    }
    this.touch(t);
  }

  /** Work seen without a user message first (a queued prompt, a resumed turn). */
  working(t: Tracked): void {
    if (!t.busy) {
      t.busy = true;
      t.turn++;
      t.since = Date.now();
      t.unseen = false;
      t.recap = undefined;
    }
  }

  activity(t: Tracked, text: string): void {
    this.working(t);
    if (!text || t.activity === text) { this.touch(t); return; }
    t.activity = text;
    t.history.push(text);
    if (t.history.length > HISTORY) { t.history.splice(0, t.history.length - HISTORY); }
    this.touch(t);
  }

  needs(t: Tracked, text: string | undefined): void {
    if (t.needs === text) { return; }
    t.needs = text;
    if (text) { t.since = Date.now(); }
    this.touch(t);
  }

  turnEnd(t: Tracked, lastText: string | undefined, error?: string): void {
    if (t.pendingWork) { clearTimeout(t.pendingWork); t.pendingWork = undefined; }
    const wasBusy = t.busy;
    t.busy = false;
    t.needs = undefined;
    t.error = error;
    if (lastText) { t.lastText = plainBlock(lastText); t.lastRaw = lastText; }
    t.narration = undefined;
    t.toolDescription = undefined;
    if (wasBusy) {
      t.since = Date.now();
      t.unseen = !t.tabId || this.tabs.activeId !== t.tabId;
    }
    this.touch(t);
    if (wasBusy) { this._onTurnEnd.fire(t.key); }
  }

  /**
   * Line 2 while working: what the agent says it is doing, not the raw command. The in-progress
   * todo's activeForm (what Claude Code shows by its spinner), else the sentence it wrote before
   * its tool calls, else the tool's own description (Bash `description`), else the tool line.
   */
  private meaning(t: Tracked): string {
    return t.todo || t.narration || t.toolDescription || t.activity;
  }

  /** Content blocks of a main-chain assistant message (Claude UI stream or a transcript line). */
  assistantContent(t: Tracked, content: unknown, live = true): void {
    if (!Array.isArray(content)) { return; }
    for (const block of content) {
      if (block?.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
        t.lastText = plainBlock(block.text);
        t.lastRaw = block.text;
        if (live) { t.narration = firstSentence(block.text); }
      } else if (block?.type === 'tool_use' && live) {
        const name = String(block.name ?? '');
        const input = (block.input && typeof block.input === 'object' ? block.input : {}) as Record<string, unknown>;
        if (name === 'TodoWrite' && Array.isArray(input.todos)) {
          const doing = (input.todos as { status?: string; activeForm?: string; content?: string }[])
            .find((todo) => todo?.status === 'in_progress');
          t.todo = doing ? firstLine(String(doing.activeForm || doing.content || '')) || undefined : undefined;
        }
        t.toolDescription = typeof input.description === 'string' && input.description.trim()
          ? firstLine(input.description) : undefined;
        this.activity(t, toolLabel(name, input));
      }
    }
    if (live) { this.working(t); }
    this.touch(t);
  }

  setSubagent(t: Tracked, id: string, description: string | undefined): void {
    if (description === undefined) {
      if (!t.subagents.delete(id)) { return; }
    } else {
      t.subagents.set(id, description);
    }
    this.touch(t);
  }

  private touch(_t: Tracked): void {
    this.changedSoon.schedule();
  }

  // ---- Claude UI tabs ----

  /** A uic protocol message of a Claude UI tab (WebViewService.onTabActivity). */
  onClaudeUi(tabId: string, dir: 'in' | 'out', message: any): void {
    const type = message?.type;
    if (dir === 'in') {
      if (type === 'io_message' && message.message?.type === 'user') {
        // Another tab's result sent here from the Sessions list is not the user moving on
        if (isTabResult(message.message.message?.content)) { this.working(this.track(tabId, 'claude', '', tabId)); this.touch(this.track(tabId, 'claude', '', tabId)); return; }
        this.userMessage(this.track(tabId, 'claude', '', tabId));
      } else if (type === 'response') {
        const t = this.tracked.get(tabId);
        if (t) { this.needs(t, undefined); }
      }
      return;
    }
    if (type === 'request' && message.request?.type === 'tool_permission_request') {
      const req = message.request;
      this.needs(this.track(tabId, 'claude', '', tabId), permissionText(req.toolName, req.inputs));
      return;
    }
    if (type === 'cancel_request' || type === 'cancel_permission_request') {
      const t = this.tracked.get(tabId);
      if (t) { this.needs(t, undefined); }
      return;
    }
    if (type === 'close_channel') {
      const t = this.tracked.get(tabId);
      if (t) { this.turnEnd(t, undefined, typeof message.error === 'string' && message.error ? message.error : undefined); }
      return;
    }
    if (type !== 'io_message') { return; }
    const m = message.message;
    if (!m || typeof m !== 'object' || m.type === 'stream_event') { return; }
    if (m.type === 'assistant' && !m.parent_tool_use_id) {
      const t = this.track(tabId, 'claude', '', tabId);
      if (typeof m.message?.model === 'string') { this.setClaudeConversation(t, { model: m.message.model }); }
      this.assistantContent(t, m.message?.content);
    } else if (m.type === 'result') {
      const t = this.track(tabId, 'claude', '', tabId);
      const failed = m.is_error === true || (typeof m.subtype === 'string' && m.subtype.startsWith('error'));
      if (!failed && typeof m.result === 'string' && m.result.trim()) { t.lastRaw = m.result; }
      this.turnEnd(t, undefined, failed ? firstLine(String(m.result ?? m.subtype ?? 'Error')) : undefined);
    } else if (m.type === 'system') {
      if (m.subtype === 'init' && typeof m.session_id === 'string' && typeof m.cwd === 'string') {
        this.setClaudeConversation(this.track(tabId, 'claude', '', tabId), { sessionId: m.session_id, cwd: m.cwd, model: typeof m.model === 'string' ? m.model : undefined });
        return;
      }
      const t = this.tracked.get(tabId);
      if (!t || typeof m.task_id !== 'string') { return; }
      if (m.subtype === 'task_started') {
        this.setSubagent(t, m.task_id, String(m.description ?? m.subagent_type ?? 'subagent'));
      } else if (m.subtype === 'task_notification'
        || (m.subtype === 'task_updated' && ['completed', 'failed', 'killed', 'stopped'].includes(m.patch?.status))) {
        this.setSubagent(t, m.task_id, undefined);
      }
    }
  }

  // ---- OMP tabs ----

  private onOmp(id: string, activity: OmpActivity): void {
    const t = this.track(id, 'omp', '', id);
    switch (activity.kind) {
      case 'user': this.userMessage(t); break;
      case 'tool': this.activity(t, activity.text); break;
      case 'ask': this.needs(t, activity.text); break;
      case 'turnEnd': this.turnEnd(t, activity.text); break;
    }
  }

  /**
   * omp's OSC 7501 state. "working" may arrive just before the user message node, which must
   * still count as the start of a new turn, so it only marks the session busy if no message
   * follows shortly.
   */
  private onOmpState(id: string, state: string): void {
    const t = this.track(id, 'omp', '', id);
    if (state === 'working') {
      if (t.busy || t.pendingWork) { return; }
      t.pendingWork = setTimeout(() => {
        t.pendingWork = undefined;
        if (!t.busy) { this.working(t); this.touch(t); }
      }, 1500);
    } else if (t.busy || t.pendingWork) {
      this.turnEnd(t, undefined);
    }
  }
}

/** A user message that is another tab's result (`<tab-result …>`, src/sessions/tabLinks.ts). */
function isTabResult(content: unknown): boolean {
  const text = typeof content === 'string'
    ? content
    : Array.isArray(content) ? String(content.find((b: any) => b?.type === 'text')?.text ?? '') : '';
  return text.trimStart().startsWith('<tab-result');
}

// ---- formatting ----

/** First sentence of a message, for "what it is doing": `Now let me run the tests.` */
export function firstSentence(text: string): string | undefined {
  const line = firstLine(text.replace(/^[#>*\-\s]+/, ''));
  const m = /^(.{8,}?[.!?。:])(\s|$)/.exec(line);
  const sentence = (m ? m[1] : line).replace(/[.:。]$/, '').trim();
  return sentence ? sentence.slice(0, 120) : undefined;
}

/**
 * A message as one plain paragraph for a narrow row: code blocks and table rows dropped, markdown
 * marks (headings, list bullets, quotes, bold/italic, inline code, links) removed, lines joined.
 * The row clamps it to two lines; the whole of it is the tooltip.
 */
export function plainBlock(text: string): string {
  return text
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^\|/.test(l) && !/^[-*_]{3,}$/.test(l) && !/^#{1,6}\s/.test(l))
    .map((l) => l.replace(/^(>\s*|[-*+]\s+|\d+[.)]\s+)/, ''))
    .join(' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|\*|`)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
}

export function firstLine(text: string): string {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l.length > 0) ?? '';
  return line.replace(/\s+/g, ' ').slice(0, 200);
}

/**
 * A Bash command as it reads in a narrow row: no leading `cd <dir> &&`, workspace paths
 * relative, the home folder as `~`.
 */
function shortCommand(cmd: string): string {
  let s = firstLine(cmd).replace(/^cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;)\s*/, '');
  const roots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath).sort((a, b) => b.length - a.length);
  for (const root of roots) { s = s.split(root + '/').join('').split(root).join('.'); }
  const home = os.homedir();
  return home ? s.split(home).join('~') : s;
}

function baseName(p: string): string {
  return p.split(/[\\/]/).pop() || p;
}

/** `Edit(diffManager.ts)`, `Bash(npm run compile)`, `Grep("cleanup")`. */
export function toolLabel(name: string, input: unknown): string {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  const file = str(i.file_path) || str(i.notebook_path) || str(i.path);
  let arg = '';
  switch (name) {
    case 'Bash': arg = shortCommand(str(i.command)); break;
    case 'Grep': case 'Glob': arg = str(i.pattern) ? `"${str(i.pattern)}"` : ''; break;
    case 'WebFetch': arg = str(i.url); break;
    case 'WebSearch': arg = str(i.query); break;
    case 'Agent': case 'Task': arg = str(i.description); break;
    case 'mcp__tabs__session_spawn': return firstLine(`Sub session(${str(i.title)})`).slice(0, 120);
    default: arg = file ? baseName(file) : str(i.description);
  }
  // The CLI's own tool line: `Edit(diffManager.ts)`, `Bash(npm run compile)`.
  return firstLine(arg ? `${name}(${arg})` : name).slice(0, 120);
}

function permissionText(toolName: string, inputs: unknown): string {
  if (toolName === 'AskUserQuestion') {
    const questions = (inputs as { questions?: { question?: string }[] } | undefined)?.questions;
    const q = Array.isArray(questions) ? questions[0]?.question : undefined;
    return q ? firstLine(q) : 'Question waiting for your answer';
  }
  if (toolName === 'ExitPlanMode') { return 'Plan waiting for your approval'; }
  return `Allow ${toolLabel(toolName, inputs)}?`;
}
