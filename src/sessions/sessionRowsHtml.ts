/**
 * The Sessions list (SessionRow[] → HTML), drawn the same way in the Agent mode Changes panel
 * (side bar page) and in the terminal's Sessions menu (res/webview/sessionsMenu.js). It follows
 * the Claude UI's design language: colours are the foreground at fixed opacities, 14px side
 * padding, rows that only change background on hover, the CLI's spinner and tool lines.
 * Every row is exactly three lines high (expanding the step list is the user's own action) and
 * rows keep tab order whatever their state, so nothing moves while sessions work.
 *
 * Hooks for the host page: `[data-focus-tab]` (row of a tab of this window),
 * `[data-expand]` (toggle a row's `.expanded`), `[data-open-files]`, `[data-seen-session]`,
 * `[data-since]` (ms; the page refreshes the relative time).
 */

import { ICON_CLAWD_SVG, ICON_OMP_SVG, ICON_TERMINAL_SVG } from '../terminal/brandIcons';
import { SessionRow } from './sessionTypes';
import { renderPendingTree } from '../views/pendingTree';

export const SESSION_LIST_CSS = `
  /* Tokens of the Claude UI (webview-ui/claude/src/styles/claude-theme.css): every colour is the
     foreground at a fixed opacity, so light and dark themes both work. */
  .ss-list {
    --ss-fg: var(--vscode-foreground);
    --ss-fg-74: color-mix(in srgb, var(--ss-fg) 74%, transparent);
    --ss-fg-66: color-mix(in srgb, var(--ss-fg) 66%, transparent);
    --ss-fg-52: color-mix(in srgb, var(--ss-fg) 52%, transparent);
    --ss-fg-36: color-mix(in srgb, var(--ss-fg) 36%, transparent);
    --ss-fg-12: color-mix(in srgb, var(--ss-fg) 12%, transparent);
    --ss-fg-8: color-mix(in srgb, var(--ss-fg) 8%, transparent);
    --ss-warn: var(--vscode-editorWarning-foreground, #cca700);
    --ss-ok: var(--vscode-testing-iconPassed, #73c991);
    --ss-err: var(--vscode-errorForeground, #f14c4c);
    --ss-claude: #d97757;
    color: var(--ss-fg);
    font-family: var(--vscode-font-family);
    font-size: 13px;
  }
  .ss-head { display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 14px; font-size: 12px; color: var(--ss-fg-66); }
  .ss-head-count { color: var(--ss-fg-36); }
  .ss-head-note { margin-left: auto; color: var(--ss-warn); }
  .ss-note { padding: 18px 14px; font-size: 12px; color: var(--ss-fg-52); }
  .ss-row { position: relative; display: grid; grid-template-columns: 16px minmax(0, 1fr); column-gap: 9px; padding: 7px 14px; cursor: pointer; transition: background-color 100ms ease; outline: none; }
  .ss-row:hover { background: var(--ss-fg-8); }
  .ss-row.current { background: var(--ss-fg-8); }
  .ss-row.current::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 2px; border-radius: 1px; background: var(--vscode-focusBorder, var(--ss-fg-36)); }
  .ss-row:focus-visible { box-shadow: inset 0 0 0 1px var(--vscode-focusBorder, #007fd4); }
  .ss-row.outside { cursor: default; }
  .ss-icon { position: relative; width: 16px; height: 18px; display: flex; align-items: center; justify-content: center; color: var(--ss-fg-66); }
  .ss-icon svg { display: block; width: 16px; height: 16px; }
  .ss-badge { display: none; position: absolute; right: -3px; bottom: 0; width: 7px; height: 7px; border-radius: 50%; box-shadow: 0 0 0 2px var(--ss-bg, var(--vscode-sideBar-background)); }
  .ss-row.state-needs .ss-badge, .ss-row.state-doneUnseen .ss-badge, .ss-row.state-error .ss-badge { display: block; }
  .ss-row.state-needs .ss-badge { background: var(--ss-warn); }
  .ss-row.state-doneUnseen .ss-badge { background: var(--ss-ok); }
  .ss-row.state-error .ss-badge { background: var(--ss-err); }
  .ss-main { min-width: 0; }
  .ss-line { display: flex; align-items: center; gap: 8px; height: 18px; line-height: 18px; min-width: 0; white-space: nowrap; }
  .ss-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .ss-row.state-doneUnseen .ss-title, .ss-row.state-needs .ss-title { font-weight: 600; }
  .ss-row.state-idle .ss-title { color: var(--ss-fg-74); }
  .ss-tag { flex: 0 0 auto; padding: 0 6px; height: 16px; line-height: 16px; border-radius: 4px; font-size: 11px; }
  .ss-tag.needs { color: var(--ss-warn); background: color-mix(in srgb, var(--ss-warn) 14%, transparent); }
  .ss-tag.unseen { color: var(--ss-ok); background: color-mix(in srgb, var(--ss-ok) 14%, transparent); }
  .ss-agents, .ss-time { flex: 0 0 auto; font-size: 12px; color: var(--ss-fg-52); }
  .ss-expand { flex: 0 0 auto; width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--ss-fg-52); cursor: pointer; opacity: 0; transition: opacity 100ms ease, background-color 100ms ease; }
  .ss-row:hover .ss-expand, .ss-row:focus-within .ss-expand, .ss-row.expanded .ss-expand { opacity: 1; }
  .ss-expand:hover { background: var(--ss-fg-8); color: var(--ss-fg); }
  .ss-expand svg { transition: transform 100ms ease; }
  .ss-row.expanded .ss-expand svg { transform: rotate(90deg); }
  .ss-doing { font-size: 12px; color: var(--ss-fg-66); overflow: hidden; text-overflow: ellipsis; }
  .ss-doing .ss-mark { flex: 0 0 auto; width: 12px; text-align: center; color: var(--ss-fg-36); }
  .ss-doing .ss-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .ss-row.state-working .ss-mark { color: var(--ss-claude); font-size: 13px; }
  .ss-row.state-working .ss-mark::before { content: '·'; animation: ss-spin 1.2s steps(1, end) infinite; }
  .ss-row.state-needs .ss-doing { color: var(--ss-warn); }
  .ss-row.state-needs .ss-mark { color: var(--ss-warn); }
  .ss-row.state-error .ss-doing { color: var(--ss-err); }
  .ss-row.state-idle .ss-doing { color: var(--ss-fg-52); }
  .ss-code { font-family: var(--vscode-editor-font-family, monospace); font-size: 12px; }
  @keyframes ss-spin {
    0% { content: '·'; } 9% { content: '✢'; } 18% { content: '*'; } 27% { content: '✶'; } 36% { content: '✻'; } 45% { content: '✽'; }
    54% { content: '✻'; } 63% { content: '✶'; } 72% { content: '*'; } 81% { content: '✢'; } 90% { content: '·'; }
  }
  .ss-changes { font-size: 12px; color: var(--ss-fg-52); }
  .ss-files { display: inline-flex; align-items: center; gap: 6px; height: 18px; padding: 0 6px; margin-left: -6px; border: 0; border-radius: 4px; background: transparent; color: var(--ss-fg-66); font: inherit; cursor: pointer; transition: background-color 100ms ease; }
  .ss-files:hover { background: var(--ss-fg-8); color: var(--ss-fg); }
  .ss-add { color: var(--vscode-gitDecoration-addedResourceForeground, #73c991); }
  .ss-del { color: var(--vscode-gitDecoration-deletedResourceForeground, #f14c4c); }
  .ss-seen { margin-left: auto; height: 18px; padding: 0 6px; border: 0; border-radius: 4px; background: transparent; color: var(--ss-fg-66); font: inherit; font-size: 12px; cursor: pointer; transition: background-color 100ms ease; }
  .ss-seen:hover { background: var(--ss-fg-8); color: var(--ss-fg); }
  .ss-history { display: none; grid-column: 2; margin: 6px 0 1px; padding-left: 10px; border-left: 1px solid var(--ss-fg-12); }
  .ss-row.expanded .ss-history { display: block; }
  .ss-files svg { transition: transform 100ms ease; color: var(--ss-fg-36); }
  .ss-row.files-open .ss-files svg { transform: rotate(90deg); }
  .ss-tree { display: none; grid-column: 1 / -1; margin: 6px -14px -7px; padding: 2px 0 4px 25px; border-top: 1px solid var(--ss-fg-8); cursor: default; }
  .ss-row.files-open .ss-tree { display: block; }
  .ss-tree .pending-summary { display: none; }
  .ss-tree .row { padding-right: 14px; }
  .ss-step { height: 18px; line-height: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ss-fg-52); }
  .ss-step:first-child { color: var(--ss-fg-74); }
`;

const STATE_LABEL: Record<SessionRow['state'], string> = {
  needs: 'Needs you',
  working: 'Working',
  doneUnseen: 'Done, not seen yet',
  idle: 'Idle',
  error: 'Stopped with an error',
};
const KIND_LABEL: Record<SessionRow['kind'], string> = {
  claude: 'Claude UI',
  omp: 'OMP',
  terminal: 'Claude Code in a terminal tab',
  external: 'Claude Code outside this window',
};
const CHEVRON = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 2l3 3-3 3"/></svg>';

export function ago(since: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - since) / 1000));
  if (s < 60) { return s + 's'; }
  const m = Math.round(s / 60);
  if (m < 60) { return m + 'm'; }
  const h = Math.round(m / 60);
  return h < 48 ? h + 'h' : Math.round(h / 24) + 'd';
}

function icon(row: SessionRow): string {
  if (row.kind === 'omp') { return ICON_OMP_SVG; }
  if (row.kind === 'claude' || row.kind === 'terminal' || row.kind === 'external') { return ICON_CLAWD_SVG; }
  return ICON_TERMINAL_SVG;
}

/** `Edit(diffManager.ts)` → tool name, then its argument in the editor font. */
function toolHtml(text: string): string {
  const m = /^([A-Za-z_][\w.-]*)\((.*)\)$/.exec(text);
  return m ? `${esc(m[1])}(<span class="ss-code">${esc(m[2])}</span>)` : esc(text);
}

function line2(row: SessionRow): { mark: string; html: string } {
  switch (row.state) {
    case 'working': return { mark: '', html: row.activity ? toolHtml(row.activity) : 'Working' };
    case 'needs': return { mark: '?', html: esc(row.activity || 'Waiting for your answer') };
    case 'error': return { mark: '⎿', html: esc(row.activity || 'Stopped') };
    default: return { mark: row.activity ? '⎿' : '', html: row.activity ? esc(row.activity) : '<span style="opacity:.7">No messages yet</span>' };
  }
}

export interface SessionListOptions {
  watch: boolean;
  /** Tab in front, marked like the active item of the Claude UI's lists. */
  currentTabId?: string;
  /** Webview URI of media/file-icons/ (with a trailing slash), for the files tree. */
  iconBase: string;
}

export function renderSessionList(rows: SessionRow[], opts: SessionListOptions): string {
  const needs = rows.filter((r) => r.state === 'needs').length;
  const head = `<div class="ss-head"><span>Sessions</span><span class="ss-head-count">${rows.length}</span>`
    + (needs ? `<span class="ss-head-note">${needs} ${needs === 1 ? 'needs' : 'need'} you</span>` : '')
    + '</div>';
  if (rows.length === 0) {
    return `<div class="ss-list">${head}<div class="ss-note">No agent sessions yet. Open Claude UI, OMP or run claude in a terminal tab.</div></div>`;
  }
  return `<div class="ss-list">${head}${rows.map((row) => renderRow(row, opts)).join('')}</div>`;
}

function renderRow(row: SessionRow, opts: SessionListOptions): string {
  const classes = ['ss-row', `state-${row.state}`];
  if (!row.tabId) { classes.push('outside'); }
  if (row.tabId && row.tabId === opts.currentTabId) { classes.push('current'); }
  const focus = row.tabId ? ` data-focus-tab="${esc(row.tabId)}"` : ` data-expand="${esc(row.key)}"`;
  const tip = `${row.label}\n${KIND_LABEL[row.kind]}\n${STATE_LABEL[row.state]}`;
  const tag = row.state === 'needs'
    ? '<span class="ss-tag needs">Needs you</span>'
    : row.state === 'doneUnseen' ? '<span class="ss-tag unseen">Done</span>' : '';
  const agents = row.subagents.length
    ? `<span class="ss-agents" title="${esc(row.subagents.join('\n'))}">${row.subagents.length} ${row.subagents.length === 1 ? 'agent' : 'agents'}</span>`
    : '';
  const doing = line2(row);
  const changes = row.files
    ? `<button class="ss-files" type="button" data-open-files="${esc(row.key)}" title="Show the files this session changed">${CHEVRON}${row.files} ${row.files === 1 ? 'file' : 'files'}<span class="ss-add">+${row.additions ?? 0}</span><span class="ss-del">−${row.deletions ?? 0}</span></button>`
      + (opts.watch ? `<button class="ss-seen" type="button" data-seen-session="${esc(row.key)}" title="Count this session's changes as seen">Mark seen</button>` : '')
    : `<span>${row.kind === 'external' ? 'Outside this window' : 'No pending changes'}</span>`;
  const steps = row.history.length ? [...row.history].reverse() : [];
  const history = `<div class="ss-history">${steps.length
    ? steps.map((s) => `<div class="ss-step">${toolHtml(s)}</div>`).join('')
    : '<div class="ss-step">No steps yet</div>'}</div>`;
  return `<div class="${classes.join(' ')}" data-key="${esc(row.key)}"${focus} tabindex="0" role="button" title="${esc(tip)}">`
    + `<div class="ss-icon">${icon(row)}<span class="ss-badge"></span></div>`
    + '<div class="ss-main">'
    + `<div class="ss-line"><span class="ss-title">${esc(row.label || KIND_LABEL[row.kind])}</span>${tag}${agents}<span class="ss-time" data-since="${row.since}">${ago(row.since)}</span>`
    + `<button class="ss-expand" type="button" data-expand="${esc(row.key)}" title="Recent steps" aria-label="Recent steps">${CHEVRON}</button></div>`
    + `<div class="ss-line ss-doing"><span class="ss-mark">${esc(doing.mark)}</span><span class="ss-text">${doing.html}</span></div>`
    + `<div class="ss-line ss-changes">${changes}</div>`
    + '</div>'
    + history
    + (row.fileList?.length ? `<div class="ss-tree pending-tree">${renderPendingTree(row.fileList, undefined, opts.iconBase)}</div>` : '')
    + '</div>';
}

/**
 * Client side for a page that shows the list: clicks (posted with `post`), expanded rows kept
 * across re-renders, relative times. `root` is re-filled with renderSessionList() HTML.
 */
export const SESSION_LIST_CLIENT = `
(function () {
  window.aiCliSessionList = function (root, post) {
    var expanded = new Set();
    var filesOpen = new Set();
    function ago(since) {
      var s = Math.max(0, Math.round((Date.now() - since) / 1000));
      if (s < 60) return s + 's';
      var m = Math.round(s / 60);
      if (m < 60) return m + 'm';
      var h = Math.round(m / 60);
      return h < 48 ? h + 'h' : Math.round(h / 24) + 'd';
    }
    function apply() {
      root.querySelectorAll('.ss-row').forEach(function (row) {
        row.classList.toggle('expanded', expanded.has(row.dataset.key));
        row.classList.toggle('files-open', filesOpen.has(row.dataset.key));
      });
    }
    root.addEventListener('click', function (e) {
      var t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      var b;
      if ((b = t.closest('[data-open-files]'))) {
        var k = b.dataset.openFiles;
        if (filesOpen.has(k)) filesOpen.delete(k); else filesOpen.add(k);
        apply();
        return;
      }
      if ((b = t.closest('.ss-tree [data-folder-toggle]'))) { b.parentElement.classList.toggle('collapsed'); return; }
      if ((b = t.closest('.ss-tree [data-path]'))) { post({ type: 'openFile', path: b.dataset.path }); return; }
      if (t.closest('.ss-tree')) return;
      if ((b = t.closest('[data-seen-session]'))) { post({ type: 'markSessionSeen', key: b.dataset.seenSession }); return; }
      if ((b = t.closest('.ss-expand')) || ((b = t.closest('.ss-row')) && !b.dataset.focusTab)) {
        var key = b.dataset.expand || b.dataset.key;
        if (expanded.has(key)) expanded.delete(key); else expanded.add(key);
        apply();
        return;
      }
      if ((b = t.closest('[data-focus-tab]'))) post({ type: 'focusTab', id: b.dataset.focusTab });
    });
    root.addEventListener('keydown', function (e) {
      var row = e.target instanceof Element && e.target.classList.contains('ss-row') ? e.target : null;
      if (!row) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click(); return; }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        if (e.key === 'ArrowRight') expanded.add(row.dataset.key); else expanded.delete(row.dataset.key);
        apply();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var rows = Array.from(root.querySelectorAll('.ss-row'));
        var at = rows.indexOf(row);
        var next = rows[e.key === 'ArrowDown' ? Math.min(rows.length - 1, at + 1) : Math.max(0, at - 1)];
        if (next) next.focus();
      }
    });
    setInterval(function () {
      root.querySelectorAll('[data-since]').forEach(function (el) { el.textContent = ago(Number(el.dataset.since)); });
    }, 5000);
    return {
      set: function (html) {
        var focused = document.activeElement && root.contains(document.activeElement) && document.activeElement.dataset
          ? document.activeElement.dataset.key : undefined;
        var scroll = root.scrollTop;
        root.innerHTML = html;
        apply();
        root.scrollTop = scroll;
        if (focused) {
          var again = Array.from(root.querySelectorAll('.ss-row')).find(function (r) { return r.dataset.key === focused; });
          if (again) again.focus();
        }
      },
      first: function () { return root.querySelector('.ss-row'); },
    };
  };
})();
`;

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
