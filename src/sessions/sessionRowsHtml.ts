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
 * `[data-open-files]`, `[data-path]` (a file of a row), `[data-toggle-dir]` (a folder of its tree), `[data-seen-session]`,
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
    --ss-line: color-mix(in srgb, var(--ss-fg) 22%, transparent);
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
     6px between cards; the mascot is the 14px icon size of the tab strip, text 13px. The current tab is a darker card, no border. */
  .ss-row { --ring: color-mix(in srgb, var(--ss-fg) 5%, var(--ss-bg, var(--vscode-sideBar-background))); display: flex; flex-direction: column; gap: 4px; margin: 0 8px 6px; padding: 6px 8px; border-radius: 6px; background: var(--ss-fg-5); cursor: pointer; transition: background-color 100ms ease; outline: none; }
  .ss-row:hover { --ring: color-mix(in srgb, var(--ss-fg) 8%, var(--ss-bg, var(--vscode-sideBar-background))); background: var(--ss-fg-8); }
  .ss-row.current { --ring: color-mix(in srgb, var(--ss-fg) 12%, var(--ss-bg, var(--vscode-sideBar-background))); background: var(--ss-fg-12); }
  .ss-row:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); outline-offset: -1px; }
  .ss-row.outside { cursor: default; }

  /* Sub sessions (session_spawn): cards one step in, right under the tab that started them, tied
     to it by a tree line drawn in the gutter (outside the cards, so no card changes size): a
     vertical line down from the parent card and a stub into each child at its mascot's height,
     ending in an elbow at the last child. */
  .ss-row { position: relative; }
  .ss-row.child { margin-left: 22px; }
  .ss-row.child::before { content: ''; position: absolute; left: -9px; top: -6px; height: calc(100% + 6px); border-left: 1px solid var(--ss-line); pointer-events: none; }
  .ss-row.child::after { content: ''; position: absolute; left: -9px; top: 16px; width: 8px; border-top: 1px solid var(--ss-line); pointer-events: none; }
  .ss-row.child.last::before { height: 22px; width: 8px; border-bottom: 1px solid var(--ss-line); border-bottom-left-radius: 5px; }
  .ss-row.child.last::after { display: none; }
  /* Running sub sessions of a tab: "↳ n" beside the time, their titles in the tooltip. */
  .ss-subs { flex: 0 0 auto; font-size: 12px; line-height: 20px; color: var(--ss-fg-52); }
  /* Hovering a card that has relations dims every card outside its family (parent and sub sessions). */
  .ss-row { transition: background-color 100ms ease, opacity 120ms ease; }
  .ss-list.relating .ss-row:not(.related) { opacity: 0.4; }
  .ss-list.relating .ss-row.related.child::before, .ss-list.relating .ss-row.related.child::after { border-color: var(--ss-fg-52); }

  /* A tab waiting for others (tabLinks.ts): a chip per tab it waits for (× stops waiting), and a
     line in the gutter from that tab's card to this one, coloured by the state of the tab waited for. */
  .ss-list { position: relative; }
  .ss-waits { display: flex; flex-wrap: wrap; gap: 4px; }
  .ss-wait { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; height: 20px; padding: 0 2px 0 6px; border-radius: 10px; background: var(--ss-fg-8); color: var(--ss-fg-74); font-size: 12px; cursor: default; }
  .ss-wait-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ss-wait button { display: flex; align-items: center; justify-content: center; width: 16px; height: 16px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--ss-fg-52); font: inherit; font-size: 12px; line-height: 1; cursor: pointer; }
  .ss-wait button:hover { background: var(--ss-fg-12); color: var(--ss-fg); }
  .ss-links { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; z-index: 1; }
  .ss-links path { fill: none; stroke-width: 1.25; }
  .ss-list.relating .ss-links path:not(.related) { opacity: 0.35; }
  /* Drag a card onto another: the target lights up, the dragged card dims. */
  .ss-row.dragging { opacity: 0.5; }
  .ss-ghost { position: fixed; z-index: 1001; max-width: 200px; padding: 2px 8px; border-radius: 4px; background: var(--vscode-editorWidget-background, #252526); border: 1px solid var(--vscode-focusBorder, #007fd4); color: var(--vscode-foreground); font-family: var(--vscode-font-family); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
  body.ss-dragging, body.ss-dragging * { cursor: grabbing !important; user-select: none; }
  .ss-row.drop-target { box-shadow: inset 0 0 0 1px var(--vscode-focusBorder, #007fd4); }
  /* The dragged card (the source of the result) while a drop is pending: dashed outline. */
  .ss-row.drag-source { outline: 1px dashed var(--vscode-focusBorder, #007fd4); outline-offset: -1px; }
  .ss-links path.preview { stroke-width: 1.5; stroke-dasharray: 3 2; }
  .ss-links path.preview:last-child { stroke-dasharray: none; }
  .ss-ctx button[disabled] { opacity: 0.45; cursor: default; background: transparent; color: inherit; }
  .ss-ctx .ss-ctx-title { padding: 2px 10px 4px; font-size: 11px; color: color-mix(in srgb, var(--vscode-foreground) 60%, transparent); }

  /* Context menu of a card (right click, Shift+F10): the tab's own actions, drawn as VS Code's menus. */
  .ss-ctx { position: fixed; z-index: 1000; min-width: 160px; padding: 4px; border-radius: 6px; border: 1px solid var(--vscode-menu-border, var(--vscode-widget-border, transparent)); background: var(--vscode-menu-background, var(--vscode-editorWidget-background, #252526)); color: var(--vscode-menu-foreground, var(--vscode-foreground)); box-shadow: 0 2px 8px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.36)); font-family: var(--vscode-font-family); font-size: 13px; outline: none; }
  .ss-ctx button { display: flex; align-items: center; width: 100%; height: 24px; padding: 0 10px; border: 0; border-radius: 4px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .ss-ctx button:hover, .ss-ctx button:focus { outline: none; background: var(--vscode-menu-selectionBackground, var(--vscode-list-activeSelectionBackground, #04395e)); color: var(--vscode-menu-selectionForeground, var(--vscode-list-activeSelectionForeground, #fff)); }
  .ss-ctx hr { height: 1px; margin: 4px 6px; border: 0; background: var(--vscode-menu-separatorBackground, color-mix(in srgb, var(--vscode-foreground) 18%, transparent)); }
  .ss-top { display: flex; align-items: flex-start; gap: 9px; min-width: 0; }
  /* Two lines beside the mascot: the tab's name, then what it is doing (smaller, one line, whole in
     its tooltip). The second line keeps its height when empty, so every card has one height. */
  .ss-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
  .ss-name { font-size: 13px; line-height: 20px; color: var(--ss-fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ss-doing { min-height: 16px; font-size: 12px; line-height: 16px; color: var(--ss-fg-74); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ss-row.state-needs .ss-doing { color: var(--ss-warn); }
  .ss-row.state-error .ss-doing { color: var(--ss-err); }
  .ss-row.state-idle .ss-doing, .ss-row.state-ended .ss-doing { color: var(--ss-fg-52); }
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
  .ss-seen:focus-visible, .ss-files:focus-visible, .ss-trow:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); outline-offset: -1px; }
  /* The session's pending files as a folder tree, as VS Code's Explorer draws it: 8px per level,
     a chevron per folder (click folds it), indent guides always shown, +/− at the right of a file.
     Shown under the row it belongs to while that row is open; only one row is open at a time. */
  .ss-flist { display: none; max-height: 264px; overflow-y: auto; padding: 2px 0; border-radius: 4px; background: var(--ss-fg-5); cursor: default; }
  .ss-row.files-open .ss-flist { display: block; }
  .ss-trow { display: flex; align-items: center; gap: 4px; width: 100%; height: 22px; padding: 0 6px 0 calc(2px + var(--d) * 8px); border: 0; border-radius: 0; background: transparent; color: var(--ss-fg-74); font: inherit; font-size: 12px; text-align: left; cursor: pointer; }
  .ss-trow:hover { background: var(--ss-fg-8); color: var(--ss-fg); }
  .ss-twist { flex: 0 0 12px; display: flex; align-items: center; justify-content: center; color: var(--ss-fg-66); }
  .ss-twist svg { transform: rotate(90deg); transition: transform 100ms ease; }
  .ss-dir.collapsed > .ss-trow .ss-twist svg { transform: none; }
  .ss-trow img { flex: 0 0 14px; width: 14px; height: 14px; object-fit: contain; }
  .ss-fname { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ss-fstat { flex: 0 0 auto; display: inline-flex; gap: 5px; margin-left: auto; padding-left: 6px; font-size: 11px; }
  .ss-kids { position: relative; }
  .ss-kids::before { content: ''; position: absolute; top: 0; bottom: 0; left: calc(8px + var(--d) * 8px); border-left: 1px solid var(--vscode-tree-indentGuidesStroke, var(--ss-line)); opacity: 0.6; pointer-events: none; }
  .ss-dir.collapsed > .ss-kids { display: none; }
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

interface FileNode { dirs: Map<string, FileNode>; files: NonNullable<SessionRow['fileList']> }

/** The files as a folder tree (paths relative to the workspace, as the Explorer shows them). */
function fileTree(files: NonNullable<SessionRow['fileList']>): FileNode {
  const root: FileNode = { dirs: new Map(), files: [] };
  for (const f of files) {
    const parts = vscode.workspace.asRelativePath(f.filePath, false).split(/[\\/]/).filter(Boolean);
    let node = root;
    for (const part of parts.slice(0, -1)) {
      let next = node.dirs.get(part);
      if (!next) { next = { dirs: new Map(), files: [] }; node.dirs.set(part, next); }
      node = next;
    }
    node.files.push(f);
  }
  return root;
}

/** Folders first, then files, each by name (the Explorer's order). */
function treeHtml(node: FileNode, depth: number, dirPath: string, iconBase: string): string {
  const dirs = [...node.dirs].sort(([a], [b]) => a.localeCompare(b)).map(([name, child]) => {
    const full = dirPath ? `${dirPath}/${name}` : name;
    return `<div class="ss-dir" data-dir="${esc(full)}">`
      + `<button class="ss-trow" type="button" data-toggle-dir="1" style="--d:${depth}" title="${esc(full)}"><span class="ss-twist">${CHEVRON}</span><span class="ss-fname">${esc(name)}</span></button>`
      + `<div class="ss-kids" style="--d:${depth}">${treeHtml(child, depth + 1, full, iconBase)}</div></div>`;
  }).join('');
  const files = [...node.files].sort((a, b) => path.basename(a.filePath).localeCompare(path.basename(b.filePath))).map((f) =>
    `<button class="ss-trow" type="button" data-path="${esc(f.filePath)}" style="--d:${depth}" title="${esc(f.filePath)}">`
    + `<span class="ss-twist"></span><img src="${esc(iconBase + fileIconName(f.filePath))}" alt="">`
    + `<span class="ss-fname">${esc(path.basename(f.filePath))}</span>`
    + `<span class="ss-fstat"><span class="ss-add">+${f.additions}</span><span class="ss-del">−${f.deletions}</span></span></button>`).join('');
  return dirs + files;
}

function fileListHtml(files: NonNullable<SessionRow['fileList']>, iconBase: string): string {
  return `<div class="ss-flist">${treeHtml(fileTree(files), 0, '', iconBase)}</div>`;
}

/** What the session is doing, in its own words: the main line of the card. */
function doingHtml(row: SessionRow, labels?: Map<string, string>): string {
  // Only the session's own words: the state itself (working, waiting, ended…) is the mascot's job,
  // so the line stays empty (no "Thinking") until the session says or runs something.
  // Idle, waiting for other tabs to finish
  if (row.waitsFor?.length && (row.state === 'idle' || row.state === 'doneUnseen')) {
    const names = row.waitsFor.map((k) => labels?.get(k) ?? k);
    return `<span class="ss-muted">${esc(`Waiting for ${names.join(', ')}`)}</span>`;
  }
  if (!row.activity) { return ''; }
  // Waiting on its sub sessions (session_spawn calls): say so, not the tool line
  const subs = row.subSessions?.length ?? 0;
  if (row.state === 'working' && subs && row.activity.startsWith('Sub session(')) {
    return esc(`Waiting for ${subs} ${subs === 1 ? 'sub session' : 'sub sessions'}`);
  }
  return row.state === 'working' ? toolHtml(row.activity) : esc(row.activity);
}

/** One chip per tab this one waits for: its name and × (stop waiting). */
function waitsHtml(row: SessionRow, opts: SessionListOptions): string {
  if (!row.waitsFor?.length || !row.tabId) { return ''; }
  const chips = row.waitsFor.map((key) => {
    const name = opts.labels?.get(key) ?? key;
    return `<span class="ss-wait" title="${esc(`When "${name}" finishes, its result is sent here`)}">→ <span class="ss-wait-name">${esc(name)}</span>`
      + `<button type="button" data-unwait="${esc(key)}" data-target="${esc(row.tabId!)}" title="Stop waiting" aria-label="Stop waiting">×</button></span>`;
  }).join('');
  return `<div class="ss-waits">${chips}</div>`;
}

export interface SessionListOptions {
  /** Row labels by key (filled in by renderSessionList), for the chips of waiting tabs. */
  labels?: Map<string, string>;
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
  opts = { ...opts, labels: new Map(rows.map((r) => [r.key, (r.label || KIND_LABEL[r.kind]).replace(/^↳\s*/, '')])) };
  return `<div class="ss-list">${head}${rows.map((row, i) => renderRow(row, opts, String(i), !!row.parentKey && rows[i + 1]?.parentKey !== row.parentKey)).join('')}</div>`;
}

function renderRow(row: SessionRow, opts: SessionListOptions, uid: string, lastChild: boolean): string {
  const classes = ['ss-row', `state-${row.state}`];
  if (row.parentKey) { classes.push('child'); }
  if (lastChild) { classes.push('last'); }
  if (!row.tabId) { classes.push('outside'); }
  if (row.tabId && row.tabId === opts.currentTabId) { classes.push('current'); }
  const focus = row.tabId ? ` data-focus-tab="${esc(row.tabId)}"` : '';
  const tip = `${row.label || KIND_LABEL[row.kind]}\n${row.parentKey ? 'Sub session' : KIND_LABEL[row.kind]}\n${STATE_LABEL[row.state]}`;
  const subs = row.subSessions?.length
    ? `<span class="ss-subs" title="${esc(`${row.subSessions.length} running ${row.subSessions.length === 1 ? 'sub session' : 'sub sessions'}\n${row.subSessions.join('\n')}`)}">↳ ${row.subSessions.length}</span>`
    : '';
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
  const parent = (row.parentKey ? ` data-parent="${esc(row.parentKey)}"` : '')
    + (row.waitsFor?.length ? ` data-waits="${esc(row.waitsFor.join(' '))}"` : '')
    + ` data-kind="${row.kind}" data-label="${esc((row.label || KIND_LABEL[row.kind]).replace(/^↳\s*/, ''))}"`;
  return `<div class="${classes.join(' ')}" data-key="${esc(row.key)}"${parent}${focus} tabindex="0" role="button" title="${esc(tip)}">`
    + '<div class="ss-top">'
    + `<div class="ss-icon">${icon(row, uid)}${badge}<span class="ss-dot"></span></div>`
    + '<div class="ss-main">'
    + `<div class="ss-name">${esc((row.label || KIND_LABEL[row.kind]).replace(/^↳\s*/, ''))}</div>`
    + `<div class="ss-doing"${row.activity ? ` title="${esc(row.activity)}"` : ''}>${doingHtml(row, opts.labels)}</div>`
    + '</div>'
    + subs
    + `<span class="ss-time" data-since="${row.since}" title="Time in this state">${ago(row.since)}</span>`
    + toolsBtn
    + '</div>'
    + toolsList
    + waitsHtml(row, opts)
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
    /** Folded folders of the file trees, by row key + folder path (kept across re-renders). */
    var foldedDirs = new Set();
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
        row.querySelectorAll('.ss-dir').forEach(function (dir) {
          dir.classList.toggle('collapsed', foldedDirs.has(row.dataset.key + '\\n' + dir.dataset.dir));
        });
        row.classList.toggle('files-open', filesOpen === row.dataset.key);
        row.classList.toggle('tools-open', toolsOpen.has(row.dataset.key));
      });
      if (typeof drawLinks === 'function') drawLinks();
      if (typeof relateNow === 'function') relateNow();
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
      if ((b = t.closest('[data-toggle-dir]'))) {
        var dk = b.closest('.ss-row').dataset.key + '\\n' + b.closest('.ss-dir').dataset.dir;
        if (foldedDirs.has(dk)) foldedDirs.delete(dk); else foldedDirs.add(dk);
        apply();
        return;
      }
      if ((b = t.closest('.ss-flist [data-path]'))) { post({ type: 'openFile', path: b.dataset.path }); return; }
      if (t.closest('.ss-flist')) return;
      if ((b = t.closest('[data-seen-session]'))) { post({ type: 'markSessionSeen', key: b.dataset.seenSession }); return; }
      if ((b = t.closest('[data-unwait]'))) { post({ type: 'unwaitTab', source: b.dataset.unwait, target: b.dataset.target }); return; }
      if (t.closest('.ss-wait')) return;
      if ((b = t.closest('[data-focus-tab]'))) post({ type: 'focusTab', id: b.dataset.focusTab });
    });
    /** Hovering a card of a family (a tab and its sub sessions) dims the cards outside it. */
    var list = function () { return root.querySelector('.ss-list'); };
    /** The hovered family, re-applied after every re-render (the list redraws while sessions work). */
    var hoverFamily = null;
    var hoverKey = null;
    function relate(row) {
      hoverKey = row ? row.dataset.key : null;
      hoverFamily = row ? (row.dataset.parent || row.dataset.key) : null;
      relateNow();
    }
    function relateNow() {
      var l = list();
      if (!l) return;
      var family = hoverFamily;
      var hovered = hoverKey;
      // A family: the tab and its sub sessions, plus the tabs linked to the hovered one by a wait
      var members = family ? Array.from(l.querySelectorAll('.ss-row')).filter(function (r) {
        if (r.dataset.key === family || r.dataset.parent === family) return true;
        var waits = (r.dataset.waits || '').split(' ');
        var hoveredRow = l.querySelector('.ss-row[data-key="' + (window.CSS && CSS.escape ? CSS.escape(hovered) : hovered) + '"]');
        var hoveredWaits = hoveredRow ? (hoveredRow.dataset.waits || '').split(' ') : [];
        return waits.indexOf(hovered) >= 0 || hoveredWaits.indexOf(r.dataset.key) >= 0;
      }) : [];
      l.querySelectorAll('.ss-links path').forEach(function (p) {
        p.classList.toggle('related', !!hovered && (p.dataset.source === hovered || p.dataset.target === hovered));
      });
      l.classList.toggle('relating', members.length > 1);
      l.querySelectorAll('.ss-row').forEach(function (r) { r.classList.toggle('related', members.length > 1 && members.indexOf(r) >= 0); });
    }
    root.addEventListener('mouseover', function (e) {
      var row = e.target instanceof Element ? e.target.closest('.ss-row') : null;
      relate(row);
    });
    root.addEventListener('mouseleave', function () { relate(null); });
    /**
     * Context menu of a card of this window, and the menu shown where a card is dropped on another.
     * Items: { label, run } or { label, page: () => items } (a second page, with a way back), null for
     * a separator, { title } for a heading, { label, disabled: true }.
     */
    var ctx = null;
    function closeCtx() {
      if (!ctx) return;
      ctx.remove();
      ctx = null;
      document.removeEventListener('mousedown', outside, true);
    }
    function outside(e) { if (ctx && !ctx.contains(e.target)) { closeCtx(); clearDrop(); } }
    function rowsOf() { return Array.from(root.querySelectorAll('.ss-row[data-focus-tab]')); }
    function labelOf(row) { return row.dataset.label || 'tab'; }
    function waitsOf(row) { return (row.dataset.waits || '').split(' ').filter(Boolean); }
    function fill(items, back) {
      ctx.innerHTML = '';
      if (back) items = [{ label: '‹ Back', run: back, keep: true }, null].concat(items);
      items.forEach(function (item) {
        if (!item) { ctx.appendChild(document.createElement('hr')); return; }
        if (item.title) {
          var t = document.createElement('div');
          t.className = 'ss-ctx-title';
          t.textContent = item.title;
          ctx.appendChild(t);
          return;
        }
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.textContent = item.label + (item.page ? '  ›' : '');
        if (item.disabled) b.disabled = true;
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          if (item.page) { fill(item.page(), function () { fill(items, back); }); return; }
          if (!item.keep) closeCtx();
          item.run();
        });
        ctx.appendChild(b);
      });
      var first = ctx.querySelector('button:not([disabled])');
      if (first) first.focus();
    }
    function openMenu(items, x, y, onClose) {
      closeCtx();
      ctx = document.createElement('div');
      ctx.className = 'ss-ctx';
      ctx.setAttribute('role', 'menu');
      ctx.tabIndex = -1;
      ctx.addEventListener('keydown', function (e) {
        var list = Array.from(ctx.querySelectorAll('button:not([disabled])'));
        var at = list.indexOf(document.activeElement);
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCtx(); if (onClose) onClose(); }
        else if (e.key === 'ArrowDown' && list.length) { e.preventDefault(); list[(at + 1) % list.length].focus(); }
        else if (e.key === 'ArrowUp' && list.length) { e.preventDefault(); list[(at - 1 + list.length) % list.length].focus(); }
      });
      document.body.appendChild(ctx);
      fill(items);
      var w = ctx.offsetWidth, h = ctx.offsetHeight;
      ctx.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 4)) + 'px';
      ctx.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 4)) + 'px';
      document.addEventListener('mousedown', outside, true);
    }
    function cardMenu(row) {
      var id = row.dataset.focusTab;
      return [
        { label: 'Open tab', run: function () { post({ type: 'focusTab', id: id }); } },
        { label: 'Rename…', run: function () { post({ type: 'renameTab', id: id }); } },
        null,
        { label: 'Close tab', run: function () { post({ type: 'closeTab', id: id }); } },
      ];
    }
    function openCtx(row, x, y) {
      if (!row.dataset.focusTab) return;
      openMenu(cardMenu(row), x, y, function () { row.focus(); });
    }
    root.addEventListener('contextmenu', function (e) {
      var row = e.target instanceof Element ? e.target.closest('.ss-row[data-focus-tab]') : null;
      if (!row) return;
      e.preventDefault();
      e.stopPropagation();
      openCtx(row, e.clientX, e.clientY);
    });
    window.addEventListener('blur', closeCtx);
    window.addEventListener('resize', closeCtx);

    /**
     * Drag a card onto a Claude UI card: send it the dragged tab's result, now or when it is done.
     * Pointer events, not HTML5 drag and drop (which does not work inside VS Code webviews; the tab
     * strip's drag in paneLayout.js is done the same way): past a few pixels of movement a small
     * label follows the pointer, the card under it lights up, and releasing there opens the menu.
     */
    var drag = null;
    var swallowClick = false;
    function clearDrop() { preview = null; drawLinks(); }
    function dropRowAt(x, y) {
      var el = document.elementFromPoint(x, y);
      var row = el && root.contains(el) ? el.closest('.ss-row[data-focus-tab]') : null;
      return row && drag && row.dataset.key !== drag.key && row.dataset.kind === 'claude' ? row : null;
    }
    function endDrag() {
      if (!drag) return;
      if (drag.ghost) drag.ghost.remove();
      drag.row.classList.remove('dragging');
      document.body.classList.remove('ss-dragging');
      drag = null;
    }
    root.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      var t = e.target instanceof Element ? e.target : null;
      var row = t ? t.closest('.ss-row[data-focus-tab]') : null;
      // Buttons, chips and the open lists of a card keep their own clicks
      if (!row || t.closest('button, .ss-flist, .ss-tools, .ss-wait')) return;
      drag = { row: row, key: row.dataset.key, x: e.clientX, y: e.clientY, pointerId: e.pointerId, ghost: null };
    });
    // On the document: the list is redrawn while sessions work, which can replace the card held
    document.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (!drag.ghost) {
        if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) < 6) return;
        closeCtx();
        drag.ghost = document.createElement('div');
        drag.ghost.className = 'ss-ghost';
        drag.ghost.textContent = labelOf(drag.row);
        document.body.appendChild(drag.ghost);
        drag.row.classList.add('dragging');
        document.body.classList.add('ss-dragging');
      }
      e.preventDefault();
      drag.ghost.style.left = (e.clientX + 12) + 'px';
      drag.ghost.style.top = (e.clientY + 8) + 'px';
      var row = dropRowAt(e.clientX, e.clientY);
      var to = row ? row.dataset.key : null;
      if (!preview || preview.to !== to) { preview = { from: drag.key, to: to }; drawLinks(); }
    });
    document.addEventListener('pointerup', function (e) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      var moved = !!drag.ghost;
      var from = drag.key;
      var src = drag.row;
      var row = moved ? dropRowAt(e.clientX, e.clientY) : null;
      endDrag();
      if (!moved) return;
      // Where the source sits from the target, for the menu's heading
      var rows = Array.from(root.querySelectorAll('.ss-row'));
      var srcAbove = row ? rows.findIndex(function (r) { return r.dataset.key === from; }) < rows.indexOf(row) : true;
      // The click that follows the release is part of the drag, not a click on the card
      swallowClick = true;
      setTimeout(function () { swallowClick = false; }, 0);
      if (!row) { clearDrop(); return; }
      var name = labelOf(src);
      var to = row.dataset.focusTab;
      // The dashed arrow stays while the menu is open: source (dashed outline) → this card
      preview = { from: from, to: row.dataset.key };
      drawLinks();
      openMenu([
        { title: (srcAbove ? '↑ ' : '↓ ') + name + '  →  ' + labelOf(row) + ' (this card)' },
        { label: 'Read its result now', run: function () { clearDrop(); post({ type: 'sendTabResult', from: from, to: to }); } },
        { label: 'Read its result when it finishes', run: function () { clearDrop(); post({ type: 'waitTab', source: from, target: to }); } },
      ], e.clientX, e.clientY, clearDrop);
    });
    document.addEventListener('pointercancel', function () { endDrag(); clearDrop(); });
    root.addEventListener('click', function (e) {
      if (swallowClick) { e.stopPropagation(); e.preventDefault(); swallowClick = false; }
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && drag) { endDrag(); clearDrop(); }
    });

    /**
     * Lines in the gutter: from a card waited for to the card waiting (its chips), arrowhead at the
     * waiting card, two lanes at most; plus, while a card is dragged onto another or the drop menu is
     * open, a dashed preview arrow from the dragged card (the source) to the target, so the direction
     * is clear even when both tabs have the same name.
     */
    var preview = null;
    function rowByKey(l, key) {
      return l.querySelector('.ss-row[data-key="' + (window.CSS && CSS.escape ? CSS.escape(key) : key) + '"]');
    }
    function linkPath(svg, base, source, target, lane, color, cls) {
      var ns = 'http://www.w3.org/2000/svg';
      var s = source.getBoundingClientRect(), t = target.getBoundingClientRect();
      var x = 2.5 + lane * 3;
      var y1 = s.top - base.top + 16, y2 = t.top - base.top + 16;
      var sx = s.left - base.left, tx = t.left - base.left;
      var dir = y2 > y1 ? 1 : -1;
      var r = Math.min(4, Math.abs(y2 - y1) / 2);
      var line = 'M' + sx + ' ' + y1 + ' H' + (x + r) + ' Q' + x + ' ' + y1 + ' ' + x + ' ' + (y1 + dir * r)
        + ' V' + (y2 - dir * r) + ' Q' + x + ' ' + y2 + ' ' + (x + r) + ' ' + y2 + ' H' + (tx - 1);
      var head = 'M' + (tx - 4) + ' ' + (y2 - 3) + ' L' + (tx - 1) + ' ' + y2 + ' L' + (tx - 4) + ' ' + (y2 + 3);
      [line, head].forEach(function (d) {
        var p = document.createElementNS(ns, 'path');
        p.setAttribute('d', d);
        p.setAttribute('stroke', color);
        if (cls) p.setAttribute('class', cls);
        p.dataset.source = source.dataset.key;
        p.dataset.target = target.dataset.key;
        svg.appendChild(p);
      });
    }
    function drawLinks() {
      var l = list();
      if (!l) return;
      var old = l.querySelector('.ss-links');
      if (old) old.remove();
      l.querySelectorAll('.drag-source, .drop-target').forEach(function (r) { r.classList.remove('drag-source', 'drop-target'); });
      var pairs = [];
      l.querySelectorAll('.ss-row[data-waits]').forEach(function (target) {
        waitsOf(target).forEach(function (key) {
          var source = rowByKey(l, key);
          if (source) pairs.push([source, target]);
        });
      });
      var ps = preview && rowByKey(l, preview.from);
      var pt = preview && preview.to && rowByKey(l, preview.to);
      if (ps) ps.classList.add('drag-source');
      if (pt) pt.classList.add('drop-target');
      if (!pairs.length && !(ps && pt)) return;
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'ss-links');
      var base = l.getBoundingClientRect();
      pairs.slice(0, 2).forEach(function (pair, lane) {
        var glow = getComputedStyle(pair[0]).getPropertyValue('--glow').trim();
        linkPath(svg, base, pair[0], pair[1], lane, glow || 'var(--ss-fg-36)');
      });
      if (ps && pt) {
        linkPath(svg, base, ps, pt, Math.min(pairs.length, 2), 'var(--vscode-focusBorder, #007fd4)', 'preview');
      }
      l.insertBefore(svg, l.firstChild);
    }
    root.addEventListener('keydown', function (e) {
      var row = e.target instanceof Element && e.target.classList.contains('ss-row') ? e.target : null;
      if (!row) return;
      if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
        e.preventDefault();
        var r = row.getBoundingClientRect();
        openCtx(row, r.left + 16, r.top + 20);
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var rows = Array.from(root.querySelectorAll('.ss-row'));
        var at = rows.indexOf(row);
        var next = rows[e.key === 'ArrowDown' ? Math.min(rows.length - 1, at + 1) : Math.max(0, at - 1)];
        if (next) next.focus();
      }
    });
    /**
     * The list is redrawn while sessions work (several times a second). Replacing the card between a
     * press and its release loses the click (its target is gone), so a redraw that comes while the
     * pointer is down waits for the release, and runs after the click it ends.
     */
    var pressed = false;
    var heldHtml = null;
    var lastHtml = null;
    root.addEventListener('pointerdown', function () { pressed = true; }, true);
    function release() {
      if (!pressed) return;
      pressed = false;
      if (heldHtml === null) return;
      setTimeout(function () {
        if (pressed || heldHtml === null) return;
        var html = heldHtml;
        heldHtml = null;
        fillList(html);
      }, 0);
    }
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', release, true);
    window.addEventListener('blur', release);
    function fillList(html) {
      if (html === lastHtml) return;
      lastHtml = html;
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
    }
    setInterval(function () {
      root.querySelectorAll('[data-since]').forEach(function (el) { el.textContent = ago(Number(el.dataset.since)); });
    }, 5000);
    return {
      set: function (html) {
        if (pressed) { heldHtml = html; return; }
        heldHtml = null;
        fillList(html);
      },
      first: function () { return root.querySelector('.ss-row'); },
    };
  };
})();
`;

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
