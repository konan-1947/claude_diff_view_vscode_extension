import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

/**
 * How to start `cliPath` with `args`. Since Node 18.20 / 20.12 (CVE-2024-27980)
 * a `.cmd` / `.bat` cannot be spawned without a shell (EINVAL), so on Windows
 * those go through cmd.exe, each argument quoted (`/s` strips the outer quotes).
 */
export function commandLine(cliPath: string, args: string[]): { file: string; args: string[]; verbatim: boolean } {
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(cliPath)) {
    const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;
    return {
      file: process.env.ComSpec || 'cmd.exe',
      args: ['/d', '/s', '/c', `"${[cliPath, ...args].map(quote).join(' ')}"`],
      verbatim: true,
    };
  }
  return { file: cliPath, args, verbatim: false };
}

/** `ai-cli-diff-view.ompCliPath`, else `omp` on PATH, else well-known install dirs. */
export function findOmpCli(): string {
  const configured = vscode.workspace.getConfiguration('ai-cli-diff-view').get<string>('ompCliPath')?.trim();
  if (configured) return configured;
  const exe = process.platform === 'win32' ? ['omp.exe', 'omp.cmd', 'omp'] : ['omp'];
  const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  dirs.push(path.join(os.homedir(), '.local', 'bin'), path.join(os.homedir(), '.bun', 'bin'), '/usr/local/bin', '/opt/homebrew/bin');
  for (const dir of dirs) {
    for (const name of exe) {
      const candidate = path.join(dir, name);
      try {
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch { /* not here */ }
    }
  }
  return 'omp';
}
