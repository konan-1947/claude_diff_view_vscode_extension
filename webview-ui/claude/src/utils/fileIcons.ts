/**
 * File type icon for a file name: an SVG from the extension's media/file-icons (the set
 * the Pending Files tree uses, src/views/pendingTree.ts), bundled into the app as data
 * URLs: the srcdoc iframe cannot load the extension's resource URLs itself (22 KB in all).
 */
const ICONS = import.meta.glob('../../../../media/file-icons/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const URLS: Record<string, string> = {};
for (const [path, url] of Object.entries(ICONS)) URLS[path.slice(path.lastIndexOf('/') + 1, -4)] = url;

const BY_EXT: Record<string, string> = {
  ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'react_ts',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'react',
  css: 'css', scss: 'sass', sass: 'sass', less: 'less',
  html: 'html', htm: 'html', json: 'json', jsonc: 'json', json5: 'json',
  md: 'markdown', mdx: 'markdown', py: 'python', pyi: 'python', rs: 'rust', go: 'go',
  java: 'java', kt: 'kotlin', kts: 'kotlin', rb: 'ruby', php: 'php',
  c: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', h: 'h', hpp: 'hpp', cs: 'csharp',
  sh: 'console', bash: 'console', zsh: 'console', ps1: 'console', bat: 'console', cmd: 'console',
  yaml: 'yaml', yml: 'yaml', toml: 'toml', xml: 'xml', svg: 'svg', vue: 'vue', svelte: 'svelte',
  sql: 'database', graphql: 'graphql', gql: 'graphql', prisma: 'prisma',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', ico: 'image', bmp: 'image',
  pdf: 'pdf', zip: 'zip', gz: 'zip', tgz: 'zip', tar: 'zip', '7z': 'zip', rar: 'zip',
  lock: 'lock', txt: 'document', log: 'document',
};
const BY_NAME: Record<string, string> = {
  dockerfile: 'docker', '.dockerignore': 'docker', 'docker-compose.yml': 'docker', 'docker-compose.yaml': 'docker',
  '.gitignore': 'git', '.gitattributes': 'git', '.gitmodules': 'git',
  'package-lock.json': 'lock', 'yarn.lock': 'lock', 'pnpm-lock.yaml': 'lock', 'bun.lockb': 'lock',
};

export function fileIconUrl(fileName: string, isDirectory = false): string | undefined {
  if (isDirectory) return URLS.folder;
  const name = (fileName.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '').toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
  return URLS[BY_NAME[name] || BY_EXT[ext] || 'file'] ?? URLS.file;
}
