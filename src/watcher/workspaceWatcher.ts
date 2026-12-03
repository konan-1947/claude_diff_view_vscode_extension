/**
 * workspaceWatcher.ts
 *
 * Theo dõi file thay đổi trong workspace qua VS Code API.
 * Khi bất kỳ file nào được ghi (bởi Claude, hay bất kỳ tool nào),
 * extension sẽ tự động snapshot và hiện inline diff.
 *
 * Flow:
 *   1. onDidSaveTextDocument → sync snapshot để FileSystemWatcher không trigger diff sai
 *   2. FileSystemWatcher → bắt được cả file ghi từ external process
 */

import * as vscode from 'vscode';
import * as path from 'path';
import { DiffManager } from '../diff/diffManager';
import { BaselineScanner } from './baselineScanner';
import { BaselineStore } from './baselineStore';
import { isTextFile, looksBinary } from './fileTypeRules';
import { isExcludedPathSegment } from './pathExclusions';
import { exceedsLineLimit, exceedsSizeLimitByBytes } from './fileSizeLimit';
import { BurstMeterConfig, WriteBurstMeter } from './writeBurstMeter';
import { AutoOpenQueue } from './autoOpenQueue';
import { notify } from '../util/notify';

interface ExternalWriteOptions {
  burstHoldOverride?: boolean;
  readDelayMs?: number;
}

export class WorkspaceWatcher {
  private disposables: vscode.Disposable[] = [];
  /** Debounce: thời điểm lần cuối xử lý mỗi file */
  private lastProcessed = new Map<string, number>();
  /**
   * Lần ghi rơi vào cửa sổ debounce không bị bỏ hẳn: xử lý lại một lần khi cửa sổ
   * hết, nếu không lần ghi cuối của một chuỗi ghi liên tiếp (vd: CLI ghi 2 lần
   * trong 500ms) bị nuốt và PENDING FILES giữ số +/− của lần ghi trước.
   */
  private readonly trailingWrites = new Map<string, NodeJS.Timeout>();
  /** Lưu thời điểm VS Code vừa Save file (để bỏ qua watcher trigger từ chính VS Code) */
  private savedFilesByVsCode = new Map<string, number>();
  private readonly snapshots: BaselineStore;
  private readonly baselineScanner: BaselineScanner;
  private readonly pendingTimers = new Set<NodeJS.Timeout>();
  /** Directory-create events waiting for one settled subtree reconciliation. */
  private readonly pendingDirectoryScans = new Map<string, NodeJS.Timeout>();
  private static readonly DIRECTORY_SETTLE_MS = 300;
  /** Path vừa bị xoá, gom lại để 1 lần `rm -rf` chỉ dọn 1 lần (xem handleExternalDelete). */
  private readonly pendingDeletes = new Set<string>();
  private deleteSettleTimer: NodeJS.Timeout | undefined;
  private static readonly DELETE_SETTLE_MS = 300;
  /** Debounce window is 500ms — keep entries an order of magnitude longer for safety, then drop. */
  private static readonly LAST_PROCESSED_TTL_MS = 60_000;
  /** VS Code save guard window is 2s — same safety multiplier. */
  private static readonly SAVED_BY_VSCODE_TTL_MS = 10_000;
  /**
   * Cờ "đang trong external batch operation" (vd: git checkout đổi branch).
   * Trong window này, mọi external write chỉ cập nhật baseline mà KHÔNG tạo diff.
   * Được set bởi GitBranchWatcher khi phát hiện .git/HEAD đổi.
   */
  private suppressUntil = 0;
  private readonly burstMeter = new WriteBurstMeter();
  /** Giữ external write đến khi initial baseline scan hoàn tất. */
  private baselineScansInProgress = 0;
  private readonly queuedExternalWrites = new Map<string, { burstHold: boolean; readDelayMs: number }>();
  /** Thời gian giữ file vượt ngưỡng burst chờ xác nhận git trước khi mở diff bình thường. */
  private holdMs = 2000;
  private maxAutoOpenDiffs = 50;
  private readonly autoOpen: AutoOpenQueue;
  /** File vượt ngưỡng burst, đang chờ xác nhận git (xem resolveOrHold/scheduleHoldResolve). */
  private readonly heldWrites = new Map<string, { originalContent: string; newContent: string; fileExistedBefore: boolean }>();
  private holdResolveTimer: NodeJS.Timeout | undefined;
  /** Mốc thời gian write-triggered diff-open gần nhất — dùng để nhận biết "write đầu cụm" trong resolveOrHold(). */
  private lastAutoOpenActivityAt = 0;
  /** Khoảng cách tối thiểu giữa 2 write để coi là 2 cụm khác nhau (và ghi lại hint activeTab mới). */
  private static readonly ACTIVE_TAB_CAPTURE_GAP_MS = 500;

  constructor(
    private readonly diffManager: DiffManager,
    private readonly shouldAutoOpenDiff: () => boolean = () => true
  ) {
    this.snapshots = new BaselineStore();
    this.baselineScanner = new BaselineScanner(this.snapshots);
    this.autoOpen = new AutoOpenQueue({
      openDiff: (p) => this.diffManager.openDiff(p, { preserveFocus: true }),
      isPending: (p) => this.diffManager.hasPendingDiff(p),
      pendingIndex: (p) => this.diffManager.getPendingIndex(p),
      openDiffCount: () => this.diffManager.getOpenPanelCount(),
      shouldAutoOpen: () => this.shouldAutoOpenDiff(),
      maxOpen: () => this.maxAutoOpenDiffs,
      notifyCapped: (skipped, max) => this.showCappedNotice(skipped, max),
    });
  }

  private showCappedNotice(skipped: number, max: number): void {
    notify(`${skipped} changed file(s) were not opened: ${max} diff tabs are already open. Review them in Pending Files.`);
  }

  start(): void {
    this.watchVscodeEvents();
    this.watchWorkspaceFolders();
    this.applyBurstConfig();
    const d = vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('ai-cli-diff-view.burstDetectionEnabled') ||
          e.affectsConfiguration('ai-cli-diff-view.burstDetectionWindowMs') ||
          e.affectsConfiguration('ai-cli-diff-view.burstDetectionThreshold') ||
          e.affectsConfiguration('ai-cli-diff-view.burstDetectionHoldMs') ||
          e.affectsConfiguration('ai-cli-diff-view.maxAutoOpenDiffs')) {
        this.applyBurstConfig();
      }
    });
    this.disposables.push(d);
  }

  private applyBurstConfig(): void {
    this.burstMeter.updateConfig(this.loadBurstMeterConfig());
    const config = vscode.workspace.getConfiguration('ai-cli-diff-view');
    const holdMs = config.get<number>('burstDetectionHoldMs', 2000);
    this.holdMs = Number.isFinite(holdMs) ? Math.min(10000, Math.max(500, holdMs)) : 2000;
    const maxAutoOpen = config.get<number>('maxAutoOpenDiffs', 50);
    this.maxAutoOpenDiffs = Number.isFinite(maxAutoOpen) ? Math.min(1000, Math.max(0, Math.floor(maxAutoOpen))) : 50;
  }

  private loadBurstMeterConfig(): BurstMeterConfig {
    const config = vscode.workspace.getConfiguration('ai-cli-diff-view');
    const windowMs = config.get<number>('burstDetectionWindowMs', 300);
    const threshold = config.get<number>('burstDetectionThreshold', 8);
    return {
      enabled: config.get<boolean>('burstDetectionEnabled', true),
      windowMs: Number.isFinite(windowMs) ? Math.min(5000, Math.max(50, windowMs)) : 300,
      threshold: Number.isFinite(threshold) ? Math.min(500, Math.max(2, threshold)) : 8,
    };
  }

  /**
   * Báo cho watcher biết vừa có external batch operation (vd: git checkout).
   * - Wipe baseline trong RAM để rebuild từ disk hiện tại.
   * - Set suppress window để các fs event đến sau (kể cả từ setTimeout 200ms
   *   đã pending) không tạo diff nữa, chỉ ghi đè baseline.
   * - Xác nhận git thật đã xảy ra: bỏ toàn bộ file đang bị giữ (heldWrites) —
   *   không mở diff cho chúng nữa, đúng như baseline vừa rebuild.
   */
  notifyExternalBatch(windowMs = 5000): void {
    this.suppressUntil = Date.now() + windowMs;
    this.snapshots.clear();
    if (this.holdResolveTimer) {
      clearTimeout(this.holdResolveTimer);
      this.holdResolveTimer = undefined;
    }
    this.heldWrites.clear();
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      void this.watchFolder(folder.uri.fsPath).catch(() => {
        // ignore — sẽ tự rebuild dần qua các event sau
      });
    }
  }

  private isSuppressed(): boolean {
    return Date.now() < this.suppressUntil;
  }

  /**
   * Called when the user changes `excludedPaths`.
   *
   * A file that was excluded has NO baseline, so refreshing the rules without
   * rescanning would send its next write down the `oldContent === undefined`
   * branch → the whole file shows up as "added", and Revert all on that diff
   * would delete it. Same failure mode that `BaselineStore.sizeSkipped` already
   * guards against for `maxFileLines`.
   *
   * Deliberately NOT `notifyExternalBatch()`: that wipes every baseline, drops
   * burst-held AI writes and suppresses diffs as if git had just run. Here the
   * scanner only fills in files that have no baseline yet (`snapshotFile`
   * skips any path `hasState`), and writes arriving mid-scan are queued as usual.
   */
  rebuildBaselineAfterRuleChange(): void {
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      void this.watchFolder(folder.uri.fsPath);
    }
  }

  private normalizePath(p: string): string {
    const fsPath = vscode.Uri.file(path.resolve(p)).fsPath;
    return process.platform === 'win32' ? fsPath.toLowerCase() : fsPath;
  }

  private normalizeContent(content: string): string {
    return content.trim().replace(/\r\n/g, '\n');
  }

  /**
   * Sync snapshot khi VS Code save — đảm bảo FileSystemWatcher không trigger diff sai.
   * (onDidSaveTextDocument luôn fire trước watcher event)
   */
  private watchVscodeEvents(): void {
    const d = vscode.workspace.onDidSaveTextDocument((doc) => {
      const filePath = this.normalizePath(doc.uri.fsPath);
      // File quá lớn thì không giữ baseline — nhưng phải ĐÁNH DẤU, không chỉ bỏ
      // qua: nếu sau này nó tụt xuống dưới ngưỡng, "không có baseline" sẽ bị hiểu
      // là file mới và Revert all sẽ xoá mất file. Vẫn ghi nhận VS Code vừa lưu
      // để FileSystemWatcher không hiểu nhầm đây là external write.
      const text = doc.getText();
      if (exceedsLineLimit(text)) {
        this.snapshots.markSizeSkipped(filePath);
      } else {
        this.snapshots.set(filePath, text);
      }
      this.savedFilesByVsCode.set(filePath, Date.now());
      this.pruneStaleMapEntries();
    });
    this.disposables.push(d);
  }

  private pruneStaleMapEntries(): void {
    const now = Date.now();
    for (const [key, ts] of this.lastProcessed) {
      if (now - ts > WorkspaceWatcher.LAST_PROCESSED_TTL_MS) {
        this.lastProcessed.delete(key);
      }
    }
    for (const [key, ts] of this.savedFilesByVsCode) {
      if (now - ts > WorkspaceWatcher.SAVED_BY_VSCODE_TTL_MS) {
        this.savedFilesByVsCode.delete(key);
      }
    }
  }

  private watchWorkspaceFolders(): void {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders) { return; }

    // Sử dụng FileSystemWatcher native của VS Code để tránh kẹt event loop
    // khi tạo mới project có hàng ngàn file (VD: node_modules trong Next.js)
    const fileWatcher = vscode.workspace.createFileSystemWatcher('**/*');
    const handleUri = (uri: vscode.Uri) => {
      this.handleExternalWrite(uri);
    };
    
    fileWatcher.onDidChange(handleUri);
    fileWatcher.onDidCreate((uri) => {
      void this.handleExternalCreate(uri);
    });
    fileWatcher.onDidDelete((uri) => {
      this.handleExternalDelete(uri);
    });

    this.disposables.push(fileWatcher);

    for (const folder of folders) {
      void this.watchFolder(folder.uri.fsPath);
    }

    const d = vscode.workspace.onDidChangeWorkspaceFolders((e) => {
      for (const added of e.added) {
        void this.watchFolder(added.uri.fsPath);
      }
    });
    this.disposables.push(d);
  }

  private async watchFolder(folderPath: string): Promise<void> {
    this.baselineScansInProgress++;
    try {
      await this.baselineScanner.buildInitialSnapshots(folderPath);
    } catch (err) {
      console.error('[ai-cli-diff-view] workspaceWatcher buildInitialSnapshots error:', err);
    } finally {
      this.baselineScansInProgress--;
      if (this.baselineScansInProgress === 0) {
        const queued = Array.from(this.queuedExternalWrites.entries());
        this.queuedExternalWrites.clear();
        for (const [filePath, queuedWrite] of queued) {
          this.lastProcessed.delete(filePath);
          this.handleExternalWrite(vscode.Uri.file(filePath), {
            burstHoldOverride: queuedWrite.burstHold,
            readDelayMs: queuedWrite.readDelayMs,
          });
        }
      }
    }
  }

  /**
   * File-create events follow the normal write path. Directory-create events
   * need one delayed subtree scan because a recursive watcher can observe the
   * new directory but miss children created in the same filesystem batch.
   */
  private async handleExternalCreate(uri: vscode.Uri): Promise<void> {
    try {
      const stat = await vscode.workspace.fs.stat(uri);
      const isDirectory = (stat.type & vscode.FileType.Directory) !== 0;
      const isSymlink = (stat.type & vscode.FileType.SymbolicLink) !== 0;
      if (!isDirectory) {
        this.handleExternalWrite(uri);
        return;
      }

      const absPath = this.normalizePath(uri.fsPath);
      if (isSymlink || isExcludedPathSegment(absPath) || !this.isInWorkspace(absPath)) {
        return;
      }
      this.scheduleDirectoryScan(uri, absPath);
    } catch {
      // The created path may already have been moved or deleted.
    }
  }

  private scheduleDirectoryScan(uri: vscode.Uri, absPath: string): void {
    // A pending ancestor scan already covers this directory.
    for (const pendingPath of this.pendingDirectoryScans.keys()) {
      if (this.isSameOrDescendant(absPath, pendingPath)) {
        return;
      }
    }

    // Prefer the broader scan if a parent event arrives after child events.
    for (const [pendingPath, timer] of this.pendingDirectoryScans) {
      if (this.isSameOrDescendant(pendingPath, absPath)) {
        clearTimeout(timer);
        this.pendingDirectoryScans.delete(pendingPath);
      }
    }

    const timer = setTimeout(() => {
      this.pendingDirectoryScans.delete(absPath);
      void this.scanCreatedDirectory(uri);
    }, WorkspaceWatcher.DIRECTORY_SETTLE_MS);
    this.pendingDirectoryScans.set(absPath, timer);
  }

  /**
   * File hoặc thư mục bị xoá: bỏ track hoàn toàn (baseline, file đang hold, diff
   * pending và tab của nó). Chờ DELETE_SETTLE_MS rồi kiểm tra lại — nhiều tool ghi
   * kiểu unlink rồi tạo lại; nếu bỏ track ngay, lần ghi đó bị coi là file mới và
   * Revert all sẽ xoá mất file.
   */
  private handleExternalDelete(uri: vscode.Uri): void {
    this.pendingDeletes.add(this.normalizePath(uri.fsPath));
    if (this.deleteSettleTimer) { return; }
    this.deleteSettleTimer = setTimeout(() => {
      this.deleteSettleTimer = undefined;
      void this.flushDeletes();
    }, WorkspaceWatcher.DELETE_SETTLE_MS);
  }

  private async flushDeletes(): Promise<void> {
    // Parents first, so a folder that is really gone covers everything below it.
    const candidates = Array.from(this.pendingDeletes).sort((a, b) => a.length - b.length);
    this.pendingDeletes.clear();
    const gone: string[] = [];
    for (const p of candidates) {
      if (gone.some((root) => this.isSameOrDescendant(p, root))) { continue; }
      try {
        await vscode.workspace.fs.stat(vscode.Uri.file(p));
      } catch {
        gone.push(p);
      }
    }
    if (gone.length === 0) { return; }

    const isGone = (p: string): boolean => gone.some((root) => this.isSameOrDescendant(p, root));
    for (const p of this.heldWrites.keys()) {
      if (isGone(p)) { this.heldWrites.delete(p); }
    }
    for (const p of this.queuedExternalWrites.keys()) {
      if (isGone(p)) { this.queuedExternalWrites.delete(p); }
    }
    for (const p of gone) {
      this.snapshots.deleteUnder(p);
    }
    await this.diffManager.forgetDeleted(gone);
  }

  private isSameOrDescendant(candidatePath: string, parentPath: string): boolean {
    const relative = path.relative(parentPath, candidatePath);
    return relative === '' ||
      (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`));
  }

  private async scanCreatedDirectory(rootUri: vscode.Uri): Promise<void> {
    const pending = [rootUri];
    while (pending.length > 0) {
      const directory = pending.pop()!;
      let entries: [string, vscode.FileType][];
      try {
        entries = await vscode.workspace.fs.readDirectory(directory);
      } catch {
        continue;
      }

      for (const [name, type] of entries) {
        const childUri = vscode.Uri.joinPath(directory, name);
        const childPath = this.normalizePath(childUri.fsPath);
        if (isExcludedPathSegment(childPath) || (type & vscode.FileType.SymbolicLink) !== 0) {
          continue;
        }
        if ((type & vscode.FileType.Directory) !== 0) {
          pending.push(childUri);
        } else if ((type & vscode.FileType.File) !== 0 && isTextFile(childUri.fsPath)) {
          // The directory already had a settle delay, so do not add the normal
          // 200ms file-write delay again. Existing file debounce handles overlap
          // with a child onDidCreate event that VS Code did deliver.
          this.handleExternalWrite(childUri, { readDelayMs: 0 });
        }
      }
    }
  }

  private handleExternalWrite(
    uri: vscode.Uri,
    options: ExternalWriteOptions = {}
  ): void {
    const absPath = this.normalizePath(uri.fsPath);
    const readDelayMs = options.readDelayMs ?? 200;

    // Đo tốc độ ghi TRƯỚC mọi filter bên dưới — xem writeBurstMeter.ts. Capture
    // quyết định NGAY tại thời điểm raw event tới (chính xác nhất so với cửa
    // sổ trượt), mang theo qua debounce/setTimeout bên dưới tới lúc quyết định
    // triggerDiff — không gọi record() lần 2 để tránh đếm trùng.
    const burstHold = options.burstHoldOverride ?? this.burstMeter.record(absPath);

    // Bỏ qua dependency / build output / tooling (dotnet bin/obj, node_modules, …)
    if (isExcludedPathSegment(absPath)) {
      return;
    }

    // 1. Kiểm tra xem file này vừa được VS Code Save hay không
    const lastVsCodeSave = this.savedFilesByVsCode.get(absPath) ?? 0;
    const now = Date.now();
    if (now - lastVsCodeSave < 2000) {
      // Bỏ qua vì đây là viết từ chính VS Code editor
      return;
    }

    // 2. Debounce: gộp các event trong 500ms; event rơi vào cửa sổ được xử lý lại
    // đúng một lần khi cửa sổ hết (trailing), không bị bỏ.
    const lastTime = this.lastProcessed.get(absPath) ?? 0;
    if (now - lastTime < 500) {
      if (!this.trailingWrites.has(absPath)) {
        const timer = setTimeout(() => {
          this.trailingWrites.delete(absPath);
          this.handleExternalWrite(uri, { burstHoldOverride: burstHold, readDelayMs });
        }, lastTime + 500 - now + 1);
        this.trailingWrites.set(absPath, timer);
      }
      return;
    }
    this.lastProcessed.set(absPath, now);
    this.pruneStaleMapEntries();

    if (!isTextFile(absPath)) { return; }
    if (!this.isInWorkspace(absPath)) { return; }

    if (this.baselineScansInProgress > 0) {
      this.queuedExternalWrites.set(absPath, { burstHold, readDelayMs });
      return;
    }

    if (readDelayMs <= 0) {
      void this.processExternalWrite(uri, absPath, burstHold);
      return;
    }

    // Đọc nội dung mới sau một chút để đảm bảo write xong.
    const timer = setTimeout(() => {
      this.pendingTimers.delete(timer);
      void this.processExternalWrite(uri, absPath, burstHold);
    }, readDelayMs);
    this.pendingTimers.add(timer);
  }

  private async processExternalWrite(
    uri: vscode.Uri,
    absPath: string,
    burstHold: boolean
  ): Promise<void> {
    // Re-check immediately before reading in case VS Code saved the document
    // while this write was waiting for its settle delay.
    const lastVsCodeSaveAfterTimeout = this.savedFilesByVsCode.get(absPath) ?? 0;
    if (Date.now() - lastVsCodeSaveAfterTimeout < 2000) {
      return;
    }

    try {
      // Lọc thô theo byte TRƯỚC khi đọc, để file vài MB không bị đọc lên chỉ để loại.
      // stat() cũng là phép kiểm tra file tồn tại; nếu file đã bị xóa, nó sẽ throw.
      const stat = await vscode.workspace.fs.stat(uri);
      if (exceedsSizeLimitByBytes(stat.size)) {
        this.snapshots.markSizeSkipped(absPath);
        return;
      }

      const newContentRaw = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');
      // Mẫu includedPaths rộng (vd: `templates/`) có thể khớp cả file nhị phân.
      if (looksBinary(newContentRaw)) { return; }

      // File vượt giới hạn số dòng -> coi như không tồn tại với extension:
      // không giữ baseline, không mở diff. Xoá cả baseline cũ phòng khi file
      // vừa vượt ngưỡng (hoặc user vừa hạ setting xuống).
      if (exceedsLineLimit(newContentRaw)) {
        this.snapshots.markSizeSkipped(absPath);
        return;
      }

      // Trong window external batch (vd: git checkout): chỉ refresh baseline,
      // không tạo diff. Tránh việc so working tree mới với baseline branch cũ.
      if (this.isSuppressed()) {
        this.snapshots.set(absPath, newContentRaw);
        return;
      }

      const oldContentRaw = this.snapshots.get(absPath);

      const newContent = this.normalizeContent(newContentRaw);
      const oldContent = oldContentRaw !== undefined ? this.normalizeContent(oldContentRaw) : undefined;

      if (oldContent === undefined) {
        this.snapshots.set(absPath, newContentRaw);
        // File từng bị bỏ qua vì quá lớn và giờ vừa lọt xuống dưới ngưỡng:
        // nó KHÔNG phải file mới. Không có baseline cũ để so, nên chỉ nhận nội
        // dung hiện tại làm baseline rồi thôi. Mở diff ở đây sẽ hiện cả file là
        // "thêm mới", và Revert all trên diff đó sẽ xoá mất file.
        if (this.snapshots.consumeSizeSkipped(absPath)) { return; }
        // A new empty file still needs a pending snapshot: accepting keeps it,
        // while reverting removes it. It has no content hunk to render.
        this.diffManager.recordWrite(absPath, undefined);
        this.resolveOrHold(absPath, '', newContentRaw, false, burstHold);
        return;
      }

      if (oldContent === newContent) {
        // normalizeContent() bỏ qua EOL, nên nhánh này còn nuốt cả trường hợp
        // file chỉ đổi CRLF <-> LF. Phải refresh baseline raw trước khi thoát,
        // nếu không snapshot giữ EOL cũ vĩnh viễn và lần sửa 1 dòng kế tiếp sẽ
        // bị so lệch EOL -> diff phủ cả file (bug #15).
        this.snapshots.set(absPath, newContentRaw);
        return;
      }

      // Trước khi trigger diff mới, cập nhật baseline vào snapshot store của watcher
      // để lần save kế tiếp không bị trigger lại.
      this.snapshots.set(absPath, newContentRaw);

      // Ai đã ghi (Agent mode kiểu Watch): bỏ qua nếu hook PreToolUse / OMP vừa ghi nhận.
      this.diffManager.recordWrite(absPath, undefined);
      if (!this.diffManager.hasPendingDiff(absPath)) {
        this.resolveOrHold(absPath, oldContentRaw!, newContentRaw, true, burstHold);
      } else {
        this.diffManager.notifyPendingContentChanged(absPath);
      }
    } catch {
      // file đang bị lock, không có quyền đọc hoặc đã bị xóa — bỏ qua
    }
  }

  private triggerDiff(
    filePath: string,
    originalContent: string,
    newContent: string,
    fileExistedBefore: boolean
  ): void {
    this.diffManager.loadSnapshot(filePath, originalContent, fileExistedBefore);
    // Agent Mode owns review in its central preview. Keep the pending snapshot
    // so its changes sidebar refreshes, but never steal the main editor focus.
    if (!this.shouldAutoOpenDiff()) {
      return;
    }
    // Capped and opened in small batches, see AutoOpenQueue (issue #37, HOT-1).
    this.autoOpen.enqueue(filePath);
  }

  /**
   * File dưới ngưỡng burst: mở diff ngay như trước. File vượt ngưỡng: giữ lại
   * chờ `holdMs` — nếu trong lúc chờ git branch được xác nhận đổi thật
   * (`notifyExternalBatch()` chạy), file bị bỏ âm thầm; nếu không, mở diff
   * bình thường sau khi hết giờ chờ, như chưa từng bị giữ.
   */
  private resolveOrHold(
    filePath: string,
    originalContent: string,
    newContent: string,
    fileExistedBefore: boolean,
    hold: boolean
  ): void {
    // Ghi lại tab đang active THẬT SỰ trước khi mở diff — chỉ ở write ĐẦU
    // TIÊN của 1 cụm (cách write gần nhất > ACTIVE_TAB_CAPTURE_GAP_MS), để
    // không ghi đè bằng activeTab đã bị các openDiff() không đồng bộ trước đó
    // trong cùng cụm làm ngẫu nhiên. Áp dụng cho cả nhánh mở ngay (checkout
    // đổi ít file, dưới ngưỡng burst nhưng vẫn ghi gần như đồng thời) lẫn
    // nhánh hold-rồi-dump — không chỉ riêng burst. DiffManager.clearAll() sẽ
    // dùng hint này thay vì activeTab tại thời điểm clear (đã có thể bị hỏng
    // bởi race) nếu git branch đổi ngay sau đó.
    const now = Date.now();
    if (now - this.lastAutoOpenActivityAt > WorkspaceWatcher.ACTIVE_TAB_CAPTURE_GAP_MS) {
      this.diffManager.markActiveTabBeforeAutoOpen();
    }
    this.lastAutoOpenActivityAt = now;

    if (!hold) {
      this.triggerDiff(filePath, originalContent, newContent, fileExistedBefore);
      return;
    }
    this.heldWrites.set(filePath, { originalContent, newContent, fileExistedBefore });
    this.scheduleHoldResolve();
  }

  /** Debounce dùng chung cho cả cụm burst: mỗi file mới vào hàng chờ sẽ reset lại. */
  private scheduleHoldResolve(): void {
    if (this.holdResolveTimer) {
      clearTimeout(this.holdResolveTimer);
    }
    this.holdResolveTimer = setTimeout(() => {
      this.holdResolveTimer = undefined;
      const entries = Array.from(this.heldWrites.entries());
      this.heldWrites.clear();
      for (const [filePath, w] of entries) {
        this.triggerDiff(filePath, w.originalContent, w.newContent, w.fileExistedBefore);
      }
    }, this.holdMs);
  }

  private isInWorkspace(filePath: string): boolean {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders) { return false; }
    const normalizedPath = this.normalizePath(filePath);
    return folders.some(f => normalizedPath.startsWith(this.normalizePath(f.uri.fsPath)));
  }

  /** Cập nhật snapshot khi người dùng tự sửa file (để baseline luôn đúng) */
  updateSnapshot(filePath: string, content: string): void {
    this.snapshots.set(this.normalizePath(filePath), content);
  }


  /**
   * Nội dung baseline hiện tại của file (trạng thái trên đĩa trước lần ghi
   * kế tiếp), hoặc undefined nếu file không được theo dõi. OMP UI dùng nó làm
   * before-image vì omp không chờ hook trước khi ghi.
   */
  baselineOf(filePath: string): string | undefined {
    return this.snapshots.get(filePath);
  }

  dispose(): void {
    for (const d of this.disposables) { d.dispose(); }
    this.disposables = [];
    for (const timer of this.pendingTimers) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
    for (const timer of this.trailingWrites.values()) {
      clearTimeout(timer);
    }
    this.trailingWrites.clear();
    for (const timer of this.pendingDirectoryScans.values()) {
      clearTimeout(timer);
    }
    this.pendingDirectoryScans.clear();
    if (this.deleteSettleTimer) {
      clearTimeout(this.deleteSettleTimer);
      this.deleteSettleTimer = undefined;
    }
    this.pendingDeletes.clear();
    if (this.holdResolveTimer) {
      clearTimeout(this.holdResolveTimer);
      this.holdResolveTimer = undefined;
    }
    this.heldWrites.clear();
    this.queuedExternalWrites.clear();
    this.autoOpen.dispose();
  }
}
