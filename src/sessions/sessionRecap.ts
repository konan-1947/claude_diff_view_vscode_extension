/**
 * The idle line of a session card is the CLI's own `/recap` of the conversation (1-2 sentences:
 * the goal, where it stands, the next step), not its last message. While a turn runs the card
 * still shows what it is doing (sessionMonitor.ts).
 *
 * Run once per finished turn, right away, while the conversation's prompt cache is warm (it then
 * costs one short request, ~0.025 USD per 100k tokens of context at list price; a cold cache costs
 * ~10x): `claude -p /recap --resume <id> --fork-session --no-session-persistence` in the
 * session's cwd. The fork leaves the conversation untouched and writes no transcript. With the
 * model of its last answer, the request reuses the conversation's cache.
 */

import { spawn } from 'child_process';
import * as vscode from 'vscode';
import { locateClaudeCli } from '../claude/cliLocator';
import type { SessionKey } from '../diff/attributionLedger';
import type { SessionMonitor } from './sessionMonitor';

/** Wait after the turn ends, so the CLI has written the transcript's last lines. */
const SETTLE_MS = 1500;
/** Recaps running at once. */
const MAX_RUNNING = 2;
const TIMEOUT_MS = 90_000;
/** `--settings` that lets a Code Mode conversation be resumed (the CLI refuses it otherwise). */
const CODE_MODE_SETTINGS = JSON.stringify({ env: { CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '1' } });

export class SessionRecaps implements vscode.Disposable {
  private readonly timers = new Map<SessionKey, NodeJS.Timeout>();
  /** Keys waiting for a slot, in order (one entry per key: the newest turn wins). */
  private readonly queue: SessionKey[] = [];
  private running = 0;
  /** Conversations that need Code Mode to be resumed. */
  private readonly codeMode = new Set<string>();
  private readonly disposables: vscode.Disposable[] = [];
  private disposed = false;

  constructor(
    private readonly monitor: SessionMonitor,
    private readonly extensionPath: string,
    private readonly log: (line: string) => void = () => undefined,
  ) {
    this.disposables.push(monitor.onTurnEnd((key) => this.schedule(key)));
  }

  dispose(): void {
    this.disposed = true;
    for (const timer of this.timers.values()) { clearTimeout(timer); }
    this.timers.clear();
    this.queue.length = 0;
    for (const d of this.disposables.splice(0)) { d.dispose(); }
  }

  private schedule(key: SessionKey): void {
    const old = this.timers.get(key);
    if (old) { clearTimeout(old); }
    this.timers.set(key, setTimeout(() => {
      this.timers.delete(key);
      if (!this.queue.includes(key)) { this.queue.push(key); }
      this.pump();
    }, SETTLE_MS));
  }

  private pump(): void {
    while (!this.disposed && this.running < MAX_RUNNING && this.queue.length) {
      const key = this.queue.shift()!;
      // Read now: a turn that started meanwhile has no recap to wait for
      const target = this.monitor.recapTarget(key);
      if (!target) { continue; }
      this.running++;
      void this.recap(target)
        .then((text) => { if (text) { this.monitor.setRecap(key, target.turn, text); } })
        .catch((error) => this.log(`[recap] ${key}: ${error instanceof Error ? error.message : String(error)}`))
        .finally(() => { this.running--; this.pump(); });
    }
  }

  private async recap(target: { sessionId: string; cwd: string; model?: string }): Promise<string | undefined> {
    const first = await this.run(target, this.codeMode.has(target.sessionId));
    if (first.ok) { return first.text; }
    // A Code Mode conversation is only resumed with Code Mode on (and the CLI says so for free)
    if (!this.codeMode.has(target.sessionId) && /code mode/i.test(first.text)) {
      this.codeMode.add(target.sessionId);
      const again = await this.run(target, true);
      if (again.ok) { return again.text; }
      throw new Error(again.text);
    }
    throw new Error(first.text);
  }

  private async run(target: { sessionId: string; cwd: string; model?: string }, codeMode: boolean): Promise<{ ok: boolean; text: string }> {
    const cli = await locateClaudeCli(this.extensionPath);
    if (!cli) { return { ok: false, text: 'claude CLI not found' }; }
    const args = [
      '-p', '/recap', '--resume', target.sessionId, '--fork-session', '--no-session-persistence',
      '--output-format', 'json',
      ...(target.model ? ['--model', target.model] : []),
      ...(codeMode ? ['--settings', CODE_MODE_SETTINGS] : []),
    ];
    const [command, argv] = /\.(c|m)?js$/i.test(cli.path) ? ['node', [cli.path, ...args]] : [cli.path, args];
    const env = { ...process.env };
    // Not a nested session of a Claude Code that started this VS Code
    delete env.CLAUDECODE;
    delete env.CLAUDE_CODE_ENTRYPOINT;
    const out = await new Promise<{ code: number | null; stdout: string }>((resolve, reject) => {
      const proc = spawn(command, argv, { cwd: target.cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      let stdout = '';
      proc.stdout.on('data', (chunk) => { stdout += chunk; });
      proc.stderr.on('data', () => undefined);
      const timer = setTimeout(() => proc.kill(), TIMEOUT_MS);
      proc.on('error', (error) => { clearTimeout(timer); reject(error); });
      proc.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout }); });
    });
    let result: any;
    try {
      result = JSON.parse(out.stdout.trim().split('\n').pop() ?? '');
    } catch {
      return { ok: false, text: out.stdout.trim().slice(0, 300) || `exit ${out.code}` };
    }
    if (result?.is_error || typeof result?.result !== 'string') {
      const errors = Array.isArray(result?.errors) ? result.errors.join(' ') : String(result?.result ?? '');
      return { ok: false, text: errors || `exit ${out.code}` };
    }
    const usage = result.model_usage_since_last_result ?? {};
    const cost = Object.values(usage).reduce((sum: number, u: any) => sum + (typeof u?.costUSD === 'number' ? u.costUSD : 0), 0);
    this.log(`[recap] ${target.sessionId.slice(0, 8)} ${result.duration_ms ?? '?'}ms ~${cost.toFixed(3)} USD`);
    return { ok: true, text: result.result.trim() };
  }
}
