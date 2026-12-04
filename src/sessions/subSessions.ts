/**
 * Sub sessions (`session_spawn`, the `tabs` tool of every Claude UI session): instead of a
 * subagent, Claude opens a Claude UI tab of its own that runs the task as its first message,
 * next to the tab that asked, in the background. The user can watch it and talk to it like any
 * tab; the Sessions list shows it under its parent. The tool call waits for the sub session's
 * first turn to end and returns its final answer, as an Agent call returns its subagent's.
 *
 * Later, while the user goes on with the sub session in its tab, it reaches its parent with two
 * tools of its own: `send_to_parent` leaves a message in the parent's mailbox without starting it,
 * `call_parent` sends it into the parent's chat (the parent runs a turn, or queues it). The parent
 * reads its mailbox with `read_sub_sessions`; when the user next writes to the parent, a
 * UserPromptSubmit hook adds one line saying which sub sessions left unread messages (`promptNote`).
 */

import * as vscode from 'vscode';
import type { TerminalSessionStore } from '../terminal/terminalSessions';
import type { IWebViewService } from '../claude/services/webViewService';
import type { SubSessionHost, SubSessionSpawner } from '../claude/services/claude/ClaudeSdkService';
import { postTabResult } from './tabLinks';

/** Sub sessions one tab may run at the same time. */
const MAX_RUNNING = 4;

/** workspaceState key of the sub sessions' mailboxes */
const MAIL_KEY = 'ai-cli-diff-view.subSessionMail';
/** Messages kept per parent (oldest dropped first) */
const MAIL_PER_PARENT = 50;
/** Longest message kept */
const MAIL_MAX_CHARS = 8000;
/** Name of the read tool as Claude sees it */
const READ_TOOL = 'mcp__tabs__read_sub_sessions';

interface Mail {
  /** Title of the sub session tab that sent it */
  from: string;
  text: string;
  at: number;
  /** The parent was already told about it (promptNote) */
  noted?: boolean;
}

/**
 * Unread messages from sub sessions, by the parent's Claude session id (tab ids change when the
 * chat tabs are restored after a reload; the conversation does not). A message is dropped once read.
 */
class SubSessionMailbox implements vscode.Disposable {
  private readonly box: Record<string, Mail[]>;
  private saveTimer: NodeJS.Timeout | undefined;

  constructor(private readonly memento?: vscode.Memento) {
    const saved = memento?.get<Record<string, Mail[]>>(MAIL_KEY);
    this.box = saved && typeof saved === 'object' ? saved : {};
  }

  add(parentSid: string, from: string, text: string): number {
    const list = this.box[parentSid] ?? (this.box[parentSid] = []);
    list.push({ from, text: text.length > MAIL_MAX_CHARS ? `${text.slice(0, MAIL_MAX_CHARS)}\n… (cut)` : text, at: Date.now() });
    if (list.length > MAIL_PER_PARENT) { list.splice(0, list.length - MAIL_PER_PARENT); }
    this.save();
    return list.length;
  }

  count(parentSid: string): number {
    return this.box[parentSid]?.length ?? 0;
  }

  /** Unread messages (of one sub session, by title, when `from` is given); they are dropped. */
  take(parentSid: string, from?: string): Mail[] {
    const list = this.box[parentSid] ?? [];
    const want = from?.trim().replace(/^↳\s*/, '').toLowerCase();
    const taken = want ? list.filter((m) => m.from.toLowerCase() === want) : list;
    const kept = want ? list.filter((m) => m.from.toLowerCase() !== want) : [];
    if (kept.length) { this.box[parentSid] = kept; } else { delete this.box[parentSid]; }
    if (taken.length) { this.save(); }
    return taken;
  }

  /** One line about messages the parent was not told about yet, or undefined. */
  note(parentSid: string): string | undefined {
    const list = this.box[parentSid] ?? [];
    const fresh = list.filter((m) => !m.noted);
    if (!fresh.length) { return undefined; }
    for (const m of fresh) { m.noted = true; }
    this.save();
    const by = new Map<string, number>();
    for (const m of list) { by.set(m.from, (by.get(m.from) ?? 0) + 1); }
    const who = [...by].map(([name, n]) => `"${name}" (${n})`).join(', ');
    return `Your sub sessions left ${list.length} unread ${list.length === 1 ? 'message' : 'messages'} for you: ${who}. `
      + `Read them with ${READ_TOOL} only if they matter for what the user is asking now.`;
  }

  dispose(): void {
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = undefined; this.saveNow(); }
  }

  private save(): void {
    if (!this.memento || this.saveTimer) { return; }
    this.saveTimer = setTimeout(() => { this.saveTimer = undefined; this.saveNow(); }, 300);
  }

  private saveNow(): void {
    void this.memento?.update(MAIL_KEY, Object.keys(this.box).length ? this.box : undefined);
  }
}

export class SubSessionBroker implements vscode.Disposable, SubSessionHost {
  /** Sub session tab → its parent tab, while its first turn runs. */
  private readonly running = new Map<string, string>();
  private readonly disposables = new Set<vscode.Disposable>();

  private readonly mail: SubSessionMailbox;

  constructor(
    private readonly tabs: TerminalSessionStore,
    private readonly webViews: IWebViewService,
    /** Where the mailboxes are kept (workspaceState) */
    memento?: vscode.Memento,
  ) {
    this.mail = new SubSessionMailbox(memento);
  }

  isSubSession(channelId: string): boolean {
    const tab = this.webViews.tabOfChannel(channelId);
    return !!tab && !!this.tabs.parentOf(tab);
  }

  sendToParent(channelId: string, text: string): string {
    const { child, parent, parentSid } = this.route(channelId);
    const n = this.mail.add(parentSid, this.title(child), text);
    return `Left for "${this.title(parent)}" (${n} unread there). It was not started: it reads it when it needs to.`;
  }

  callParent(channelId: string, text: string): string {
    const { child, parent, parentSid } = this.route(channelId);
    const name = this.title(child);
    const unread = this.mail.count(parentSid);
    const body = [
      `Your sub session "${name}" calls you (call_parent):`,
      '',
      text,
      ...(unread ? ['', `(${unread} earlier ${unread === 1 ? 'message' : 'messages'} from sub sessions unread: ${READ_TOOL})`] : []),
    ].join('\n');
    postTabResult(this.webViews, parent, name, 'call', body);
    return `Sent to "${this.title(parent)}": it reads it now, or after the turn it is running.`;
  }

  readInbox(channelId: string, from?: string): string {
    const sid = this.sessionOf(this.webViews.tabOfChannel(channelId));
    const mails = sid ? this.mail.take(sid, from) : [];
    if (!mails.length) { return from ? `No unread messages from "${from}".` : 'No unread messages from sub sessions.'; }
    return mails.map((m) => `From "${m.from}" (${new Date(m.at).toLocaleString()}):\n${m.text}`).join('\n\n---\n\n');
  }

  promptNote(channelId: string): string | undefined {
    const sid = this.sessionOf(this.webViews.tabOfChannel(channelId));
    return sid ? this.mail.note(sid) : undefined;
  }

  /** The sub session tab of a channel and its parent; throws a message for Claude when there is none. */
  private route(channelId: string): { child: string; parent: string; parentSid: string } {
    const child = this.webViews.tabOfChannel(channelId);
    const parent = child ? this.tabs.parentOf(child) : undefined;
    if (!child || !parent) { throw new Error('This session has no parent tab any more (it was closed).'); }
    const parentSid = this.sessionOf(parent);
    if (!parentSid) { throw new Error('The parent tab has no conversation yet.'); }
    return { child, parent, parentSid };
  }

  private sessionOf(tabId: string | undefined): string | undefined {
    return tabId ? this.tabs.tabs().find((t) => t.id === tabId)?.claudeSessionId : undefined;
  }

  private title(tabId: string): string {
    return (this.tabs.tabs().find((t) => t.id === tabId)?.title ?? 'tab').replace(/^↳\s*/, '') || 'tab';
  }

  readonly spawn: SubSessionSpawner = ({ channelId, title, prompt, signal }) => {
    const parent = this.webViews.tabOfChannel(channelId);
    if (!parent || !this.tabs.isClaude(parent)) {
      return Promise.resolve({ text: 'Sub sessions can only be started from a Claude UI tab.', isError: true });
    }
    if (this.tabs.parentOf(parent)) {
      return Promise.resolve({ text: 'A sub session cannot start sub sessions of its own: use the Agent tool here.', isError: true });
    }
    const siblings = [...this.running.values()].filter((p) => p === parent).length;
    if (siblings >= MAX_RUNNING) {
      return Promise.resolve({ text: `At most ${MAX_RUNNING} sub sessions run at once: wait for one to finish.`, isError: true });
    }
    const child = this.tabs.createClaude(80, 24, undefined, { initialPrompt: prompt, parentId: parent });
    this.tabs.setClaudeTitle(child, `↳ ${title.trim() || 'Sub session'}`);
    this.running.set(child, parent);

    return new Promise((resolve) => {
      const subs: vscode.Disposable[] = [];
      let lastText = '';
      const finish = (text: string, isError?: boolean): void => {
        for (const d of subs) { d.dispose(); this.disposables.delete(d); }
        signal?.removeEventListener('abort', onAbort);
        this.running.delete(child);
        resolve({ text, isError });
      };
      const onAbort = (): void => finish('Interrupted. The sub session keeps running in its own tab.', true);
      const watch = (d: vscode.Disposable): void => { subs.push(d); this.disposables.add(d); };
      watch(this.webViews.onTabActivity(({ tabId, dir, message }) => {
        if (tabId !== child || dir !== 'out' || message?.type !== 'io_message') { return; }
        const m = message.message;
        if (m?.type === 'assistant' && !m.parent_tool_use_id && Array.isArray(m.message?.content)) {
          const text = m.message.content
            .filter((b: any) => b?.type === 'text' && typeof b.text === 'string')
            .map((b: any) => b.text).join('\n').trim();
          if (text) { lastText = text; }
        } else if (m?.type === 'result') {
          const failed = m.is_error === true || (typeof m.subtype === 'string' && m.subtype.startsWith('error'));
          const answer = (typeof m.result === 'string' && m.result.trim()) || lastText || '(The sub session ended without an answer.)';
          finish(failed ? `The sub session failed: ${answer}` : answer, failed || undefined);
        }
      }));
      watch(this.tabs.onClosed((id) => {
        if (id === child) { finish(lastText ? `The user closed the sub session tab. Its last message:\n${lastText}` : 'The user closed the sub session tab before it answered.', true); }
      }));
      if (signal?.aborted) { onAbort(); return; }
      signal?.addEventListener('abort', onAbort);
    });
  };

  dispose(): void {
    this.mail.dispose();
    for (const d of this.disposables) { d.dispose(); }
    this.disposables.clear();
    this.running.clear();
  }
}
