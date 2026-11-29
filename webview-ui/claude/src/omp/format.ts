/** OMP2 UI: small formatting helpers shared by the node components. */

/** TSP gap tokens → px */
export const GAP: Record<string, string> = { none: '0', xs: '2px', sm: '4px', md: '8px', lg: '14px', xl: '20px' };

/** Spans: a string, or [{ t, s?, href? }] where s holds space-separated style tokens. */
export type Span = string | { t?: unknown; s?: string; href?: string };

export function plainText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) {
    return value.map((sp) => (typeof sp === 'string' ? sp : sp && (sp as any).t != null ? String((sp as any).t) : '')).join('');
  }
  return '';
}

/** omp icon names → codicons */
const CODICONS: Record<string, string> = {
  check: 'check', success: 'pass', done: 'check', error: 'error', close: 'close', x: 'close',
  'x-circle': 'error', warning: 'warning', info: 'info', chev: 'chevron-down', 'chev-down': 'chevron-down',
  'chev-right': 'chevron-right', 'chev-up': 'chevron-up', copy: 'copy', rewind: 'discard', model: 'sparkle',
  cpu: 'chip', skill: 'mortar-board', history: 'history', settings: 'settings-gear', gear: 'gear',
  keyboard: 'keyboard', download: 'cloud-download', lightbulb: 'lightbulb', eraser: 'clear-all',
  plan: 'checklist', tokens: 'symbol-numeric', context: 'pie-chart', 'context.compaction': 'fold',
  'git-branch': 'git-branch', branch: 'git-branch', folder: 'folder', 'scratch-folder': 'folder', file: 'file',
  search: 'search', trash: 'trash', tools: 'tools', signIn: 'sign-in', signOut: 'sign-out', compress: 'fold',
  list: 'list-unordered', sparkles: 'sparkle', plugins: 'extensions', extension: 'extensions',
  appearance: 'color-mode', interaction: 'symbol-event', memory: 'database', files: 'files', shell: 'terminal',
  bash: 'terminal', tasks: 'tasklist', providers: 'cloud', restart: 'debug-restart', loop: 'sync', fast: 'zap',
  wave: 'pulse', gauge: 'dashboard', prompt: 'comment', agents: 'organization', compass: 'compass',
  globe: 'globe', edit: 'edit', pencil: 'edit', swap: 'arrow-swap', task: 'hubot', cart: 'package',
  goal: 'target', stethoscope: 'debug-alt', shield: 'shield', handoff: 'arrow-right', pin: 'pin', rule: 'law',
  action: 'play', clipboard: 'clippy', todo: 'checklist', advisor: 'comment-discussion', refresh: 'refresh',
  read: 'eye', folderMove: 'file-symlink-directory', pause: 'debug-pause', mcp: 'plug', stats: 'graph',
  export: 'export', tree: 'list-tree', inbox: 'inbox', computer: 'device-desktop', share: 'live-share',
  vibrate: 'bell', users: 'organization', prewalk: 'debug-step-over', plus: 'add', session: 'symbol-namespace',
  jobs: 'server-process', question: 'question', host: 'server', news: 'megaphone', package: 'package',
  expand: 'expand-all', write: 'new-file', eval: 'debug-console', stop: 'debug-stop', bug: 'bug',
  folderPlus: 'new-folder', folderMinus: 'remove', voice: 'mic', user: 'account', box: 'package',
  ask: 'question', broadcast: 'broadcast', rocket: 'rocket', redo: 'redo', hammer: 'tools',
  power: 'debug-disconnect', 'corner-down-right': 'reply', message: 'comment', wrench: 'tools',
  brain: 'lightbulb-sparkle', type: 'text-size', commit: 'git-commit', wand: 'wand', provider: 'cloud',
  lock: 'lock', key: 'key', link: 'link', mail: 'mail', star: 'star-empty', bell: 'bell', home: 'home',
  calendar: 'calendar', clock: 'clock', timer: 'watch', image: 'file-media', code: 'code', terminal: 'terminal',
  diff: 'diff', github: 'github', cloud: 'cloud', run: 'run', play: 'play', filter: 'filter',
  sort: 'list-ordered', more: 'ellipsis', menu: 'menu',
};

/** The codicon for an omp icon name ('' when there is none) */
export function codiconOf(name: unknown): string {
  const s = String(name || '');
  return CODICONS[s] || CODICONS[s.split(/[.:]/)[0]] || '';
}

/** omp key names ("escape", "enter") as shown on keys */
export function keyLabel(k: unknown): string {
  const map: Record<string, string> = {
    escape: 'esc', enter: '⏎', return: '⏎', up: '↑', down: '↓', left: '←', right: '→', tab: '⇥',
    shift: '⇧', backspace: '⌫', space: '␣',
  };
  const s = String(k);
  return map[s.toLowerCase()] || (s.length === 1 ? s : s.charAt(0).toUpperCase() + s.slice(1));
}

export function fmtElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return s + 's';
  const m = Math.floor(s / 60);
  if (m < 60) return m + 'm' + String(s % 60).padStart(2, '0') + 's';
  return Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0') + 'm';
}

export function compactNumber(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return +(v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
  if (a >= 1e3) return +(v / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k';
  return String(v);
}

/** A picker fact by its column format (num, price, time, dim) */
export function formatFact(v: unknown, format?: string): unknown {
  if (Array.isArray(v)) return v;
  if (format === 'time' && typeof v === 'number') {
    const ms = v > 1e12 ? v : v * 1000;
    const ago = Date.now() - ms;
    if (ago >= 0 && ago < 86400000) return fmtElapsed(ago) + ' ago';
    return new Date(ms).toLocaleDateString();
  }
  return typeof v === 'number' ? compactNumber(v) : String(v ?? '');
}

/** omp spinner styles → frames */
export const SPINNER_FRAMES: Record<string, string[]> = {
  dots: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
  starburst: ['✶', '✸', '✹', '✺', '✹', '✷'],
  line: ['-', '\\', '|', '/'],
  arc: ['◜', '◠', '◝', '◞', '◡', '◟'],
  circle: ['◐', '◓', '◑', '◒'],
  pulse: ['·', '•', '●', '•'],
  braille: ['⣾', '⣽', '⣻', '⢿', '⡿', '⣟', '⣯', '⣷'],
};

/** Tool / item status → codicon (running and pending spin) */
export function statusIcon(status: unknown): { icon: string; spin: boolean; tone: string } {
  const s = String(status || '');
  if (s === 'running' || s === 'pending' || s === 'active' || s === 'in_progress') return { icon: 'loading', spin: true, tone: '' };
  if (s === 'done' || s === 'completed' || s === 'success') return { icon: 'check', spin: false, tone: 'success' };
  if (s === 'error' || s === 'failed') return { icon: 'error', spin: false, tone: 'error' };
  if (s === 'aborted' || s === 'abandoned') return { icon: 'circle-slash', spin: false, tone: 'muted' };
  if (s === 'blocked') return { icon: 'warning', spin: false, tone: 'warning' };
  return { icon: '', spin: false, tone: '' };
}

/** Strips the -dN depth suffix omp puts on tree rows (omp.app.git.file-d2) */
export function baseRole(role: unknown): string {
  return typeof role === 'string' ? role.replace(/-d\d+$/, '') : '';
}
