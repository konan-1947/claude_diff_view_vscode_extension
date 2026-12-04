/**
 * Sessions menu: one row per agent tab (Claude UI, OMP, `claude` in a terminal tab) and per
 * `claude` session of this workspace running elsewhere. See
 * docs/superpowers/specs/2026-12-03-agent-mode-watch-design.md (mục 5).
 */

export type SessionRowKind = 'claude' | 'omp' | 'terminal' | 'external';

/**
 * needs: waiting for the user (permission, question). working: running a turn.
 * doneUnseen: a turn ended while its tab was not in front. idle: nothing to look at.
 * idle: alive, ready for the next message. error: the last turn failed (the session is still
 * alive). ended: the session's process exited.
 */
export type SessionRowState = 'needs' | 'working' | 'doneUnseen' | 'idle' | 'error' | 'ended';

export interface SessionRow {
  /** Attribution key (tab id, or 'ext:<claude session id>'). */
  key: string;
  /** Tab of this window, when there is one (click focuses it). */
  tabId?: string;
  kind: SessionRowKind;
  label: string;
  state: SessionRowState;
  /** When `state` began (ms). */
  since: number;
  /** Line 2: the running tool, the pending question, or the first line of the last answer. */
  activity: string;
  /** Running subagents' descriptions. */
  subagents: string[];
  /** Latest activities, newest last (line 2's tooltip). */
  history: string[];
  /** Sub session (session_spawn): the key of the tab that started it. */
  parentKey?: string;
  /** Tabs this one waits for (their keys): their result comes here when they finish (tabLinks.ts). */
  waitsFor?: string[];
  /** Running sub sessions of this tab (their titles), filled in by buildSessionRows. */
  subSessions?: string[];
  /** Line 3 (pending files attributed to this session), filled in by the panel. */
  files?: number;
  /** The pending files themselves (path and diff stats), listed under the row when it is opened. */
  fileList?: { filePath: string; additions: number; deletions: number; hunks: number }[];
  additions?: number;
  deletions?: number;
}
