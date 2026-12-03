/**
 * attributionLedger.ts
 *
 * Ghi nhận file nào do session nào sửa (Agent mode kiểu Watch, xem
 * docs/superpowers/specs/2026-12-03-agent-mode-watch-design.md). Luôn ghi, ở mọi kiểu,
 * để khi chuyển sang Watch thì diff đang pending vẫn biết thuộc session nào.
 *
 * Lưu dưới key riêng `ai-cli-diff.attribution` thay vì nhét vào SnapshotState: shape
 * snapshot giữ nguyên, store cũ vẫn load được. DiffManager lưu nó cùng lúc lưu
 * snapshot (cùng nhịp scheduleSave/saveNow) và prune theo snapshot.
 */

import * as vscode from 'vscode';

const STATE_KEY = 'ai-cli-diff.attribution';

/**
 * Id ổn định của một session: id tab terminal (Claude UI / OMP / terminal),
 * `ext:<claudeSessionId>` cho session `claude` ngoài cửa sổ này, `runner` cho built-in runner,
 * hoặc UNKNOWN_SESSION khi không biết ai ghi.
 */
export type SessionKey = string;
export const UNKNOWN_SESSION: SessionKey = 'unknown';

/** Key of a Claude UI conversation whose tab is not known yet (renamed to the tab id once it is). */
export function claudeSessionKey(sessionId: string): SessionKey {
  return 'claude-sid:' + sessionId;
}

export interface AttrEntry {
  sessionKey: SessionKey;
  /** Số thứ tự turn của session lúc ghi (0 khi không biết). */
  turn: number;
  /** Thời điểm ghi gần nhất của session này vào file (ms). */
  at: number;
}

/** Entry của file chưa có snapshot (ghi xong không tạo diff) bị bỏ khi lưu, sau khoảng này. */
const ORPHAN_TTL_MS = 60_000;

export class AttributionLedger {
  /** normalized path -> một entry cho mỗi session (giữ lần ghi gần nhất). */
  private readonly map = new Map<string, AttrEntry[]>();

  constructor(private readonly memento: vscode.Memento) {}

  /** `hasSnapshot`: chỉ giữ path còn snapshot (pending) lúc khởi động. */
  load(hasSnapshot: (path: string) => boolean): void {
    const saved = this.memento.get<Record<string, AttrEntry[]>>(STATE_KEY, {});
    for (const [path, entries] of Object.entries(saved)) {
      if (!hasSnapshot(path) || !Array.isArray(entries)) { continue; }
      const valid = entries.filter(isEntry);
      if (valid.length > 0) { this.map.set(path, valid); }
    }
  }

  save(hasSnapshot: (path: string) => boolean): Thenable<void> {
    const now = Date.now();
    const obj: Record<string, AttrEntry[]> = {};
    for (const [path, entries] of this.map) {
      if (hasSnapshot(path)) {
        obj[path] = entries;
      } else if (entries.every((e) => now - e.at > ORPHAN_TTL_MS)) {
        this.map.delete(path);
      }
    }
    return this.memento.update(STATE_KEY, obj);
  }

  /** Ghi nhận `key` vừa ghi `path`. Ghi bởi session đã biết thì xoá entry `unknown` cùng lúc. */
  record(path: string, key: SessionKey, turn: number, at: number): void {
    const entries = this.map.get(path) ?? [];
    const existing = entries.find((e) => e.sessionKey === key);
    if (existing) {
      existing.at = Math.max(existing.at, at);
      existing.turn = turn;
    } else {
      entries.push({ sessionKey: key, turn, at });
    }
    this.map.set(path, entries);
  }

  entries(path: string): readonly AttrEntry[] {
    return this.map.get(path) ?? [];
  }

  byPath(): ReadonlyMap<string, readonly AttrEntry[]> {
    return this.map;
  }

  /** Lần ghi gần nhất (ms) bởi một session đã biết (không phải unknown). */
  lastKnownWriteAt(path: string): number {
    let latest = 0;
    for (const e of this.map.get(path) ?? []) {
      if (e.sessionKey !== UNKNOWN_SESSION && e.at > latest) { latest = e.at; }
    }
    return latest;
  }

  /** Các path có entry của `key` và mọi lần ghi của `key` đều trước `before`. */
  pathsWrittenBefore(key: SessionKey, before: number): string[] {
    const result: string[] = [];
    for (const [path, entries] of this.map) {
      const mine = entries.find((e) => e.sessionKey === key);
      if (mine && mine.at < before) { result.push(path); }
    }
    return result;
  }

  /** Sau khi file được coi là đã xem tại `t`: bỏ mọi entry ghi trước `t`. */
  dropOlderThan(path: string, t: number): void {
    const entries = this.map.get(path);
    if (!entries) { return; }
    const kept = entries.filter((e) => e.at >= t);
    if (kept.length > 0) { this.map.set(path, kept); } else { this.map.delete(path); }
  }

  /**
   * Một nguồn biết muộn (transcript, session id được map vào tab sau) báo rằng `key` đã
   * ghi `path` quanh thời điểm `near`: chuyển entry `unknown` gần đó sang `key`.
   */
  reattribute(path: string, key: SessionKey, turn: number, near: number, windowMs: number): void {
    const entries = this.map.get(path);
    const unknown = entries?.find((e) => e.sessionKey === UNKNOWN_SESSION);
    if (entries && unknown && Math.abs(unknown.at - near) <= windowMs) {
      this.map.set(path, entries.filter((e) => e !== unknown));
    }
    this.record(path, key, turn, Math.max(near, unknown?.at ?? 0));
  }

  /** Đổi tên khoá (vd. 'claude-sid:<id>' tạm → id tab khi biết tab sở hữu). */
  renameKey(from: SessionKey, to: SessionKey): void {
    for (const [path, entries] of this.map) {
      const old = entries.find((e) => e.sessionKey === from);
      if (!old) { continue; }
      const rest = entries.filter((e) => e !== old);
      this.map.set(path, rest);
      this.record(path, to, old.turn, old.at);
    }
  }

  prune(path: string): void {
    this.map.delete(path);
  }

  clear(): void {
    this.map.clear();
  }
}

function isEntry(value: unknown): value is AttrEntry {
  const e = value as AttrEntry;
  return !!e && typeof e.sessionKey === 'string' && typeof e.turn === 'number' && typeof e.at === 'number';
}
