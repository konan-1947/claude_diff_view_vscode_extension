/**
 * Links between tabs, made from the Sessions list (context menu, or a card dropped on another):
 * - "Send result to": the tab's last answer (and the files it changed) goes to a Claude UI tab now;
 * - "Wait for": when the source tab finishes its next turn, its result goes to the waiting tab, once.
 *
 * The result is sent through the target tab's own chat (`send_prompt` request → Session.send, queued
 * by the CLI while a turn runs), wrapped in `<tab-result from="…">` so the chat draws it as a block of
 * its own (TabResultMessage.vue) and SessionMonitor does not take it for the user moving on.
 * Waits live in memory only (not kept across a reload).
 */

import * as path from 'path';
import * as vscode from 'vscode';
import type { TerminalSessionStore } from '../terminal/terminalSessions';
import type { IWebViewService } from '../claude/services/webViewService';
import type { DiffManager } from '../diff/diffManager';
import type { SessionMonitor } from './sessionMonitor';
import { notify } from '../util/notify';

/** Files listed with a result. */
const FILES_LISTED = 20;

export class TabLinks implements vscode.Disposable {
  /** source tab → tabs waiting for it to finish */
  private readonly waits = new Map<string, Set<string>>();
  private readonly disposables: vscode.Disposable[] = [];
  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;

  constructor(
    private readonly tabs: TerminalSessionStore,
    private readonly webViews: IWebViewService,
    private readonly monitor: SessionMonitor,
    private readonly diffManager: DiffManager,
  ) {
    this.disposables.push(
      monitor.onTurnEnd((key) => this.finished(key)),
      tabs.onClosed((id) => this.forgetTab(id)),
    );
  }

  dispose(): void {
    for (const d of this.disposables.splice(0)) { d.dispose(); }
    this._onDidChange.dispose();
    this.waits.clear();
  }

  /** Tabs `target` waits for. */
  waitsFor(target: string): string[] {
    const out: string[] = [];
    for (const [source, targets] of this.waits) { if (targets.has(target)) { out.push(source); } }
    return out;
  }

  /** Sends `from`'s last answer to the Claude UI tab `to` now. */
  sendResult(from: string, to: string, reason: 'send' | 'watch' = 'send'): boolean {
    if (from === to || !this.tabs.isClaude(to)) { return false; }
    const answer = this.monitor.lastAnswer(from).trim();
    const files = this.diffManager.pendingFilesOf(from);
    if (!answer && !files.length) {
      notify(`"${this.title(from)}" has no result yet.`);
      return false;
    }
    const intro = reason === 'watch'
      ? `The tab "${this.title(from)}" you were waiting for has finished. Its last answer:`
      : `The user sent you the result of the tab "${this.title(from)}". Its last answer:`;
    const fileLines = files.slice(0, FILES_LISTED).map((f) => `- ${vscode.workspace.asRelativePath(f, false)}`);
    if (files.length > FILES_LISTED) { fileLines.push(`- … ${files.length - FILES_LISTED} more`); }
    const body = [
      intro,
      '',
      answer || '(no text answer)',
      ...(fileLines.length ? ['', `Files it changed (not reviewed yet):`, ...fileLines] : []),
    ].join('\n');
    postTabResult(this.webViews, to, this.title(from), reason, body);
    return true;
  }

  /** `target` waits for `source` to finish its next turn, then gets its result. */
  wait(source: string, target: string): boolean {
    if (source === target || !this.tabs.isClaude(target) || !this.has(source)) { return false; }
    if (this.reaches(target, source)) {
      notify(`"${this.title(source)}" is already waiting for "${this.title(target)}".`);
      return false;
    }
    let set = this.waits.get(source);
    if (!set) { set = new Set(); this.waits.set(source, set); }
    set.add(target);
    this._onDidChange.fire();
    return true;
  }

  unwait(source: string, target: string): void {
    const set = this.waits.get(source);
    if (!set?.delete(target)) { return; }
    if (!set.size) { this.waits.delete(source); }
    this._onDidChange.fire();
  }

  private finished(source: string): void {
    const set = this.waits.get(source);
    if (!set) { return; }
    this.waits.delete(source);
    for (const target of set) { this.sendResult(source, target, 'watch'); }
    this._onDidChange.fire();
  }

  /** Whether `from` waits, directly or through others, for `to` (a new wait must not close a loop). */
  private reaches(from: string, to: string): boolean {
    const seen = new Set<string>();
    const stack = [from];
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === to) { return true; }
      if (seen.has(cur)) { continue; }
      seen.add(cur);
      stack.push(...this.waitsFor(cur));
    }
    return false;
  }

  private forgetTab(id: string): void {
    let changed = this.waits.delete(id);
    for (const [source, set] of this.waits) {
      if (set.delete(id)) { changed = true; }
      if (!set.size) { this.waits.delete(source); }
    }
    if (changed) { this._onDidChange.fire(); }
  }

  private has(id: string): boolean {
    return this.tabs.tabs().some((t) => t.id === id);
  }

  private title(id: string): string {
    const title = this.tabs.tabs().find((t) => t.id === id)?.title ?? 'tab';
    return title.replace(/^↳\s*/, '') || path.basename(title);
  }
}

/**
 * Sends `body` into the chat of the Claude UI tab `to` as a `<tab-result>` block (send_prompt →
 * Session.send, queued by the CLI while a turn runs). Also used by sub sessions' call_parent.
 */
export function postTabResult(webViews: IWebViewService, to: string, fromTitle: string, reason: string, body: string): void {
  const text = `<tab-result from="${escapeAttr(fromTitle)}" reason="${escapeAttr(reason)}">\n${body}\n</tab-result>`;
  webViews.postMessage({
    type: 'request',
    requestId: `send-prompt-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    webviewId: to,
    request: { type: 'send_prompt', text },
  });
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
