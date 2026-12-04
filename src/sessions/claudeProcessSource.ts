/**
 * claudeProcessSource.ts
 *
 * `claude` sessions that are not Claude UI tabs of this window: the CLI in a terminal tab, or
 * anywhere else (another VS Code window, an outside terminal) when its cwd is inside a
 * workspace folder. Every running Claude Code session registers itself in
 * `<config>/sessions/<pid>.json` ({ pid, sessionId, cwd, status, name, … }) and writes its
 * transcript to `<config>/projects/<cwd with non-alnum → '-'>/<sessionId>.jsonl`.
 *
 * Both are Claude Code internals, not a published API: everything here is read defensively
 * and a session that cannot be read is simply not listed. Linux only for now (terminal tabs
 * are matched to the CLI through /proc parent pids).
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { TerminalSessionStore } from '../terminal/terminalSessions';
import { SessionMonitor } from './sessionMonitor';
import { coalesce } from '../util/coalesce';

const SCAN_INTERVAL_MS = 4000;
/** First read of a transcript only looks at its tail. */
const FIRST_READ_BYTES = 256 * 1024;
const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

interface Registered {
  pid: number;
  sessionId: string;
  cwd: string;
  status?: string;
  name?: string;
  entrypoint?: string;
}

interface Tail {
  file: string;
  offset: number;
  /** Transcript state: a turn is open (user message without the final answer yet). */
  busy: boolean;
}

function configDir(): string {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

function isInside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export class ClaudeProcessSource implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private readonly tails = new Map<string, Tail>();
  private readonly startedAt = Date.now();
  private watcher: fs.FSWatcher | undefined;
  private timer: NodeJS.Timeout | undefined;
  private readonly scanSoon = coalesce(() => void this.scan(), 300, 1000);
  private scanning = false;

  constructor(
    private readonly monitor: SessionMonitor,
    private readonly tabs: TerminalSessionStore,
    /** `(filePath, key, at)`: the transcript says this session wrote the file. */
    private readonly onWrite: (filePath: string, key: string, at: number) => void,
  ) {
    if (process.platform !== 'linux') { return; }
    const dir = path.join(configDir(), 'sessions');
    try {
      this.watcher = fs.watch(dir, () => this.scanSoon.schedule());
      this.watcher.on('error', () => undefined);
    } catch {
      // No sessions folder yet: the interval below still picks sessions up.
    }
    this.timer = setInterval(() => this.scanSoon.schedule(), SCAN_INTERVAL_MS);
    this.disposables.push(tabs.onCreated(() => this.scanSoon.schedule()), tabs.onClosed(() => this.scanSoon.schedule()));
    this.scanSoon.schedule();
  }

  dispose(): void {
    this.watcher?.close();
    if (this.timer) { clearInterval(this.timer); }
    this.scanSoon.dispose();
    for (const d of this.disposables.splice(0)) { d.dispose(); }
  }

  private async scan(): Promise<void> {
    if (this.scanning) { return; }
    this.scanning = true;
    try {
      await this.scanOnce();
    } catch {
      // A malformed registry entry or an unreadable /proc must never break the extension.
    } finally {
      this.scanning = false;
    }
  }

  private async scanOnce(): Promise<void> {
    const folders = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
    const tabs = this.tabs.tabs();
    const ownedSessions = new Set(tabs.map((t) => t.claudeSessionId).filter((id): id is string => !!id));
    const terminalByPid = new Map<number, string>();
    for (const t of tabs) {
      if (t.kind === 'terminal' && t.pid) { terminalByPid.set(t.pid, t.id); }
    }
    const registry = (await readRegistry())
      .filter((reg) => !ownedSessions.has(reg.sessionId) && fs.existsSync(`/proc/${reg.pid}`));
    const parents = registry.length > 0 ? await readParents() : new Map<number, number>();

    const seen = new Set<string>();
    for (const reg of registry) {
      // Walk up from the CLI: a terminal tab's shell means "claude in that tab"; this extension
      // host means a Claude UI tab of this window whose session id is not known yet (skip it).
      let tabId: string | undefined;
      let ours = false;
      for (let pid: number | undefined = reg.pid, hops = 0; pid && pid > 1 && hops < 32; pid = parents.get(pid), hops++) {
        tabId = terminalByPid.get(pid);
        if (tabId) { break; }
        if (pid === process.pid) { ours = true; break; }
      }
      if (ours) { continue; }
      if (!tabId && !folders.some((f) => isInside(reg.cwd, f))) { continue; }
      const key = tabId ?? 'ext:' + reg.sessionId;
      seen.add(key);
      // Sessions of one folder share a derived name; the id start tells them apart.
      const label = `${reg.name || path.basename(reg.cwd)} [${reg.sessionId.slice(0, 6)}]`;
      const t = this.monitor.track(key, tabId ? 'terminal' : 'external', tabId ? '' : label, tabId);
      this.monitor.setClaudeConversation(t, { sessionId: reg.sessionId, cwd: reg.cwd });
      if (reg.status === 'waiting' || reg.status === 'blocked') {
        this.monitor.needs(t, 'Waiting for your answer');
      } else if (t.needs) {
        this.monitor.needs(t, undefined);
      }
      await this.readTranscript(key, reg, t);
      if (reg.status === 'idle' && t.busy) {
        this.monitor.turnEnd(t, undefined);
      } else if (reg.status === 'busy' && !t.busy) {
        this.monitor.working(t);
      }
    }
    // Sessions gone from the registry (exited): drop external ones, and terminal-tab ones.
    for (const key of [...this.tails.keys()]) {
      if (!seen.has(key)) {
        this.tails.delete(key);
        this.monitor.forget(key);
      }
    }
  }

  private async readTranscript(key: string, reg: Registered, t: Parameters<SessionMonitor['userMessage']>[0]): Promise<void> {
    const file = path.join(configDir(), 'projects', reg.cwd.replace(/[^a-zA-Z0-9]/g, '-'), reg.sessionId + '.jsonl');
    let tail = this.tails.get(key);
    if (!tail || tail.file !== file) {
      tail = { file, offset: -1, busy: false };
      this.tails.set(key, tail);
    }
    let size: number;
    try {
      size = (await fs.promises.stat(file)).size;
    } catch {
      return;
    }
    if (tail.offset < 0) { tail.offset = Math.max(0, size - FIRST_READ_BYTES); }
    if (size < tail.offset) { tail.offset = 0; }
    if (size === tail.offset) { return; }
    const handle = await fs.promises.open(file, 'r');
    let text: string;
    try {
      const buf = Buffer.alloc(size - tail.offset);
      await handle.read(buf, 0, buf.length, tail.offset);
      text = buf.toString('utf8');
    } finally {
      await handle.close();
    }
    const lastNewline = text.lastIndexOf('\n');
    if (lastNewline < 0) { return; }
    const firstRead = tail.offset > 0 && tail.offset === Math.max(0, size - FIRST_READ_BYTES);
    tail.offset += Buffer.byteLength(text.slice(0, lastNewline + 1), 'utf8');
    const lines = text.slice(0, lastNewline).split('\n');
    if (firstRead) { lines.shift(); }
    for (const line of lines) {
      let entry: any;
      try { entry = JSON.parse(line); } catch { continue; }
      this.applyEntry(key, entry, t);
    }
  }

  private applyEntry(key: string, entry: any, t: Parameters<SessionMonitor['userMessage']>[0]): void {
    if (!entry || entry.isSidechain === true) { return; }
    const at = Date.parse(entry.timestamp ?? '') || Date.now();
    const live = at >= this.startedAt;
    const content = entry.message?.content;
    if (entry.type === 'user') {
      if (entry.isMeta === true) { return; }
      const isToolResult = Array.isArray(content) && content.some((b: any) => b?.type === 'tool_result');
      if (isToolResult) { return; }
      const hasText = typeof content === 'string'
        ? content.trim().length > 0
        : Array.isArray(content) && content.some((b: any) => b?.type === 'text' && String(b.text ?? '').trim());
      if (hasText && live) { this.monitor.userMessage(t, at); }
    } else if (entry.type === 'assistant' && Array.isArray(content)) {
      if (typeof entry.message?.model === 'string') { this.monitor.setClaudeConversation(t, { model: entry.message.model }); }
      this.monitor.assistantContent(t, content, live);
      for (const block of content) {
        if (block?.type !== 'tool_use') { continue; }
        const filePath = block.input?.file_path ?? block.input?.notebook_path;
        if (WRITE_TOOLS.has(String(block.name ?? '')) && typeof filePath === 'string') { this.onWrite(filePath, key, at); }
      }
      if (live && entry.message?.stop_reason === 'end_turn') { this.monitor.turnEnd(t, undefined); }
    }
  }
}

async function readRegistry(): Promise<Registered[]> {
  const dir = path.join(configDir(), 'sessions');
  let names: string[];
  try {
    names = await fs.promises.readdir(dir);
  } catch {
    return [];
  }
  const out: Registered[] = [];
  await Promise.all(names.filter((n) => n.endsWith('.json')).map(async (name) => {
    try {
      const data = JSON.parse(await fs.promises.readFile(path.join(dir, name), 'utf8'));
      if (typeof data?.pid === 'number' && typeof data.sessionId === 'string' && typeof data.cwd === 'string') {
        out.push({
          pid: data.pid,
          sessionId: data.sessionId,
          cwd: data.cwd,
          status: typeof data.status === 'string' ? data.status : undefined,
          name: typeof data.name === 'string' ? data.name : undefined,
          entrypoint: typeof data.entrypoint === 'string' ? data.entrypoint : undefined,
        });
      }
    } catch {
      // Being rewritten, or not ours.
    }
  }));
  return out;
}

/** pid -> parent pid, from /proc/<pid>/stat. */
async function readParents(): Promise<Map<number, number>> {
  const parents = new Map<number, number>();
  let entries: string[];
  try {
    entries = await fs.promises.readdir('/proc');
  } catch {
    return parents;
  }
  await Promise.all(entries.filter((e) => /^\d+$/.test(e)).map(async (pid) => {
    try {
      const stat = await fs.promises.readFile(`/proc/${pid}/stat`, 'utf8');
      // "pid (comm) state ppid ..." — comm may contain spaces and parentheses.
      const rest = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      parents.set(Number(pid), Number(rest[1]));
    } catch {
      // Exited meanwhile.
    }
  }));
  return parents;
}
