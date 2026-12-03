import { DiffManager, DiffPreviewMetadata } from '../diff/diffManager';
import { UNKNOWN_SESSION } from '../diff/attributionLedger';
import type { PendingSessionGroup } from '../views/pendingTree';
import { SessionMonitor } from './sessionMonitor';

/**
 * Pending files grouped by the session that wrote them (Agent mode kiểu Watch), in the
 * Sessions menu order, with "Unknown session" last. A file several sessions wrote is in each group.
 */
export function groupPendingBySession(
  metadata: DiffPreviewMetadata[],
  diffManager: DiffManager,
  monitor: SessionMonitor,
): PendingSessionGroup[] {
  const rows = monitor.rows();
  const groups = new Map<string, PendingSessionGroup>(rows.map((row) => [row.key, { key: row.key, label: row.label, files: [] }]));
  const unknown: PendingSessionGroup = { key: UNKNOWN_SESSION, label: 'Unknown session', files: [] };
  for (const file of metadata) {
    const keys = new Set(diffManager.sessionsOf(file.filePath));
    let placed = false;
    for (const key of keys) {
      const group = groups.get(key);
      if (group) { group.files.push(file); placed = true; }
    }
    if (!placed) { unknown.files.push(file); }
  }
  return [...groups.values(), unknown].filter((g) => g.files.length > 0);
}
