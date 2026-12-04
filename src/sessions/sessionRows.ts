import { DiffManager, DiffPreviewMetadata } from '../diff/diffManager';
import type { LayoutNode } from '../terminal/terminalTypes';
import { SessionMonitor } from './sessionMonitor';
import { SessionRow } from './sessionTypes';

function tabOrder(node: LayoutNode | undefined, out: string[] = []): string[] {
  if (!node) { return out; }
  if (node.type === 'group') { out.push(...node.tabs); } else { node.children.forEach((child) => tabOrder(child, out)); }
  return out;
}

/**
 * Sessions menu rows with line 3 filled in (pending files each session wrote), in tab-strip
 * order (the split layout's groups, left to right), sessions outside this window last.
 */
export function buildSessionRows(
  monitor: SessionMonitor,
  diffManager: DiffManager,
  metadata: DiffPreviewMetadata[],
  layout: LayoutNode | undefined,
  /** Tabs waiting for others (Sessions list: "Wait for…") */
  waitsFor?: (tabId: string) => string[],
): SessionRow[] {
  const rows = monitor.rows();
  const byKey = new Map<string, { files: number; additions: number; deletions: number; fileList: DiffPreviewMetadata[] }>();
  for (const file of metadata) {
    for (const key of new Set(diffManager.sessionsOf(file.filePath))) {
      const sum = byKey.get(key) ?? { files: 0, additions: 0, deletions: 0, fileList: [] };
      sum.files++;
      sum.additions += file.additions;
      sum.deletions += file.deletions;
      sum.fileList.push(file);
      byKey.set(key, sum);
    }
  }
  for (const row of rows) {
    Object.assign(row, byKey.get(row.key) ?? { files: 0, additions: 0, deletions: 0, fileList: [] });
    const waits = row.tabId && waitsFor ? waitsFor(row.tabId) : [];
    if (waits.length) { row.waitsFor = waits; }
  }
  const order = new Map(tabOrder(layout).map((id, i) => [id, i]));
  const pos = (row: SessionRow): number => (row.tabId !== undefined && order.has(row.tabId) ? order.get(row.tabId)! : Infinity);
  const sorted = rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => (pos(a.row) - pos(b.row)) || (a.i - b.i))
    .map(({ row }) => row);
  return nestSubSessions(sorted);
}

/**
 * Sub sessions right under their parent (in their own order), whatever their place in the tab
 * strip: the relation matters more than the position. A sub session whose parent is not listed
 * stays where it is, as a tab of its own. The parent gets the titles of the running ones.
 */
function nestSubSessions(rows: SessionRow[]): SessionRow[] {
  const keys = new Set(rows.map((row) => row.key));
  const children = new Map<string, SessionRow[]>();
  for (const row of rows) {
    if (row.parentKey && keys.has(row.parentKey)) {
      const list = children.get(row.parentKey) ?? [];
      list.push(row);
      children.set(row.parentKey, list);
    } else {
      row.parentKey = undefined;
    }
  }
  const out: SessionRow[] = [];
  for (const row of rows) {
    if (row.parentKey) { continue; }
    out.push(row);
    const kids = children.get(row.key) ?? [];
    row.subSessions = kids.filter((k) => k.state === 'working' || k.state === 'needs').map((k) => k.label.replace(/^↳\s*/, ''));
    out.push(...kids);
  }
  return out;
}
