/**
 * The Sessions list (SessionRow[] → HTML), drawn the same way in the Agent mode Changes panel
 * (side bar page) and in the terminal's Sessions menu (res/webview/sessionsMenu.js). It follows
 * the Claude UI's design language: colours are the foreground at fixed opacities, 14px side
 * padding, rows that only change background on hover, the CLI's spinner and tool lines.
 * Every row is a card (see the CSS comments): the small Claude mascot with the state dot and the
 * subagent badge, what the session is doing, the time in this state and the tools toggle, then the
 * files block (Mark seen) and the lists opened from it. Rows keep tab order whatever their state.
 *
 * Hooks for the host page: `[data-focus-tab]` (row of a tab of this window),
 * `[data-open-files]`, `[data-path]` (a file of a row), `[data-more]`, `[data-seen-session]`,
 * `[data-since]` (ms; the page refreshes the relative time).
 */

import { ICON_OMP_SVG, ICON_TERMINAL_SVG } from '../terminal/brandIcons';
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
    --ss-fg-5: color-mix(in srgb, var(--ss-fg) 5%, transparent);
    --ss-warn: var(--vscode-editorWarning-foreground, #cca700);
    --ss-ok: var(--vscode-testing-iconPassed, #73c991);
    --ss-err: var(--vscode-errorForeground, #f14c4c);
    --ss-info: var(--vscode-notificationsInfoIcon-foreground, #3794ff);
    --ss-claude: #d97757;
    color: var(--ss-fg);
    font-family: var(--vscode-font-family);
    font-size: 13px;
  }
  .ss-head { display: flex; align-items: center; gap: 8px; height: 24px; padding: 0 16px; font-size: 12px; color: var(--ss-fg-66); }
  .ss-head-count { color: var(--ss-fg-36); }
  .ss-head-note { margin-left: auto; color: var(--ss-warn); }
  .ss-note { padding: 18px; font-size: 12px; color: var(--ss-fg-52); }

  /* Auto layout (Figma's nested frames = flexbox): frames are invisible (padding and gap only),
     only content is drawn: the card, the tools list, the files block and the file list. Every piece
     is flush with its frame: the mascot in the top-left corner, what the session is doing beside
     it, the tools toggle (▸) in the top-right corner; under them the full-width blocks, each only
     when there is something in it. Spacing is internal ≤ external: 4px inside < 6–8px card padding,
     6px between cards; the mascot is the 14px icon size of the tab strip, text 13px. The current tab is a darker card, no border. No tab name: the tooltip
     has it. */
  .ss-row { --ring: color-mix(in srgb, var(--ss-fg) 5%, var(--ss-bg, var(--vscode-sideBar-background))); display: flex; flex-direction: column; gap: 4px; margin: 0 8px 6px; padding: 6px 8px; border-radius: 6px; background: var(--ss-fg-5); cursor: pointer; transition: background-color 100ms ease; outline: none; }
  .ss-row:hover { --ring: color-mix(in srgb, var(--ss-fg) 8%, var(--ss-bg, var(--vscode-sideBar-background))); background: var(--ss-fg-8); }
  .ss-row.current { --ring: color-mix(in srgb, var(--ss-fg) 12%, var(--ss-bg, var(--vscode-sideBar-background))); background: var(--ss-fg-12); }
  .ss-row:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); outline-offset: -1px; }
  .ss-row.outside { cursor: default; }
  .ss-top { display: flex; align-items: flex-start; gap: 9px; min-width: 0; }
  .ss-doing { flex: 1 1 auto; min-width: 0; font-size: 13px; line-height: 20px; color: var(--ss-fg); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .ss-row.state-needs .ss-doing { color: var(--ss-warn); }
  .ss-row.state-error .ss-doing { color: var(--ss-err); }
  .ss-row.state-idle .ss-doing, .ss-row.state-ended .ss-doing { color: var(--ss-fg-66); }
  .ss-doing .ss-muted { color: var(--ss-fg-52); }
  .ss-arg { color: var(--ss-fg-52); }
  .ss-time { flex: 0 0 auto; font-size: 12px; line-height: 20px; color: var(--ss-fg-52); }
  /* Tools toggle: a bare triangle in the top-right corner, rotated when open. */
  .ss-tools-btn { flex: 0 0 auto; display: flex; align-items: center; justify-content: center; gap: 3px; height: 20px; min-width: 16px; padding: 0 3px; margin: 0; border: 0; border-radius: 4px; background: transparent; color: var(--ss-fg-66); font: inherit; font-size: 11px; cursor: pointer; }
  .ss-tools-btn:hover { background: var(--ss-fg-8); color: var(--ss-fg); }
  .ss-tools-btn svg { transition: transform 100ms ease; }
  .ss-row.tools-open .ss-tools-btn svg { transform: rotate(90deg); }
  .ss-tools { display: none; padding: 2px 6px; border-radius: 4px; background: var(--ss-fg-5); font-size: 12px; line-height: 20px; cursor: default; }
  .ss-row.tools-open .ss-tools { display: block; }
  .ss-tool { display: flex; gap: 6px; min-width: 0; white-space: nowrap; color: var(--ss-fg-74); }
  .ss-tool .ss-ttext { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .ss-tool .ss-tn { margin-left: auto; color: var(--ss-fg-36); }
  .ss-tool.now { color: var(--ss-fg); }
  .ss-tool.now::before { content: ''; flex: 0 0 6px; height: 6px; margin-top: 7px; border-radius: 50%; background: var(--ss-claude); }

  /* The state is the dot at the mascot's bottom-right (its colour, --glow) and the mascot's moves:
     typing while working, hopping while it needs you, arms up when a turn ended unseen, blinking
     when ready, eyes shut on error or once ended.
     The text's colour repeats needs (yellow) and error (red). */
  .ss-row.state-working { --glow: var(--ss-claude); }
  .ss-row.state-needs { --glow: var(--ss-warn); }
  .ss-row.state-doneUnseen { --glow: var(--ss-info); }
  .ss-row.state-idle { --glow: var(--ss-ok); }
  .ss-row.state-error { --glow: var(--ss-err); }
  /* The mascot itself, small and unwrapped, in its own colour: no glow, no tint. Only its moves
     follow the state; the colour of the state is the dot's alone. */
  .ss-icon { position: relative; flex: 0 0 14px; width: 14px; height: 20px; display: flex; align-items: center; justify-content: center; color: var(--ss-fg-66); }
  .ss-icon > svg { display: block; width: 14px; height: 14px; overflow: visible; }
  .ss-icon > svg.cw { width: 14px; height: 11.5px; fill: var(--ss-claude); }
  /* The state dot, bottom-right of the mascot, one colour per state as Orca's state glyph: orange
     working and yellow needs you (both pulsing), blue done-unseen, green ready, red error,
     hollow grey once the session ended. */
  .ss-dot { z-index: 1; position: absolute; right: -3px; bottom: 1px; width: 6px; height: 6px; border-radius: 50%; background: var(--glow); box-shadow: 0 0 0 1.5px var(--ring), 0 0 4px color-mix(in srgb, var(--glow) 70%, transparent); }
  .ss-row.state-working .ss-dot, .ss-row.state-needs .ss-dot { animation: ss-dot 1.2s ease-in-out infinite; }
  @keyframes ss-dot { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
  .ss-row.state-ended .ss-dot { background: var(--ring); box-shadow: 0 0 0 1.5px var(--ring), inset 0 0 0 1.5px var(--ss-fg-36); }
  /* Subagents running in the session: a count badge on the mascot, as an app's notification badge. */
  .ss-badge { z-index: 2; position: absolute; top: -3px; right: -10px; min-width: 11px; height: 11px; padding: 0 2px; border-radius: 6px; background: var(--vscode-activityBarBadge-background, #007acc); color: var(--vscode-activityBarBadge-foreground, #fff); box-shadow: 0 0 0 1.5px var(--ring); font-size: 8px; font-weight: 700; line-height: 11px; text-align: center; }
  .cw-jump, .cw-top, .cw-legs, .cw-arm, .cw-eyes, .cw-eyes rect { transform-box: fill-box; }
  .cw-jump { transform-origin: 50% 100%; }
  .cw-eyes rect { transform-origin: 50% 50%; }

  /* Working: the square breathes, the eyes read left and right, the arms type. */
  .ss-row.state-working .cw-eyes { animation: cw-read 3.2s steps(1, end) infinite; }
  .ss-row.state-working .cw-arm-l { animation: cw-type 0.5s steps(1, end) infinite; }
  .ss-row.state-working .cw-arm-r { animation: cw-type 0.5s steps(1, end) -0.25s infinite; }
  /* Needs you: two hops then a rest; it crouches before take-off, tucks its legs in the air,
     waves one arm per hop, lands with a wobble. The pip hops with it. */
  .ss-row.state-needs .cw-jump { animation: cw-hop 1.6s ease-in-out infinite; }
  .ss-row.state-needs .cw-top { animation: cw-crouch 1.6s ease-in-out infinite; }
  .ss-row.state-needs .cw-legs { animation: cw-tuck 1.6s ease-in-out infinite; }
  .ss-row.state-needs .cw-arm-l { animation: cw-wave-l 1.6s steps(1, end) infinite; }
  .ss-row.state-needs .cw-arm-r { animation: cw-wave-r 1.6s steps(1, end) infinite; }
  /* Done, not seen yet: arms up. Error: eyes shut. Idle: blinks now and then. */
  .ss-row.state-doneUnseen .cw-arm { transform: translateY(-9px); }
  .ss-row.state-error .cw-eyes rect { transform: scaleY(0.3); }
  .ss-row.state-idle .cw-eyes rect { animation: cw-blink 4.5s ease-in-out infinite; }
  .ss-row.state-ended .cw-eyes rect { transform: scaleY(0.15); }
  @keyframes cw-read { 0% { transform: translateX(0); } 25% { transform: translateX(-2px); } 50% { transform: translateX(2px); } 75% { transform: translateX(0); } }
  @keyframes cw-type { 0% { transform: translateY(0); } 50% { transform: translateY(2px); } }
  @keyframes cw-hop {
    0%, 8% { transform: translateY(0) rotate(0); }
    22% { transform: translateY(-11px) rotate(0); }
    34% { transform: translateY(0) rotate(-7deg); }
    39% { transform: translateY(0) rotate(5deg); }
    44% { transform: translateY(0) rotate(0); }
    56% { transform: translateY(-8px) rotate(0); }
    66% { transform: translateY(0) rotate(7deg); }
    71% { transform: translateY(0) rotate(-5deg); }
    76%, 100% { transform: translateY(0) rotate(0); }
  }
  @keyframes cw-crouch {
    0% { transform: translateY(0); } 7% { transform: translateY(4px); } 13% { transform: translateY(0); }
    34% { transform: translateY(3px); } 41% { transform: translateY(0); } 47% { transform: translateY(2px); }
    52% { transform: translateY(0); } 66% { transform: translateY(3px); } 73%, 100% { transform: translateY(0); }
  }
  @keyframes cw-tuck {
    0%, 12% { transform: translateY(0); } 22% { transform: translateY(-4px); } 32%, 50% { transform: translateY(0); }
    56% { transform: translateY(-3px); } 64%, 100% { transform: translateY(0); }
  }
  @keyframes cw-wave-l { 0% { transform: translateY(0); } 14% { transform: translateY(-9px); } 20% { transform: translateY(-6px); } 26% { transform: translateY(-9px); } 34% { transform: translateY(0); } }
  @keyframes cw-wave-r { 0% { transform: translateY(0); } 48% { transform: translateY(-9px); } 54% { transform: translateY(-6px); } 60% { transform: translateY(-9px); } 68% { transform: translateY(0); } }
  @keyframes cw-blink { 0%, 92%, 100% { transform: scaleY(1); } 95% { transform: scaleY(0.15); } }
  @media (prefers-reduced-motion: reduce) {
    .ss-row .ss-icon, .ss-row .ss-dot, .ss-row .cw-jump, .ss-row .cw-top, .ss-row .cw-legs, .ss-row .cw-arm, .ss-row .cw-eyes, .ss-row .cw-eyes rect { animation: none !important; }
  }

  /* Full-width blocks under the top row. */
  .ss-add { color: var(--vscode-gitDecoration-addedResourceForeground, #73c991); }
  .ss-del { color: var(--vscode-gitDecoration-deletedResourceForeground, #f14c4c); }
  /* Files block: the "n files" toggle fills it, Mark seen (Watch) is flush with its right edge. */
  .ss-changes { display: flex; height: 22px; border-radius: 4px; overflow: hidden; background: var(--ss-fg-8); font-size: 12px; }
  /* No files: the slot stays (every card keeps the same height, nothing jumps when files come),
     as muted text in an invisible frame. */
  .ss-changes.empty { align-items: center; padding: 0 6px; background: transparent; color: var(--ss-fg-36); }
  .ss-files { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 6px; height: 22px; padding: 0 6px; border: 0; border-radius: 0; background: transparent; color: var(--ss-fg); font: inherit; font-size: 12px; text-align: left; cursor: pointer; transition: background-color 100ms ease; }
  .ss-files:hover { background: var(--ss-fg-12); }
  .ss-files svg { flex: 0 0 auto; color: var(--ss-fg-66); transition: transform 100ms ease; }
  .ss-row.files-open .ss-files svg { transform: rotate(90deg); }
  .ss-seen { flex: 0 0 auto; height: 22px; padding: 0 8px; border: 0; border-radius: 0; background: var(--vscode-button-background, #0e639c); color: var(--vscode-button-foreground, #fff); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; transition: background-color 100ms ease; }
  .ss-seen:hover { background: var(--vscode-button-hoverBackground, #1177bb); }
  .ss-seen:focus-visible, .ss-files:focus-visible, .ss-file:focus-visible, .ss-more:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); outline-offset: -1px; }
  /* The session's pending files: one flat line per file (name, folder, +/−), shown under the row it
     belongs to while that row is open. Only one row is open at a time. */
  .ss-flist { display: none; padding: 2px; border-radius: 4px; background: var(--ss-fg-5); cursor: default; }
  .ss-row.files-open .ss-flist { display: block; }
  .ss-file { display: flex; align-items: center; gap: 6px; width: 100%; height: 22px; padding: 0 6px; border: 0; border-radius: 3px; background: transparent; color: var(--ss-fg-74); font: inherit; font-size: 12px; text-align: left; cursor: pointer; transition: background-color 100ms ease; }
  .ss-file:hover { background: var(--ss-fg-8); color: var(--ss-fg); }
  .ss-file img { flex: 0 0 14px; width: 14px; height: 14px; object-fit: contain; }
  .ss-fname { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ss-fdir { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ss-fg-36); }
  .ss-fstat { flex: 0 0 auto; display: inline-flex; gap: 5px; font-size: 11px; }
  .ss-file.extra { display: none; }
  .ss-row.more-open .ss-file.extra { display: flex; }
  .ss-more { width: 100%; height: 22px; padding: 0 6px; border: 0; border-radius: 3px; background: transparent; color: var(--ss-fg-52); font: inherit; font-size: 12px; text-align: left; cursor: pointer; }
  .ss-more:hover { background: var(--ss-fg-8); color: var(--ss-fg); }
  .ss-more .less, .ss-row.more-open .ss-more .more { display: none; }
  .ss-row.more-open .ss-more .less { display: inline; }
`;

const STATE_LABEL: Record<SessionRow['state'], string> = {
  needs: 'Needs you',
  working: 'Working',
  doneUnseen: 'Done, not seen yet',
  idle: 'Ready for your next message',
  error: 'Stopped with an error',
  ended: 'Session ended',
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

/**
 * The Claude mascot built from parts so it can act out its state (see the .cw-* rules): the body
 * with its eyes cut out by a mask, two arms, four legs, on the same 11 × 4 grid as ICON_CLAWD_SVG
 * (a cell is 4 × 9 units). `uid` keeps each row's mask id unique in the page.
 */
function clawdSprite(uid: string): string {
  const m = `ss-cw-${uid}`;
  const legs = [4, 12, 28, 36].map((x) => `<rect x="${x}" y="26" width="4" height="10"/>`).join('');
  return `<svg class="cw" viewBox="0 0 44 36" aria-hidden="true">`
    + `<defs><mask id="${m}" maskUnits="userSpaceOnUse" x="-10" y="-20" width="64" height="70">`
    + `<rect x="4" y="0" width="36" height="27" fill="#fff"/>`
    + `<g class="cw-eyes"><rect x="8" y="9" width="4" height="5" fill="#000"/><rect x="32" y="9" width="4" height="5" fill="#000"/></g>`
    + '</mask></defs>'
    + `<g class="cw-jump"><g class="cw-legs">${legs}</g><g class="cw-top">`
    + '<rect class="cw-arm cw-arm-l" x="0" y="9" width="4" height="9"/><rect class="cw-arm cw-arm-r" x="40" y="9" width="4" height="9"/>'
    + `<rect x="4" y="0" width="36" height="27" mask="url(#${m})"/>`
    + '</g></g></svg>';
}

function icon(row: SessionRow, uid: string): string {
  if (row.kind === 'omp') { return ICON_OMP_SVG; }
  if (row.kind === 'claude' || row.kind === 'terminal' || row.kind === 'external') { return clawdSprite(uid); }
  return ICON_TERMINAL_SVG;
}

/** `Edit(diffManager.ts)` → the tool name, then its argument dimmer (`Edit  diffManager.ts`). */
function toolHtml(text: string): string {
  const m = /^([A-Za-z_][\w.-]*)\((.*)\)$/.exec(text);
  return m ? `${esc(m[1])} <span class="ss-arg">${esc(m[2])}</span>` : esc(text);
}

/** The tools list: the latest steps, newest first, consecutive repeats folded (`×n`). */
function toolSteps(row: SessionRow): { text: string; n: number }[] {
  const out: { text: string; n: number }[] = [];
  for (const s of [...row.history].reverse()) {
    const last = out[out.length - 1];
    if (last && last.text === s) { last.n += 1; } else { out.push({ text: s, n: 1 }); }
  }
  return out;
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

/** What the session is doing, in its own words: the main line of the card. */
function doingHtml(row: SessionRow): string {
  // Only the session's own words: the state itself (working, waiting, ended…) is the mascot's job,
  // so there is no filler text when the session has said nothing yet.
  // Nothing said yet: the tab's name (usually the first prompt), dimmed.
  if (!row.activity) { return row.label ? `<span class="ss-muted">${esc(row.label)}</span>` : ''; }
  return row.state === 'working' ? toolHtml(row.activity) : esc(row.activity);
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
  return `<div class="ss-list">${head}${rows.map((row, i) => renderRow(row, opts, String(i))).join('')}</div>`;
}

function renderRow(row: SessionRow, opts: SessionListOptions, uid: string): string {
  const classes = ['ss-row', `state-${row.state}`];
  if (!row.tabId) { classes.push('outside'); }
  if (row.tabId && row.tabId === opts.currentTabId) { classes.push('current'); }
  const focus = row.tabId ? ` data-focus-tab="${esc(row.tabId)}"` : '';
  const tip = `${row.label || KIND_LABEL[row.kind]}\n${KIND_LABEL[row.kind]}\n${STATE_LABEL[row.state]}`;
  const n = row.subagents.length;
  const badge = n
    ? `<span class="ss-badge" title="${esc(`${n} ${n === 1 ? 'subagent' : 'subagents'} running\n${row.subagents.join('\n')}`)}">${n > 99 ? '99+' : n}</span>`
    : '';
  // Tools only while the turn runs (or waits on you mid-turn); an idle card has nothing running.
  const tools = row.state === 'working' || row.state === 'needs' ? toolSteps(row) : [];
  const toolsBtn = tools.length
    ? `<button class="ss-tools-btn" type="button" data-open-tools="${esc(row.key)}" title="Tools this session ran" aria-label="Tools">${CHEVRON}</button>`
    : '';
  const toolsList = tools.length
    ? `<div class="ss-tools">${tools.map((t, i) => `<div class="ss-tool${i === 0 && row.state === 'working' ? ' now' : ''}"><span class="ss-ttext">${toolHtml(t.text)}</span>${t.n > 1 ? `<span class="ss-tn">×${t.n}</span>` : ''}</div>`).join('')}</div>`
    : '';
  const changes = row.files
    ? '<div class="ss-changes">' + `<button class="ss-files" type="button" data-open-files="${esc(row.key)}" title="Show the files this session changed">${CHEVRON}${row.files} ${row.files === 1 ? 'file' : 'files'}<span class="ss-add">+${row.additions ?? 0}</span><span class="ss-del">−${row.deletions ?? 0}</span></button>`
      + (opts.watch ? `<button class="ss-seen" type="button" data-seen-session="${esc(row.key)}" title="Count this session's changes as seen">Mark seen</button>` : '')
      + '</div>'
    : `<div class="ss-changes empty">${row.kind === 'external' ? 'Outside this window' : 'No changes yet'}</div>`;
  return `<div class="${classes.join(' ')}" data-key="${esc(row.key)}"${focus} tabindex="0" role="button" title="${esc(tip)}">`
    + '<div class="ss-top">'
    + `<div class="ss-icon">${icon(row, uid)}${badge}<span class="ss-dot"></span></div>`
    + `<div class="ss-doing"${row.activity ? ` title="${esc(row.activity)}"` : ''}>${doingHtml(row)}</div>`
    + `<span class="ss-time" data-since="${row.since}" title="Time in this state">${ago(row.since)}</span>`
    + toolsBtn
    + '</div>'
    + toolsList
    + changes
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
    /** Rows whose tools list is open. */
    var toolsOpen = new Set();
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
        row.classList.toggle('tools-open', toolsOpen.has(row.dataset.key));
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
      if ((b = t.closest('[data-open-tools]'))) {
        var tk = b.dataset.openTools;
        if (toolsOpen.has(tk)) toolsOpen.delete(tk); else toolsOpen.add(tk);
        apply();
        return;
      }
      if (t.closest('.ss-tools')) return;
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
