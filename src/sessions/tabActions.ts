/**
 * Tab actions of the Sessions list's context menu (src/sessions/sessionRowsHtml.ts), shared by the
 * terminal's Sessions menu and the Agent mode Changes panel.
 */

import * as vscode from 'vscode';
import type { TerminalSessionStore } from '../terminal/terminalSessions';

/** Asks for a new name; an empty one gives the tab back its automatic title. */
export async function renameTabInteractive(tabs: TerminalSessionStore, id: string): Promise<void> {
  const tab = tabs.tabs().find((t) => t.id === id);
  if (!tab) { return; }
  const title = await vscode.window.showInputBox({
    title: 'Rename tab',
    value: tabs.userTitleOf(id) ?? tab.title,
    prompt: 'Leave empty to go back to the automatic name',
  });
  if (title === undefined) { return; }
  tabs.rename(id, title);
}
