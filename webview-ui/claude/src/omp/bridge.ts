/**
 * OMP2 UI: messages between this iframe and the terminal webview around it.
 *
 * Up: `parent.postMessage({ __claudeUi: tabId, message })`, the same envelope as
 * a Claude UI tab, but the parent (terminalHtml.ts, onOmpvMessage) turns these
 * messages into the OMP host messages; they never reach the Claude agent.
 * Down: `{ type: 'omp', msg }`, msg being a TSP message or `{ t: 'exit' }`.
 */
import type { TspMessage } from './doc';

export type OmpUp =
  | { type: 'hello' }
  | { type: 'input'; data: string }
  | { type: 'tspEvent'; event: Record<string, unknown> }
  | { type: 'image'; mime: string; data: string }
  | { type: 'focus'; focused: boolean }
  | { type: 'open'; href: string }
  | { type: 'dropFiles'; paths: string[] }
  | { type: 'restart' };

const tabId = window.UIC_BOOTSTRAP?.id ?? '';

export function sendUp(message: OmpUp): void {
  window.parent.postMessage({ __claudeUi: tabId, message }, '*');
}

/** Listens for the parent's TSP messages; returns the disposer. */
export function onDown(handler: (msg: TspMessage) => void): () => void {
  const listen = (event: MessageEvent) => {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (!data || data.type !== 'omp' || !data.msg) return;
    handler(data.msg as TspMessage);
  };
  window.addEventListener('message', listen);
  return () => window.removeEventListener('message', listen);
}
