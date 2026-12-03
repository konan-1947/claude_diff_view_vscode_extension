/**
 * The Sessions list (SessionRow[] → HTML), drawn the same way in the Agent mode Changes panel
 * (side bar page) and in the terminal's Sessions menu (res/webview/sessionsMenu.js). It follows
 * the Claude UI's design language: colours are the foreground at fixed opacities, 14px side
 * padding, rows that only change background on hover, the CLI's spinner and tool lines.
 * Every row is three fixed lines (title, what it is doing with its latest steps in the tooltip,
 * the change summary, whose "n files" pill opens the session's pending files as a flat list under
 * the row, one row at a time, `+n more` past five), and rows keep tab order whatever their state.
 *
 * Hooks for the host page: `[data-focus-tab]` (row of a tab of this window),
 * `[data-open-files]`, `[data-path]` (a file of a row), `[data-more]`, `[data-seen-session]`,
 * `[data-since]` (ms; the page refreshes the relative time).
 */

import { ICON_CLAWD_SVG, ICON_OMP_SVG, ICON_TERMINAL_SVG } from '../terminal/brandIcons';
import { SessionRow } from './sessionTypes';
import * as path from 'path';
import * as vscode from 'vscode';
import { fileIconName } from '../views/pendingTree';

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
    --ss-ready: var(--vscode-charts-blue, #3794ff);
    color: var(--ss-fg);
    font-family: var(--vscode-font-family);
    font-size: 13px;
  }
  .ss-head { display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 14px; font-size: 12px; color: var(--ss-fg-66); }
  .ss-head-count { color: var(--ss-fg-36); }
  .ss-head-note { margin-left: auto; color: var(--ss-warn); }
  .ss-note { padding: 18px 14px; font-size: 12px; color: var(--ss-fg-52); }
  .ss-row { position: relative; display: grid; grid-template-columns: 16px minmax(0, 1fr); column-gap: 9px; padding: 7px 14px; overflow: hidden; cursor: pointer; transition: background-color 100ms ease; outline: none; }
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
  /* State tag, on every row and always there: its colour says the state at a glance. */
  .ss-tag { --tag: var(--ss-fg-52); flex: 0 0 auto; padding: 0 7px; height: 17px; line-height: 17px; border-radius: 9px; font-size: 11px; font-weight: 600; color: var(--tag); background: color-mix(in srgb, var(--tag) 18%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tag) 35%, transparent); }
  .ss-tag.needs { --tag: var(--ss-warn); }
  .ss-tag.done { --tag: var(--ss-ok); }
  .ss-tag.working { --tag: var(--ss-claude); }
  .ss-tag.ready { --tag: var(--ss-ready); }
  .ss-tag.error { --tag: var(--ss-err); }
  /* A session waiting for the user or done and not seen yet keeps a coloured edge until it is looked at. */
  .ss-row.state-needs { box-shadow: inset 3px 0 0 var(--ss-warn); }
  .ss-row.state-doneUnseen { box-shadow: inset 3px 0 0 var(--ss-ok); }
  .ss-row.state-error { box-shadow: inset 3px 0 0 var(--ss-err); }
  .ss-agents, .ss-time { flex: 0 0 auto; font-size: 12px; color: var(--ss-fg-52); }
  .ss-doing { font-size: 12px; color: var(--ss-fg-66); overflow: hidden; text-overflow: ellipsis; }
  .ss-doing .ss-mark { flex: 0 0 auto; width: 12px; text-align: center; color: var(--ss-fg-36); }
  .ss-doing .ss-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .ss-row.state-working .ss-mark { color: var(--ss-claude); font-size: 13px; }
  .ss-row.state-working .ss-mark::before { content: '·'; animation: ss-spin 1.2s steps(1, end) infinite; }
  .ss-row.state-needs .ss-doing { color: var(--ss-warn); }
  .ss-row.state-needs .ss-mark { color: var(--ss-warn); }
  .ss-row.state-error .ss-doing { color: var(--ss-err); }
  .ss-row.state-idle .ss-doing { color: var(--ss-fg-52); }
  /* Tool lines: the tool name, then its argument dimmer, both in the list's own font. */
  .ss-arg { color: var(--ss-fg-52); }
  .ss-repeat { margin-left: 6px; color: var(--ss-fg-36); }
  .ss-doing .ss-agents { margin-left: auto; padding-left: 8px; }
  @keyframes ss-spin {
    0% { content: '·'; } 9% { content: '✢'; } 18% { content: '*'; } 27% { content: '✶'; } 36% { content: '✻'; } 45% { content: '✽'; }
    54% { content: '✻'; } 63% { content: '✶'; } 72% { content: '*'; } 81% { content: '✢'; } 90% { content: '·'; }
  }
  .ss-changes { font-size: 12px; color: var(--ss-fg-52); }
  .ss-changes .ss-none { color: var(--ss-fg-36); }
  .ss-add { color: var(--vscode-gitDecoration-addedResourceForeground, #73c991); }
  .ss-del { color: var(--vscode-gitDecoration-deletedResourceForeground, #f14c4c); }
  .ss-changes.has-files { height: 22px; margin-top: 2px; }
  .ss-files { display: inline-flex; align-items: center; gap: 6px; height: 20px; padding: 0 8px 0 6px; border: 0; border-radius: 10px; background: var(--ss-fg-8); box-shadow: inset 0 0 0 1px var(--ss-fg-12); color: var(--ss-fg); font: inherit; font-size: 12px; cursor: pointer; transition: background-color 100ms ease, box-shadow 100ms ease; }
  .ss-files:hover { background: var(--ss-fg-12); box-shadow: inset 0 0 0 1px var(--ss-fg-36); }
  .ss-files svg { color: var(--ss-fg-66); transition: transform 100ms ease; }
  .ss-row.files-open .ss-files svg { transform: rotate(90deg); }
  .ss-seen { margin-left: auto; height: 20px; padding: 0 10px; border: 0; border-radius: 10px; background: var(--vscode-button-background, #0e639c); color: var(--vscode-button-foreground, #fff); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; transition: background-color 100ms ease; }
  .ss-seen:hover { background: var(--vscode-button-hoverBackground, #1177bb); }
  .ss-seen:focus-visible, .ss-files:focus-visible, .ss-file:focus-visible, .ss-more:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); outline-offset: 1px; }
  /* The session's pending files: one flat line per file (name, folder, +/−), shown under the row it
     belongs to while that row is open. Only one row is open at a time. */
  .ss-flist { display: none; grid-column: 2; margin: 4px -6px 0; padding-top: 4px; border-top: 1px solid var(--ss-fg-8); cursor: default; }
  .ss-row.files-open .ss-flist { display: block; }
  .ss-file { display: flex; align-items: center; gap: 6px; width: 100%; height: 20px; padding: 0 6px; border: 0; border-radius: 4px; background: transparent; color: var(--ss-fg-74); font: inherit; font-size: 12px; text-align: left; cursor: pointer; transition: background-color 100ms ease; }
  .ss-file:hover { background: var(--ss-fg-8); color: var(--ss-fg); }
  .ss-file img { flex: 0 0 14px; width: 14px; height: 14px; object-fit: contain; }
  .ss-fname { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ss-fdir { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ss-fg-36); }
  .ss-fstat { flex: 0 0 auto; display: inline-flex; gap: 5px; font-size: 11px; }
  .ss-file.extra { display: none; }
  .ss-row.more-open .ss-file.extra { display: flex; }
  .ss-more { height: 20px; padding: 0 6px; border: 0; border-radius: 4px; background: transparent; color: var(--ss-fg-52); font: inherit; font-size: 12px; cursor: pointer; }
  .ss-more:hover { background: var(--ss-fg-8); color: var(--ss-fg); }
  .ss-more .less, .ss-row.more-open .ss-more .more { display: none; }
  .ss-row.more-open .ss-more .less { display: inline; }
`;

const STATE_LABEL: Record<SessionRow['state'], string> = {
  needs: 'Needs you',
  working: 'Working',
  doneUnseen: 'Done, not seen yet',
  idle: 'Idle',
  error: 'Stopped with an error',
};
/** Tag of each state: class, text. */
const TAG: Record<SessionRow['state'], [string, string]> = {
  needs: ['needs', 'Needs you'],
  working: ['working', 'Working'],
  doneUnseen: ['done', 'Done'],
  idle: ['ready', 'Ready'],
  error: ['error', 'Error'],
};
const CHEVRON = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 2l3 3-3 3"/></svg>';
const KIND_LABEL: Record<SessionRow['kind'], string> = {
  claude: 'Claude UI',
  omp: 'OMP',
  terminal: 'Claude Code in a terminal tab',
  external: 'Claude Code outside this window',
};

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

/** `Edit(diffManager.ts)` → the tool name, then its argument dimmer (`Edit  diffManager.ts`). */
function toolHtml(text: string): string {
  const m = /^([A-Za-z_][\w.-]*)\((.*)\)$/.exec(text);
  return m ? `${esc(m[1])} <span class="ss-arg">${esc(m[2])}</span>` : esc(text);
}

/** Tooltip of line 2: the latest steps, newest first, consecutive repeats folded (`×n`). */
function stepsTitle(history: string[]): string {
  const out: { text: string; n: number }[] = [];
  for (const s of [...history].reverse()) {
    const last = out[out.length - 1];
    if (last && last.text === s) { last.n += 1; } else { out.push({ text: s, n: 1 }); }
  }
  return out.map((s) => s.text + (s.n > 1 ? `  ×${s.n}` : '')).join('\n');
}

/** Files listed before `+n more`. */
const FILES_SHOWN = 5;

function fileListHtml(files: NonNullable<SessionRow['fileList']>, iconBase: string): string {
  const sorted = [...files].sort((a, b) => path.basename(a.filePath).localeCompare(path.basename(b.filePath)));
  const items = sorted.map((f, i) => {
    const dir = path.dirname(vscode.workspace.asRelativePath(f.filePath, false));
    return `<button class="ss-file${i >= FILES_SHOWN ? ' extra' : ''}" type="button" data-path="${esc(f.filePath)}" title="${esc(f.filePath)}">`
      + `<img src="${esc(iconBase + fileIconName(f.filePath))}" alt="">`
      + `<span class="ss-fname">${esc(path.basename(f.filePath))}</span>`
      + `<span class="ss-fdir">${dir === '.' ? '' : esc(dir)}</span>`
      + `<span class="ss-fstat"><span class="ss-add">+${f.additions}</span><span class="ss-del">−${f.deletions}</span></span></button>`;
  }).join('');
  const more = sorted.length > FILES_SHOWN
    ? `<button class="ss-more" type="button" data-more="1"><span class="more">+${sorted.length - FILES_SHOWN} more</span><span class="less">Show less</span></button>`
    : '';
  return `<div class="ss-flist">${items}${more}</div>`;
}

function line2(row: SessionRow): { mark: string; html: string } {
  switch (row.state) {
    case 'working': return { mark: '', html: row.activity ? toolHtml(row.activity) : 'Working' };
    case 'needs': return { mark: '?', html: esc(row.activity || 'Waiting for your answer') };
    case 'error': return { mark: '!', html: esc(row.activity || 'Stopped') };
    default: return { mark: '', html: row.activity ? esc(row.activity) : '<span style="opacity:.7">No messages yet</span>' };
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
  const focus = row.tabId ? ` data-focus-tab="${esc(row.tabId)}"` : '';
  const tip = `${row.label}\n${KIND_LABEL[row.kind]}\n${STATE_LABEL[row.state]}`;
  const tag = `<span class="ss-tag ${TAG[row.state][0]}">${TAG[row.state][1]}</span>`;
  const agents = row.subagents.length
    ? `<span class="ss-agents" title="${esc(row.subagents.join('\n'))}">${row.subagents.length} ${row.subagents.length === 1 ? 'agent' : 'agents'}</span>`
    : '';
  const doing = line2(row);
  const steps = stepsTitle(row.history);
  const changes = row.files
    ? `<button class="ss-files" type="button" data-open-files="${esc(row.key)}" title="Show the files this session changed">${CHEVRON}${row.files} ${row.files === 1 ? 'file' : 'files'}<span class="ss-add">+${row.additions ?? 0}</span><span class="ss-del">−${row.deletions ?? 0}</span></button>`
      + (opts.watch ? `<button class="ss-seen" type="button" data-seen-session="${esc(row.key)}" title="Count this session's changes as seen">Mark seen</button>` : '')
    : `<span class="ss-none">${row.kind === 'external' ? 'Outside this window' : 'No pending changes'}</span>`;
  return `<div class="${classes.join(' ')}" data-key="${esc(row.key)}"${focus} tabindex="0" role="button" title="${esc(tip)}">`
    + `<div class="ss-icon">${icon(row)}<span class="ss-badge"></span></div>`
    + '<div class="ss-main">'
    + `<div class="ss-line"><span class="ss-title">${esc(row.label || KIND_LABEL[row.kind])}</span>${tag}<span class="ss-time" data-since="${row.since}">${ago(row.since)}</span></div>`
    + `<div class="ss-line ss-doing"${steps ? ` title="${esc(steps)}"` : ''}><span class="ss-mark">${esc(doing.mark)}</span><span class="ss-text">${doing.html}</span>${agents}</div>`
    + `<div class="ss-line ss-changes${row.files ? ' has-files' : ''}">${changes}</div>`
    + '</div>'
    + (row.fileList?.length ? fileListHtml(row.fileList, opts.iconBase) : '')
    + '</div>';
}

/**
 * Client side for a page that shows the list: clicks (posted with `post`), the one row whose file
 * list is open and rows opened past `+n more` kept across re-renders, relative times. `root` is re-filled with renderSessionList() HTML.
 */
export const SESSION_LIST_CLIENT = `
(function () {
  window.aiCliSessionList = function (root, post) {
    var moreOpen = new Set();
    /** The one row whose file list is open (opening another closes it). */
    var filesOpen = null;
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
        row.classList.toggle('more-open', moreOpen.has(row.dataset.key));
        row.classList.toggle('files-open', filesOpen === row.dataset.key);
      });
    }
    root.addEventListener('click', function (e) {
      var t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      var b;
      if ((b = t.closest('[data-open-files]'))) {
        filesOpen = filesOpen === b.dataset.openFiles ? null : b.dataset.openFiles;
        apply();
        return;
      }
      if ((b = t.closest('[data-more]'))) {
        var k = b.closest('.ss-row').dataset.key;
        if (moreOpen.has(k)) moreOpen.delete(k); else moreOpen.add(k);
        apply();
        return;
      }
      if ((b = t.closest('.ss-flist [data-path]'))) { post({ type: 'openFile', path: b.dataset.path }); return; }
      if (t.closest('.ss-flist')) return;
      if ((b = t.closest('[data-seen-session]'))) { post({ type: 'markSessionSeen', key: b.dataset.seenSession }); return; }
      if ((b = t.closest('[data-focus-tab]'))) post({ type: 'focusTab', id: b.dataset.focusTab });
    });
    root.addEventListener('keydown', function (e) {
      var row = e.target instanceof Element && e.target.classList.contains('ss-row') ? e.target : null;
      if (!row) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click(); return; }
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
