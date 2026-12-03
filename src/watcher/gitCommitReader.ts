/**
 * gitCommitReader.ts
 *
 * Đọc một commit vừa tạo (reflog `commit:`) cho Agent mode kiểu Watch: file nào có trong
 * commit, và nội dung của chúng ở commit đó. Chạy git CLI, có timeout; lỗi thì trả rỗng,
 * file vẫn pending như trước.
 */

import { execFile } from 'child_process';
import * as path from 'path';

const TIMEOUT_MS = 10_000;
const MAX_BUFFER = 64 * 1024 * 1024;

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', ['-C', cwd, ...args], { timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER, encoding: 'utf8' },
      (error, stdout) => (error ? reject(error) : resolve(stdout)));
  });
}

/** Absolute paths of the files changed by `sha` (the initial commit included). */
export async function committedFiles(folder: string, sha: string): Promise<{ root: string; files: string[] }> {
  const root = (await git(folder, ['rev-parse', '--show-toplevel'])).trim();
  const out = await git(root, ['diff-tree', '--root', '--no-commit-id', '--name-only', '-r', '-z', sha]);
  const files = out.split('\0').filter((rel) => rel.length > 0).map((rel) => path.join(root, rel));
  return { root, files };
}

/** Content of `absPath` at `sha`; null when the file is not in that commit's tree (deleted). */
export async function contentAt(root: string, sha: string, absPath: string): Promise<string | null> {
  const rel = path.relative(root, absPath).split(path.sep).join('/');
  try {
    return await git(root, ['show', `${sha}:${rel}`]);
  } catch {
    return null;
  }
}
