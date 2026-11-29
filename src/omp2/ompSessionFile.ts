import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

/**
 * Which omp session an OMP tab is in, read from the session files omp writes
 * under `<agentDir>/sessions/<cwd-name>/*.jsonl` (line 1 `{type:"title"}`, line 2
 * `{type:"session", id, cwd}`, then one entry per line). The TUI never says its
 * session id, so the tab looks for the file that was just written and holds the
 * last message the user sent; that id reopens the conversation after a reload
 * (`omp --resume <id>`).
 */

/** omp's data folder (`PI_CODING_AGENT_DIR` overrides it) */
export function ompAgentDir(): string {
  return process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), '.omp', 'agent');
}

/** `/home/u/repo` → `-repo`, `/tmp` → `-tmp` (home prefix stripped, separators → `-`) */
export function ompSessionDirName(cwd: string): string {
  const resolved = path.resolve(cwd);
  const home = os.homedir();
  const lower = process.platform === 'win32' ? (p: string) => p.toLowerCase() : (p: string) => p;
  let rest = resolved;
  if (lower(resolved) === lower(home)) {
    rest = '';
  } else if (lower(resolved).startsWith(lower(home)) && /[\\/]/.test(resolved[home.length] ?? '')) {
    rest = resolved.slice(home.length);
  }
  return rest.replace(/[\\/:]/g, '-');
}

/** Bytes read from the end of a session file when looking for the last user message. */
const TAIL_BYTES = 256 * 1024;

/**
 * The id of the session file in `cwd`'s folder written in the last `withinMs`
 * that contains `userText` (as JSON-escaped text), newest first.
 */
export async function findOmpSessionId(cwd: string, userText: string, withinMs = 120000): Promise<string | undefined> {
  const needle = JSON.stringify(userText).slice(1, -1);
  if (!needle.trim()) return undefined;
  const dir = path.join(ompAgentDir(), 'sessions', ompSessionDirName(cwd));
  let names: string[];
  try {
    names = (await fs.readdir(dir)).filter((n) => n.endsWith('.jsonl'));
  } catch {
    return undefined;
  }
  const now = Date.now();
  const recent = (await Promise.all(names.map(async (name) => {
    const file = path.join(dir, name);
    try {
      const st = await fs.stat(file);
      return { file, mtime: st.mtimeMs, size: st.size };
    } catch {
      return undefined;
    }
  }))).filter((f): f is { file: string; mtime: number; size: number } => !!f && now - f.mtime <= withinMs)
    .sort((a, b) => b.mtime - a.mtime);
  for (const f of recent) {
    let handle: fs.FileHandle | undefined;
    try {
      handle = await fs.open(f.file, 'r');
      const len = Math.min(TAIL_BYTES, f.size);
      const tail = Buffer.alloc(len);
      await handle.read(tail, 0, len, f.size - len);
      if (!tail.toString('utf8').includes(needle)) continue;
      const head = Buffer.alloc(Math.min(8192, f.size));
      await handle.read(head, 0, head.length, 0);
      for (const line of head.toString('utf8').split('\n').slice(0, 5)) {
        try {
          const entry = JSON.parse(line);
          if (entry && entry.type === 'session' && typeof entry.id === 'string') return entry.id;
        } catch { /* partial line */ }
      }
    } catch {
      /* unreadable: try the next one */
    } finally {
      await handle?.close();
    }
  }
  return undefined;
}
